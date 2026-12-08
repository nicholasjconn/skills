#!/usr/bin/env node

// Zero-dependency runtime for the portable skill. Keeping the local server,
// loopback proxy, and CLI lifecycle together makes the skill installable as a
// self-contained directory without a package manager or build step.

import {
  appendFileSync,
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { connect as netConnect, isIP } from 'node:net'
import { networkInterfaces } from 'node:os'
import { basename, dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { prepareTailscaleServe, startTailscaleServe } from './tailscale_serve.mjs'

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const REVIEW_SAFETY_TIMEOUT_MS = 12 * 60 * 60 * 1000
const FORCE_CLOSE_GRACE_MS = 250
const TAILSCALE_SUBMIT_DRAIN_MS = 1500
const MIME_TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.gif', 'image/gif'],
  ['.htm', 'text/html; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
])

const UPSTREAM_RESPONSE_TIMEOUT_MS = 30_000

// Source identity is persisted with drafts and submissions so comments cannot
// be restored onto a different file or application route by accident.
function loopbackHostname(hostname) {
  return LOOPBACK_HOSTS.has(hostname)
}

function upstreamHostname(hostname) {
  return hostname === '[::1]' ? '::1' : hostname
}

function httpAuthority(hostname, port, protocol) {
  return Number(port) === (protocol === 'https' ? 443 : 80) ? hostname : `${hostname}:${port}`
}

export function validateReviewHost(host, interfaces = networkInterfaces()) {
  if (typeof host !== 'string' || isIP(host) !== 4) {
    throw new Error('--host must be a non-loopback IPv4 address assigned to an active local interface')
  }
  const firstOctet = Number(host.split('.')[0])
  if (host === '0.0.0.0' || firstOctet === 127 || (firstOctet >= 224 && firstOctet <= 239)) {
    throw new Error('--host must be a non-loopback IPv4 address assigned to an active local interface')
  }
  const local = Object.values(interfaces).flat().some(address => (
    address && (address.family === 'IPv4' || address.family === 4)
    && !address.internal && address.address === host
  ))
  if (!local) throw new Error(`--host address ${host} is not assigned to an active local interface`)
  return host
}

export function sourceIdentity(source) {
  return { type: source.type, value: source.type === 'file' ? source.path : source.url.href }
}

export function parseSource(value, cwd = process.cwd()) {
  if (!value) throw new Error('source is required')
  if (/^https?:\/\//i.test(value)) {
    const url = new URL(value)
    if (url.protocol !== 'http:' || !loopbackHostname(url.hostname)) {
      throw new Error('served-page source must be an http:// loopback URL')
    }
    return { type: 'url', url }
  }
  const path = resolve(cwd, value)
  if (!existsSync(path) || !statSync(path).isFile() || !['.html', '.htm'].includes(extname(path).toLowerCase())) {
    throw new Error('file source must be an existing .html or .htm file')
  }
  return { type: 'file', path }
}

export function normalizeRestoredSource(payload) {
  if (payload?.source && typeof payload.source === 'object') return payload.source
  if (typeof payload?.source === 'string') return { type: 'file', value: payload.source }
  if (typeof payload?.source_url === 'string') return { type: 'url', value: payload.source_url }
  return null
}

function validCommentList(comments) {
  return Array.isArray(comments) && comments.every(comment => (
    comment && typeof comment === 'object' && !Array.isArray(comment)
    && typeof comment.id === 'string' && comment.id
    && typeof comment.comment === 'string'
  ))
}

export function loadRestoredComments(path, source) {
  if (!path) return []
  let payload
  try {
    payload = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`could not read restored review comments: ${error.message}`)
  }
  const restoredSource = normalizeRestoredSource(payload)
  const expectedSource = sourceIdentity(source)
  if (!restoredSource || restoredSource.type !== expectedSource.type || restoredSource.value !== expectedSource.value) {
    throw new Error('restored review comments belong to a different source')
  }
  if (!validCommentList(payload.comments)) {
    throw new Error('restored review artifact must contain a comments list')
  }
  return payload.comments
}

function serializeAsciiJson(value) {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    // File reviews append the overlay through a Latin-1 byte round trip, so
    // keep injected JSON ASCII-only while preserving Unicode values.
    .replace(/[^\x20-\x7e]/g, unit => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
}

function validateReturnUrl(value) {
  if (!value) return null
  let parsed
  try { parsed = new URL(value) }
  catch { throw new Error('--return-url must be an http:// or https:// URL') }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('--return-url must be an http:// or https:// URL')
  }
  return parsed.href
}

