---
name: request-human-auth
description: >-
  Request interactive human authentication for a CLI or MCP tool using the
  `agent-access` CLI so the user can approve and complete OAuth, SSO,
  browser, or device-code sign-in from their Mac, iPhone, or iPad. Use when
  a CLI command fails with expired or missing auth, or when a task requires
  interactive login (such as `aws sso login`, `gh auth login`, `codex`,
  `claude`, `grok`, `agy`, `tvly`, `muse`, or MCP OAuth). Do not use for
  non-interactive API-key or environment-variable configuration, pairing setup
  unless requested, or non-authentication commands.
license: MIT
compatibility: >-
  Requires the `agent-access` CLI installed on PATH and paired with the
  Agent Access Apple app.
allowed-tools: Bash(agent-access:*)
---

# Request Human Auth

Use `agent-access` to route interactive CLI and MCP authentication to the
user's Agent Access app instead of running interactive login commands directly
in your shell or pasting login URLs or codes into chat. The native login
command runs locally only after the user taps **Start**, keeping short-lived
device codes and OAuth redirects fresh.

## Global constraints

- Run `agent-access --version` and `agent-access --help` before the first
  request in a session, and run `agent-access <command> --help` when flags
  matter. Treat installed CLI help as the source of truth.
- Do not install `agent-access` or run `agent-access init` unless the user
  explicitly asks for setup or pairing.
- Restrict the command after `--` strictly to the target tool's native
  authentication command. Include explicit scope flags (such as `--profile`,
  `--hostname`, or server name) so the intended account is authenticated.
- Never include secrets, API keys, passwords, or tokens in `--reason`,
  `--account`, or command arguments.
- Never read, print, or log `agent-access` pairing config files
  (`config.json`), OAuth URLs, authorization codes, or credentials.

## Submit a request

Submit one durable request and capture its ID with `--json`:

```bash
agent-access request \
  --reason "Refresh AWS SSO session to inspect deployment logs" \
  --account "staging" \
  --ttl 10m \
  --json \
  -- aws sso login --profile staging --use-device-code
```

- `--reason` (required, 1–500 chars): State plainly why auth is needed and
  how the authenticated session will be used.
- `--account` (optional, 1–120 chars): Expected profile, workspace, or email.
- `--harness` and `--model` (optional, must be provided together): Identify
  the requesting agent harness and model when known. Add `--reasoning` only
  when both `--harness` and `--model` are set.
- `--ttl` (optional): Provider code or link expiration (for example `15m` or
  `10m`) for the countdown shown in the app.

## Wait and handle states

Poll boundedly without cancelling on timeout (`--timeout 0` checks current
state immediately; `wait` exits `0` whenever a valid state is returned):

```bash
agent-access wait --timeout 60s --json <request-id>
```

### Non-terminal states (durable up to 24 hours)

- `pending` / `in-progress`: Do not submit a duplicate request. Re-call
  `agent-access wait` (or complete unblocked work and check back). If no
  other work can proceed after a few wait windows, pause and tell the user
  the active request ID rather than spinning indefinitely.
- `snoozed`: Read `resume_at` (RFC 3339 UTC) from the JSON output. Do not
  re-submit; wait until `resume_at` (using a timer if available) or pause
  and report when it resumes.

### Terminal states

- `completed`: The login command exited `0`. Verify the session with the
  target CLI (for example `aws sts get-caller-identity` or `gh auth status`)
  and continue the task.
- `denied`: The user rejected the request. Stop and report the denial; do
  not retry automatically or fall back to local interactive login.
- `cancelled`: Stop and report; do not re-submit unless asked.
- `expired`: Stop and report that the request expired; ask before creating a
  new request unless retrying is clearly authorized.

## Cancel when no longer needed

If the task changes or authentication is no longer required, cancel the
active request so stale prompts do not remain on the user's devices:

```bash
agent-access cancel --json <request-id>
```

## CLI errors (no request created)

- Missing binary: Stop and report that `agent-access` is not on `PATH`.
- `not-paired` (exit `2`): Stop and ask the user to pair this host with
  `agent-access init`.
- `subscription-inactive` (exit `4`): Stop and report that the Agent Access
  subscription is inactive.
- `service-unreachable` (exit `3`): Report that the Agent Access relay is
  unreachable; fall back to local interactive login only if the user agrees
  or the current workflow explicitly requires it.
- `invalid-arguments` (exit `64`): Check `agent-access <command> --help` and
  fix the flags.

## Common native login commands

Verify unfamiliar flags with `<tool> --help` before submitting:

- **GitHub CLI:** `gh auth login --web --hostname github.com` (`--ttl 15m`)
- **AWS CLI v2 SSO:** `aws sso login --profile <profile> --use-device-code`
  (`--ttl 10m`) or `aws sso login --profile <profile>` (browser PKCE redirect)
- **Codex CLI / MCP:** `codex login --device-auth`, `codex mcp login <server>`
- **Claude Code CLI:** `claude auth login --claudeai`
- **Grok CLI:** `grok login --oauth` or `grok login --device-auth`
- **Antigravity CLI:** `agy login --no-browser`
- **Tavily CLI:** `tvly login`
- **Muse CLI / MCP:** `muse login`, `muse mcp login <server>`

## Definition of done

- Installed `agent-access` help was checked before guessing syntax, and one
  scoped request was submitted with a clear `--reason`.
- Bounded `wait` states were handled without duplicating active requests,
  target CLI authentication was verified after `completed`, any unneeded
  active request was cancelled, and any denial, expiry, or CLI error was
  reported explicitly.
