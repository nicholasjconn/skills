---
name: request-human-html-review
description: >-
  Request a human review of a local HTML file or loopback-served page. Use when
  someone wants to leave element- or text-linked comments on the rendered page
  through a browser overlay.
license: MIT
---

# Request Human HTML Review

Review an existing `.html`/`.htm` file or running `http://` loopback app.
File reviews annotate one HTML file and load assets only within its directory
tree; linked HTML files need separate reviews. App reviews proxy the chosen
origin, including APIs and WebSockets, and can span its pages. Section links
can hide comment markers without deleting saved comments.

For UI reviews, render the UI as HTML so the human can comment on individual
elements. Screenshots may supplement the rendered UI.

Comments support nested same-origin frames, including open shadow roots.
Cross-origin, opaque-origin, and closed-shadow-root frames cannot be annotated.
Frames with rotated, skewed, or 3D-transformed ancestry are unsupported. Warn
the user when these limits affect their page; do not inspect or inject review
controls into inaccessible frames.

## Launch

Inspect live help, then choose a new output path in a temporary directory:

```bash
SCRIPT="<skill-directory>/scripts/html_review.mjs"
node "$SCRIPT" --help
node "$SCRIPT" /absolute/path/to/page.html --async \
  --output /absolute/path/to/result.json
node "$SCRIPT" http://localhost:3000/page --async \
  --output /absolute/path/to/result.json
```

Use `--no-open` for automation-only validation and `--port PORT` when the URL
must retain a specific available port. Bind failures are fatal rather than
silently selecting another port. Programmatic callers can also pass `--verdict`
to prompt for Approve / Request Changes + optional summary on submit (writing
`approved` and `summary` into `result.json`), `--return-url URL`
(`http://`/`https://`) to show a Return link on the completion screen, and
`--ready-json PATH` to atomically write `{"url": ...}` once the server is
listening.

For another device, a trusted HTTPS context, or external sign-in returns, read
[networking](references/networking.md). The server has no authentication; LAN
exposure requires the user's authorization and a trusted network.

Each launch starts empty. Use `--restore-comments` only for explicitly requested
[interrupted-review recovery](references/validation-and-recovery.md#recovery),
never to preload submitted feedback.

For `result.json`, record:

- `result.json`: submitted feedback, created only after **Send**
- `result.draft.json`: autosaved recovery state
- `result.log`: worker diagnostics
- `.html-review-<random>.ready`: retained async startup URL handshake

Submit, cancel, the 12-hour safety timeout, or worker termination stops the
review and releases its forwarding session. Timeout does not submit feedback.
Logs, drafts, and submitted feedback remain available. Cleanup failures are
reported separately. Saved feedback survives; submission exits nonzero if
cleanup is incomplete. Cancellation/error outcomes are retained.

Launch directly unless the user requests validation or an observed or known
targeting problem needs investigation. Iframes or dynamic content alone do not
require a separate validation review. When needed, read
[validation](references/validation-and-recovery.md#validation).

Then end the turn while the user reviews. Do not poll or keep the worker
attached; the user must send another chat message.

## Feedback

On the next user message:

- If feedback was sent, read the submission once and return every comment with
  its page and target data intact.
- If the browser closed or crashed, inspect the log once. Recover the draft only
  when explicitly requested, and identify it as autosaved rather than submitted.
- If the review was cancelled, do not recover the draft unless asked.

Address submitted comments after returning them.

## Definition of done

- The advertised review URL loads the intended document with its overlay.
- Submitted feedback preserves comment targets and iframe paths in the output.
- Review completion stops its own forwarding session and preserves other routes.

## Hosted reuse

For applications embedding the annotation toolbar, see
[EMBEDDING.md](EMBEDDING.md).