export function injectHtml(html, endpoint, comments, overlayScript, reviewOptions = {}) {
  const serializedComments = serializeAsciiJson(comments)
  const serializedOptions = serializeAsciiJson(reviewOptions)
  // Single-pass replacement ensures injected values (such as a return URL or
  // comment text) are never rescanned as template markers or replacement tokens.
  const markers = {
    __ENDPOINT__: JSON.stringify(endpoint),
    __REVIEW_OPTIONS__: serializedOptions,
    __INITIAL_COMMENTS__: serializedComments,
  }
  const script = overlayScript.replace(
    /__(?:ENDPOINT|REVIEW_OPTIONS|INITIAL_COMMENTS)__/g,
    key => markers[key],
  )
  const overlay = `<script>${script}</script>`
  let rendered = html
  const needsFavicon = !/<link\b[^>]*\brel\s*=\s*["'][^"']*\bicon\b[^"']*["']/i.test(rendered)
  if (needsFavicon) {
    const match = /<head(?:\s[^>]*)?>/i.exec(rendered)
    const favicon = '<link rel="icon" href="data:,">'
    if (match) rendered = `${rendered.slice(0, match.index + match[0].length)}${favicon}${rendered.slice(match.index + match[0].length)}`
    else rendered = `${favicon}${rendered}`
  }
  const bodyEnd = rendered.toLowerCase().lastIndexOf('</body>')
  return bodyEnd < 0 ? `${rendered}${overlay}` : `${rendered.slice(0, bodyEnd)}${overlay}${rendered.slice(bodyEnd)}`
}

export function writeJsonAtomic(path, value) {
  const temporary = `${path}.tmp-${randomBytes(5).toString('hex')}`
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(temporary, path)
}

// HTTP and filesystem boundaries are deliberately narrow: request bodies are
// capped, incoming hosts must match the advertised listener, and symlinks cannot escape the
// reviewed file's directory.
function readRequestBody(request) {
  return new Promise((resolveBody, reject) => {
    let total = 0
    const chunks = []
    request.on('data', chunk => {
      total += chunk.length
      if (total > 2_000_000) {
        reject(new Error('review payload is too large'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })
}

function requestHostAllowed(request, allowedAuthority) {
  return String(request.headers.host || '').toLowerCase() === allowedAuthority.toLowerCase()
}

function sameOriginRequest(request, expectedOrigin) {
  const site = String(request.headers['sec-fetch-site'] || '').toLowerCase()
  if (site && site !== 'same-origin' && site !== 'none') return false
  const origin = request.headers.origin
  if (!origin || Array.isArray(origin)) return !origin
  try {
    const parsed = new URL(origin)
    return parsed.origin === expectedOrigin && origin === parsed.origin
  } catch {
    return false
  }
}

function topLevelDocumentNavigationRequest(request) {
  if (!['GET', 'HEAD'].includes(request.method)) return false
  const mode = String(request.headers['sec-fetch-mode'] || '').toLowerCase()
  const destination = String(request.headers['sec-fetch-dest'] || '').toLowerCase()
  return mode === 'navigate' && destination === 'document'
}

function crossSiteReviewNavigationAllowed(request, requested, source, reviewPath, reviewSearch, endpoint) {
  // Controls never accept external navigation, including GET /ready.
  if (requested.pathname === endpoint || requested.pathname.startsWith(`${endpoint}/`)) return false
  if (!topLevelDocumentNavigationRequest(request)) return false
  // Served apps can return from OAuth/session refresh on another path or query.
  // File reviews retain the exact-entry exception; fetches, frames and writes
  // still require the existing same-origin checks.
  return source.type === 'url'
    || (requested.pathname === reviewPath && requested.search === reviewSearch)
}

function sendText(response, status, message) {
  const body = Buffer.from(message)
  response.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': body.length,
  })
  response.end(body)
}

function localFilePath(root, pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  const candidate = resolve(root, `.${decoded}`)
  if (candidate !== root && !candidate.startsWith(`${root}${sep}`)) return null
  const realRoot = realpathSync(root)
  if (!existsSync(candidate)) return candidate
  const realCandidate = realpathSync(candidate)
  if (realCandidate !== realRoot && !realCandidate.startsWith(`${realRoot}${sep}`)) return null
  return realCandidate
}

function serveStaticAsset(request, response, root, log) {
  const pathname = new URL(request.url, 'http://review.local').pathname
  const path = localFilePath(root, pathname)
  if (!path || !existsSync(path) || !statSync(path).isFile()) {
    sendText(response, 404, 'Not found')
    return
  }
  const type = MIME_TYPES.get(extname(path).toLowerCase()) || 'application/octet-stream'
  const size = statSync(path).size
  response.writeHead(200, { 'content-type': type, 'content-length': size, 'cache-control': 'no-store' })
  const stream = createReadStream(path)
  stream.on('error', error => {
    log('error', 'Could not read static asset', { path, error: error.message })
    response.destroy(error)
  })
  stream.pipe(response)
}

function proxyHeaders(headers, source, forceIdentityEncoding = false) {
  const proxied = { ...headers, host: source.url.host }
  for (const name of Object.keys(proxied)) {
    if (name === 'forwarded' || name.startsWith('x-forwarded-') || name.startsWith('tailscale-')) delete proxied[name]
  }
  if (proxied.origin) proxied.origin = source.url.origin
  if (forceIdentityEncoding) proxied['accept-encoding'] = 'identity'
  return proxied
}

function trustedLanWarning(source) {
  if (source.type === 'file') {
    return `WARNING: --host has no auth; any LAN peer that reaches this review can access the entire allowed file tree under ${dirname(source.path)}.`
  }
  return `WARNING: --host has no auth; any LAN peer that reaches this review can proxy arbitrary routes, methods, bodies, and WebSockets to ${source.url.origin}.`
}

function proxyRequest(request, response, requested, source, inject, log, activeResources, upstreamTimeoutMs) {
  const upstreamPath = `${requested.pathname}${requested.search}`
  const upstream = httpRequest({
    hostname: upstreamHostname(source.url.hostname),
    port: source.url.port || 80,
    path: upstreamPath,
    method: request.method,
    headers: proxyHeaders(request.headers, source, true),
  }, upstreamResponse => {
    const type = String(upstreamResponse.headers['content-type'] || '')
    if (!type.includes('text/html') || request.method === 'HEAD') {
      response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers)
      upstreamResponse.pipe(response)
      return
    }
    const chunks = []
    upstreamResponse.on('data', chunk => chunks.push(chunk))
    upstreamResponse.on('end', () => {
      const headers = { ...upstreamResponse.headers }
      delete headers['content-length']
      delete headers['content-security-policy']
      delete headers['content-security-policy-report-only']
      delete headers['transfer-encoding']
      delete headers['content-encoding']
      const html = Buffer.concat(chunks).toString('utf8')
      const body = Buffer.from(inject(html))
      headers['content-length'] = body.length
      headers['cache-control'] = 'no-store'
      response.writeHead(upstreamResponse.statusCode || 200, headers)
      response.end(body)
    })
  })
  activeResources.add(upstream)
  upstream.once('close', () => activeResources.delete(upstream))
  upstream.setTimeout(upstreamTimeoutMs, () => {
    upstream.destroy(new Error('the local page did not respond in time'))
  })
  upstream.on('error', error => {
    log('error', 'Could not reach served-page source', { source: source.url.href, error: error.message })
    if (!response.headersSent) sendText(response, 502, `Could not reach local page: ${error.message}`)
    else response.destroy(error)
  })
  request.pipe(upstream)
}

// Development servers use WebSockets for hot reload. Forward upgrades without
// interpreting frames so Next.js and similar local applications keep working.
function proxyUpgrade(request, socket, head, source, log, activeResources) {
  const upstream = netConnect(Number(source.url.port || 80), upstreamHostname(source.url.hostname), () => {
    const headers = proxyHeaders(request.headers, source)
    const lines = Object.entries(headers).flatMap(([name, value]) => Array.isArray(value)
      ? value.map(item => `${name}: ${item}`)
      : value === undefined ? [] : [`${name}: ${value}`])
    upstream.write(`${request.method} ${request.url} HTTP/${request.httpVersion}\r\n${lines.join('\r\n')}\r\n\r\n`)
    if (head.length) upstream.write(head)
    socket.pipe(upstream).pipe(socket)
  })
  activeResources.add(socket)
  activeResources.add(upstream)
  socket.once('close', () => activeResources.delete(socket))
  upstream.once('close', () => activeResources.delete(upstream))
  upstream.on('error', error => {
    log('error', 'WebSocket proxy failed', { path: request.url, error: error.message })
    socket.destroy()
  })
  socket.on('error', error => {
    log('error', 'Browser WebSocket closed with an error', { path: request.url, error: error.message })
    upstream.destroy()
  })
}

export async function createReviewServer({
  source,
  draftOutput,
  initialComments,
  overlayScript,
  log,
  host = null,
  port = 0,
  // { cert, key } (PEM contents): serve the review over HTTPS, so the reviewed
  // page gets a secure context on a LAN address (Secure cookies, crypto APIs).
  tls = null,
  publicOrigin = null,
  verdict = false,
  returnUrl = null,
  safetyTimeoutMs = REVIEW_SAFETY_TIMEOUT_MS,
  upstreamTimeoutMs = UPSTREAM_RESPONSE_TIMEOUT_MS,
}) {
  if (!validCommentList(initialComments)) throw new Error('initial comments must contain valid comment records')
  const trustedLanHost = host === null ? null : validateReviewHost(host)
  if (publicOrigin && (host || tls)) throw new Error('Private proxy origin requires an HTTP loopback listener')
  if (publicOrigin) {
    const parsed = new URL(publicOrigin)
    if (parsed.protocol !== 'https:' || parsed.origin !== publicOrigin) throw new Error('Private proxy origin must be an HTTPS origin without a path')
  }
  const protocol = tls ? 'https' : 'http'
  const token = randomBytes(24).toString('base64url')
  const endpoint = `/${token}`
  // Present the document at its original pathname so the browser resolves
  // relative assets, links, forms, and explicit <base> elements normally.
  const reviewPath = source.type === 'file' ? `/${encodeURIComponent(basename(source.path))}` : source.url.pathname
  const reviewSearch = source.type === 'url' ? source.url.search : ''
  let draftComments = initialComments
  let settled = false
  let settle
  let safetyTimer = null
  let closing = null
  const completion = new Promise(resolveCompletion => { settle = resolveCompletion })
  const sourceRecord = sourceIdentity(source)
  const serverConnections = new Set()
  const activeResources = new Set()
  let allowedAuthority = null
  let expectedOrigin = publicOrigin

  const validatedReturnUrl = validateReturnUrl(returnUrl)
  const finish = (action, comments = [], extra = {}) => {
    if (settled) return
    settled = true
    settle({ action, comments, ...extra })
  }

  // Draft writes are idempotent operations on stable comment IDs. Every page
  // opened by this invocation can add, update, or delete comments without
  // claiming browser ownership or replacing comments it has never seen.
  const saveDraft = payload => {
    if (!validCommentList(payload.comments)) throw new Error('comments must be a list of valid comment records')
    const deletedIds = payload.deleted_ids ?? []
    if (!Array.isArray(deletedIds) || deletedIds.some(id => typeof id !== 'string' || !id)) {
      throw new Error('deleted_ids must be a list of nonempty strings')
    }
    const commentById = new Map(draftComments.map(comment => [comment.id, comment]))
    for (const id of deletedIds) commentById.delete(id)
    for (const comment of payload.comments) commentById.set(comment.id, comment)
    draftComments = [...commentById.values()]
    if (draftOutput) {
      writeJsonAtomic(draftOutput, {
        version: 2,
        source: sourceRecord,
        saved_at: new Date().toISOString(),
        comments: draftComments,
      })
      log('info', 'Saved recoverable draft', { comments: draftComments.length })
    }
  }

  const handleRequest = async (request, response) => {
    const requested = new URL(request.url, 'http://review.local')
    if (!requestHostAllowed(request, allowedAuthority)) {
      sendText(response, 403, 'Review host not allowed')
      return
    }
    if (!sameOriginRequest(request, expectedOrigin) && !crossSiteReviewNavigationAllowed(request, requested, source, reviewPath, reviewSearch, endpoint)) {
      sendText(response, 403, 'Same-origin access only')
      return
    }
    if (request.method === 'GET' && requested.pathname === `${endpoint}/ready`) {
      sendText(response, 200, endpoint)
      return
    }
    const action = requested.pathname.slice(endpoint.length + 1)
    if (request.method === 'POST' && requested.pathname.startsWith(`${endpoint}/`) && ['draft', 'submit', 'cancel'].includes(action)) {
      let payload = {}
      try {
        const content = await readRequestBody(request)
        // Completion may occur while this request is still uploading.
        if (settled) {
          sendText(response, 409, 'This review has ended. Ask for a new review to send more comments.')
          return
        }
        payload = content ? JSON.parse(content) : {}
        if (action === 'draft') {
          saveDraft(payload)
        } else if (action === 'submit') {
          if (verdict) {
            if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof payload.approved !== 'boolean') {
              throw new Error('Choose whether to approve or request changes')
            }
            if (payload.summary !== undefined && payload.summary !== null && typeof payload.summary !== 'string') {
              throw new Error('Review summary must be text')
            }
            const summary = typeof payload.summary === 'string' ? payload.summary.trim() : ''
            if (summary.length > 12_000) throw new Error('Enter a review summary of up to 12,000 characters')
            const normalizedSummary = summary || null
            if (!payload.approved && normalizedSummary === null && draftComments.length === 0) {
              throw new Error('Requesting changes requires a summary or at least one comment')
            }
            finish(action, draftComments, { approved: payload.approved, summary: normalizedSummary })
          } else {
            finish(action, draftComments)
          }
          log('info', 'Review submitted', { comments: draftComments.length })
        } else if (!settled) {
          finish(action)
          log('info', 'Review cancelled')
        }
        const okBody = '{"ok":true}'
        response.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(okBody) })
        response.end(okBody)
      } catch (error) {
        log('error', 'Rejected review request', { action, error: error.message })
        sendText(response, error.statusCode || 400, error.message)
      }
      return
    }

    const reviewOptions = {
      ...(verdict ? { verdict: true } : {}),
      ...(validatedReturnUrl ? { return_url: validatedReturnUrl } : {}),
    }
    const inject = html => injectHtml(html, endpoint, draftComments, overlayScript, reviewOptions)
    if (source.type === 'file') {
      if (['GET', 'HEAD'].includes(request.method) && requested.pathname === reviewPath) {
        try {
          // Latin-1 provides a one-byte round trip, preserving the source
          // file's bytes while appending the ASCII overlay script.
          const body = Buffer.from(inject(readFileSync(source.path, 'latin1')), 'latin1')
          response.writeHead(200, { 'content-type': 'text/html', 'content-length': body.length, 'cache-control': 'no-store' })
          if (request.method === 'HEAD') response.end()
          else response.end(body)
        } catch (error) {
          log('error', 'Could not serve reviewed HTML file', { path: source.path, error: error.message })
          sendText(response, 500, error.message)
        }
        return
      }
      if (requested.pathname.startsWith(`${endpoint}/`)) {
        sendText(response, 404, 'Not found')
        return
      }
      serveStaticAsset(request, response, dirname(source.path), log)
      return
    }
    proxyRequest(request, response, requested, source, inject, log, activeResources, upstreamTimeoutMs)
  }

  const onRequest = (request, response) => {
    handleRequest(request, response).catch(error => {
      const requestError = error instanceof Error ? error : new Error(String(error))
      log('error', 'Review request failed', { url: request.url, error: requestError.message })
      if (!response.headersSent && !response.writableEnded) sendText(response, 500, 'Review request failed')
      else if (!response.destroyed) response.destroy(requestError)
    })
  }
  const server = tls ? createHttpsServer({ cert: tls.cert, key: tls.key }, onRequest) : createServer(onRequest)

  server.on('connection', socket => {
    serverConnections.add(socket)
    socket.once('close', () => serverConnections.delete(socket))
  })
  server.on('upgrade', (request, socket, head) => {
    if (!requestHostAllowed(request, allowedAuthority) || !sameOriginRequest(request, expectedOrigin)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
      return
    }
    if (source.type === 'url') proxyUpgrade(request, socket, head, source, log, activeResources)
    else socket.end('HTTP/1.1 404 Not Found\r\n\r\n')
  })
  server.on('clientError', (error, socket) => {
    log('error', 'Review server rejected a client connection', { error: error.message })
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
  })
  await new Promise((resolveListen, rejectListen) => {
    const hostname = publicOrigin ? '127.0.0.1' : trustedLanHost || (source.type === 'url' ? upstreamHostname(source.url.hostname) : '127.0.0.1')
    const onError = error => rejectListen(new Error(`could not bind review server to ${hostname}:${port || 'an available port'}: ${error.message}`, { cause: error }))
    server.once('error', onError)
    server.listen(port, hostname, () => {
      server.off('error', onError)
      resolveListen()
    })
  })
  const address = server.address()
  const reviewHostname = publicOrigin ? '127.0.0.1' : trustedLanHost || (source.type === 'url' ? source.url.hostname : '127.0.0.1')
  expectedOrigin ||= `${protocol}://${httpAuthority(reviewHostname, address.port, protocol)}`
  allowedAuthority = new URL(expectedOrigin).host
  const reviewUrl = `${expectedOrigin}${reviewPath}${reviewSearch}`
  log('info', 'Review server ready', { review_url: reviewUrl, bind_host: reviewHostname, port: address.port })
  safetyTimer = setTimeout(() => {
    if (settled) return
    log('info', 'Review reached the safety timeout; stopping worker', { timeout_ms: safetyTimeoutMs })
    finish('timeout')
  }, safetyTimeoutMs)
  safetyTimer.unref()

  return {
    reviewUrl,
    localPort: address.port,
    endpoint,
    completion,
    async close() {
      if (closing) return closing
      closing = (async () => {
        if (safetyTimer) clearTimeout(safetyTimer)
        const closed = new Promise((resolveClose, rejectClose) => server.close(error => error ? rejectClose(error) : resolveClose()))
        for (const resource of activeResources) resource.destroy()
        const forceCloseTimer = setTimeout(() => {
          for (const socket of serverConnections) socket.destroy()
        }, FORCE_CLOSE_GRACE_MS)
        forceCloseTimer.unref()
        try { await closed }
        finally { clearTimeout(forceCloseTimer) }
        log('info', 'Review server stopped')
      })()
      return closing
    },
  }
}

// Async readiness files remain available for startup diagnostics alongside
// result, draft, and log companions. Each launch uses a new random filename.
const SCRIPT_PATH = fileURLToPath(import.meta.url)
const SCRIPT_DIRECTORY = dirname(SCRIPT_PATH)
const GEOMETRY_SCRIPT = readFileSync(resolve(SCRIPT_DIRECTORY, 'review_geometry.js'), 'utf8')
// Keep helpers private to this single injected payload while allowing the
// overlay source to use its geometry binding directly.
const OVERLAY_SCRIPT = `(() => {\n${GEOMETRY_SCRIPT}\n${readFileSync(resolve(SCRIPT_DIRECTORY, 'review_overlay.js'), 'utf8')}\n${readFileSync(resolve(SCRIPT_DIRECTORY, 'review_local.js'), 'utf8')}\n})();`

function usage() {
  console.log(`Usage: node html_review.mjs <HTML-file-or-loopback-URL> [options]

Collect element- or text-linked comments in the default browser.

Options:
  --output PATH             Write submitted feedback JSON to PATH
  --ready-json PATH         Write ready status JSON ({ url }) to PATH once listening
  --async                   Return after opening; requires --output
  --restore-comments PATH   Restore comments from submitted or draft JSON
  --no-open                 Start the server without opening a browser
  --port PORT               Bind the review server to a specific port
  --host IPV4               Bind and advertise one active non-loopback local IPv4 address
  --tls-cert PATH           Serve the review over HTTPS with this PEM certificate
  --tls-key PATH            PEM private key for --tls-cert (both or neither)
  --tailscale               Share privately over HTTPS using Tailscale Serve
  --tailscale-port PORT     Choose an unused public HTTPS port (otherwise allocated)
  --verdict                 Prompt for Approve / Request Changes + summary on submit
  --return-url URL          Optional http(s) URL linked from the completion screen
  --help                    Show this help

The source may be an existing .html/.htm file or an http:// URL on localhost,
127.0.0.1, or ::1. Served-page sources must already be running.`)
}

function parseArgs(argv) {
  const args = { asynchronous: false, worker: false, no_open: false, verdict: false, return_url: null, port: 0, host: null }
  const positionals = []
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--help') {
      usage()
      return null
    }
    if (argument === '--async') args.asynchronous = true
    else if (argument === '--tailscale') args.tailscale = true
    else if (argument === '--no-open') args.no_open = true
    else if (argument === '--verdict') args.verdict = true
    else if (argument === '--worker') args.worker = true
    else if (argument === '--return-url') {
      const value = argv[++index]
      if (!value) throw new Error('--return-url requires a value')
      args.return_url = validateReturnUrl(value)
    } else if (argument === '--port' || argument === '--tailscale-port') {
      const value = argv[++index]
      if (!value) throw new Error(`${argument} requires a value`)
      if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
        throw new Error(`${argument} must be an integer from 1 to 65535`)
      }
      args[argument === '--port' ? 'port' : 'tailscale_port'] = Number(value)
    } else if (argument === '--host') {
      const value = argv[++index]
      if (!value) throw new Error('--host requires a value')
      args.host = validateReviewHost(value)
    } else if (['--output', '--ready-json', '--restore-comments', '--ready-file', '--tls-cert', '--tls-key'].includes(argument)) {
      const value = argv[++index]
      if (!value) throw new Error(`${argument} requires a value`)
      args[argument.slice(2).replaceAll('-', '_')] = resolve(value)
    } else if (argument.startsWith('-')) throw new Error(`unknown option: ${argument}`)
    else positionals.push(argument)
  }
  if (positionals.length !== 1) throw new Error('exactly one HTML file or loopback URL is required')
  args.source = parseSource(positionals[0])
  if (args.asynchronous && !args.output) throw new Error('--async requires --output')
  if (args.output && existsSync(args.output)) throw new Error('--output must not already exist')
  if (args.ready_json && existsSync(args.ready_json)) throw new Error('--ready-json must not already exist')
  if (args.ready_json && args.output && [args.output, draftPath(args.output), logPath(args.output)].includes(args.ready_json)) {
    throw new Error('--ready-json must differ from --output and its companion paths')
  }
  if (args.restore_comments && !existsSync(args.restore_comments)) throw new Error('--restore-comments must be an existing review JSON file')
  if (Boolean(args.tls_cert) !== Boolean(args.tls_key)) throw new Error('--tls-cert and --tls-key must be given together')
  if (args.tailscale && (args.host || args.tls_cert)) throw new Error('--tailscale cannot be combined with --host or direct TLS options')
  if (args.tailscale_port && !args.tailscale) throw new Error('--tailscale-port requires --tailscale')
  if (args.tls_cert && !(existsSync(args.tls_cert) && statSync(args.tls_cert).isFile())) throw new Error('--tls-cert must be an existing PEM file')
  if (args.tls_key && !(existsSync(args.tls_key) && statSync(args.tls_key).isFile())) throw new Error('--tls-key must be an existing PEM file')
  if (args.tls_key && args.source.type === 'file') {
    const root = realpathSync(dirname(args.source.path))
    const key = realpathSync(args.tls_key)
    if (key === root || key.startsWith(`${root}${sep}`)) {
      throw new Error('--tls-key must be outside the reviewed file directory tree')
    }
  }
  if (args.asynchronous && args.output && !args.worker) {
    const companions = [draftPath(args.output), logPath(args.output)].filter(existsSync)
    if (companions.length) throw new Error(`review companion paths must not already exist: ${companions.join(', ')}`)
  }
  return args
}

function draftPath(output) {
  return output.replace(/\.json$/i, '') + '.draft.json'
}

function logPath(output) {
  return output.replace(/\.json$/i, '') + '.log'
}

function createLogger(path) {
  return (level, message, details = undefined) => {
    const suffix = details ? ` ${JSON.stringify(details)}` : ''
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${message}${suffix}\n`
    if (path) appendFileSync(path, line)
    if (level === 'error') process.stderr.write(line)
  }
}

function emitTrustedLanWarning(log, args, reviewUrl, { stdout = true, fileLog = true } = {}) {
  if (!args.host) return
  const warning = trustedLanWarning(args.source)
  if (fileLog) log('warn', warning, { review_url: reviewUrl, host: args.host })
  if (stdout) console.log(warning)
}

function browserCommand(url) {
  if (process.platform === 'darwin') return { command: 'open', args: [url] }
  if (process.platform === 'win32') return { command: 'cmd', args: ['/c', 'start', '', url] }
  return { command: 'xdg-open', args: [url] }
}

function openBrowser(url, log) {
  return new Promise((resolveOpen, rejectOpen) => {
    const invocation = browserCommand(url)
    const child = spawn(invocation.command, invocation.args, { detached: true, stdio: 'ignore' })
    child.once('error', rejectOpen)
    child.once('spawn', () => {
      log('info', 'Opened default browser', { command: invocation.command, review_url: url })
      child.unref()
      resolveOpen()
    })
  })
}

function initializeLog(path, args) {
  if (!path) return
  mkdirSync(dirname(path), { recursive: true })
  if (!args.worker) {
    const descriptor = openSync(path, 'wx')
    closeSync(descriptor)
  }
  const log = createLogger(path)
  log('info', args.worker ? 'Review worker started' : 'Review launch started', {
    source: sourceIdentity(args.source),
    result: args.output || null,
    draft: args.output ? draftPath(args.output) : null,
    restored_comments: args.restore_comments || null,
    no_open: args.no_open,
    port: args.port || null,
    host: args.host,
    tailscale: Boolean(args.tailscale),
    tailscale_port: args.tailscale_port || null,
    pid: process.pid,
  })
}

function recordStartupFailure(argv, error) {
  const outputIndex = argv.indexOf('--output')
  const outputValue = outputIndex >= 0 ? argv[outputIndex + 1] : null
  if (!outputValue) return
  const output = resolve(outputValue)
  const logOutput = logPath(output)
  const worker = argv.includes('--worker')
  try {
    mkdirSync(dirname(logOutput), { recursive: true })
    if (!existsSync(logOutput)) {
      const descriptor = openSync(logOutput, 'wx')
      closeSync(descriptor)
    } else if (!worker) {
      return
    }
    createLogger(logOutput)('error', 'Review failed', { error: error.message, stack: error.stack })
  } catch {
    // The original validation error remains authoritative when logging itself fails.
  }
}

async function runReview(args) {
  const output = args.output || null
  const draftOutput = output ? draftPath(output) : null
  const logOutput = output ? logPath(output) : null
  initializeLog(logOutput, args)
  const log = createLogger(logOutput)
  let server
  let serve
  let outcome = 1
  let drainServeBeforeClose = false
  try {
    const initialComments = loadRestoredComments(args.restore_comments, args.source)
    if (initialComments.length) log('info', 'Restored comments', { path: args.restore_comments, comments: initialComments.length })
    const sharing = args.tailscale ? await prepareTailscaleServe(args.tailscale_port) : null
    server = await createReviewServer({
      source: args.source,
      draftOutput,
      initialComments,
      overlayScript: OVERLAY_SCRIPT,
      log,
      host: args.host,
      port: args.port,
      tls: args.tls_cert ? { cert: readFileSync(args.tls_cert), key: readFileSync(args.tls_key) } : null,
      publicOrigin: sharing?.origin || null,
      verdict: args.verdict,
      returnUrl: args.return_url,
    })
    if (sharing) {
      serve = await startTailscaleServe({
        port: sharing.port, address: sharing.address, localPort: server.localPort, reviewUrl: server.reviewUrl,
        endpoint: server.endpoint, log,
      })
    }
    emitTrustedLanWarning(log, args, server.reviewUrl, { stdout: !args.worker })
    if (args.no_open) {
      log('info', 'Skipped default browser launch', { review_url: server.reviewUrl })
      if (!args.worker) process.stdout.write(`Review URL: ${server.reviewUrl}\n`)
    }
    else await openBrowser(server.reviewUrl, log)
    if (args.ready_json) {
      mkdirSync(dirname(args.ready_json), { recursive: true })
      writeJsonAtomic(args.ready_json, { url: server.reviewUrl })
    }
    if (args.ready_file) writeFileSync(args.ready_file, `${server.reviewUrl}\n`)
    const result = await Promise.race([
      server.completion,
      ...(serve ? [serve.failed.then(error => { throw error })] : []),
    ])
    drainServeBeforeClose = Boolean(serve && (result.action === 'submit' || result.action === 'cancel'))
    if (result.action !== 'submit') {
      log('info', 'Review completed without submission', { action: result.action })
      process.stderr.write('Review cancelled.\n')
      outcome = 2
    } else {
      const payload = {
        version: 2,
        source: sourceIdentity(args.source),
        submitted_at: new Date().toISOString(),
        ...(args.verdict ? { approved: result.approved, summary: result.summary } : {}),
        comments: result.comments,
      }
      if (output) writeJsonAtomic(output, payload)
      log('info', 'Wrote submitted feedback', { output, comments: result.comments.length })
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`)
      outcome = 0
    }
  } catch (error) {
    log('error', 'Review failed', { error: error.message, stack: error.stack })
    process.stderr.write(`${error.message}\n`)
    outcome = 1
  } finally {
    if (drainServeBeforeClose) {
      // Let Tailscale Serve finish delivering the 200 OK response across the tailnet before closing the proxy.
      let drainTimer
      try {
        await Promise.race([
          new Promise(resolveDrain => { drainTimer = setTimeout(resolveDrain, TAILSCALE_SUBMIT_DRAIN_MS) }),
          serve.failed,
        ])
      } finally {
        clearTimeout(drainTimer)
      }
    }
    // Stop forwarding before releasing its backend port; attempt both cleanups
    // even if one fails.
    const failures = []
    for (const resource of [serve, server]) {
      try { await resource?.close() }
      catch (error) { failures.push(error) }
    }
    if (failures.length) {
      const primaryOutcome = outcome
      if (outcome === 0) outcome = 1
      process.stderr.write(primaryOutcome === 0
        ? 'Feedback was saved, but cleanup is incomplete. Confirm the listener and forwarding session stopped.\n'
        : 'Review cleanup is incomplete. Confirm the listener and forwarding session stopped; the primary outcome is retained.\n')
      const details = {
        level: 'error',
        event: 'review_cleanup_failed',
        review_exit_code: primaryOutcome,
        exit_code: outcome,
        feedback_saved: primaryOutcome === 0,
        error: failures.map(failure => failure?.message || 'Unknown cleanup failure').join('; '),
      }
      try {
        log('error', 'Review cleanup failed; confirm the listener and forwarding session stopped', details)
      } catch (error) {
        // Even a failed file logger must not replace cancellation/error outcomes.
        process.stderr.write(`${JSON.stringify({ level: 'error', ...details, logging_error_name: error?.name || 'UnknownError' })}\n`)
      }
    }
  }
  return outcome
}

async function launchAsync(args) {
  const output = args.output
  const draftOutput = draftPath(output)
  const logOutput = logPath(output)
  const readyFile = resolve(dirname(output), `.html-review-${randomBytes(5).toString('hex')}.ready`)
  initializeLog(logOutput, args)
  const log = createLogger(logOutput)
  const childArgs = [SCRIPT_PATH, args.source.type === 'file' ? args.source.path : args.source.url.href, '--output', output, '--worker', '--ready-file', readyFile]
  if (args.restore_comments) childArgs.push('--restore-comments', args.restore_comments)
  if (args.no_open) childArgs.push('--no-open')
  if (args.port) childArgs.push('--port', String(args.port))
  if (args.host) childArgs.push('--host', args.host)
  if (args.tls_cert) childArgs.push('--tls-cert', args.tls_cert, '--tls-key', args.tls_key)
  if (args.tailscale) childArgs.push('--tailscale')
  if (args.tailscale_port) childArgs.push('--tailscale-port', String(args.tailscale_port))
  if (args.verdict) childArgs.push('--verdict')
  if (args.return_url) childArgs.push('--return-url', args.return_url)
  if (args.ready_json) childArgs.push('--ready-json', args.ready_json)
  const descriptor = openSync(logOutput, 'a')
  const child = spawn(process.execPath, childArgs, {
    detached: true,
    stdio: ['ignore', descriptor, descriptor],
  })
  closeSync(descriptor)
  child.unref()
  log('info', 'Detached review worker', { worker_pid: child.pid, ready_file: readyFile })

  const deadline = Date.now() + (args.tailscale ? 120_000 : 10_000)
  while (Date.now() < deadline) {
    if (existsSync(readyFile)) {
      const readyUrl = readFileSync(readyFile, 'utf8').trim()
      emitTrustedLanWarning(log, args, readyUrl, { fileLog: false })
      log('info', args.no_open ? 'Review server started successfully' : 'Review opened successfully', { worker_pid: child.pid })
      if (args.no_open) console.log(`Review URL: ${readyUrl}`)
      console.log(`${args.no_open ? 'Review server started' : 'Review opened'}. Submitted feedback: ${output}`)
      console.log(`Recoverable draft: ${draftOutput}`)
      console.log(`Worker log: ${logOutput}`)
      if (args.restore_comments) console.log(`Restored comments from: ${args.restore_comments}`)
      return 0
    }
    if (child.exitCode !== null || child.signalCode !== null) {
      log('error', 'Review worker exited before browser readiness', { exit_code: child.exitCode, exit_signal: child.signalCode })
      console.error(`Could not start the asynchronous review. Inspect ${logOutput}`)
      return 1
    }
    await new Promise(resolveWait => setTimeout(resolveWait, 50))
  }
  try {
    process.kill(child.pid, 'SIGTERM')
  } catch (error) {
    const level = error.code === 'ESRCH' ? 'info' : 'error'
    log(level, 'Could not stop timed-out review worker', { worker_pid: child.pid, error: error.message })
  }
  log('error', 'Timed out waiting for browser readiness', { worker_pid: child.pid })
  console.error(`Timed out while opening the asynchronous review. Inspect ${logOutput}`)
  return 1
}

export { draftPath, logPath, parseArgs }

async function main() {
  try {
    const args = parseArgs(process.argv.slice(2))
    if (!args) return 0
    return await (args.asynchronous && !args.worker ? launchAsync(args) : runReview(args))
  } catch (error) {
    recordStartupFailure(process.argv.slice(2), error)
    console.error(error.message)
    return 1
  }
}

// Compare real paths: client skill directories are often symlinks to the
// canonical copy, and a lexical mismatch would silently skip main().
function invokedDirectly() {
  try { return realpathSync(process.argv[1] || '') === realpathSync(SCRIPT_PATH) } catch { return false }
}
if (invokedDirectly()) process.exitCode = await main()
