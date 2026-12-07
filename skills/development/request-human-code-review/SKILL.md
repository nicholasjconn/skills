---
name: request-human-code-review
description: >-
  Request a human review of a Git diff or standalone patch in a browser, or
  open a read-only diff view. Use when someone wants to inspect a diff, mark
  files reviewed, leave general, file-level, or inline comments, and approve or
  request changes. For agent-led code review, use the project's review workflow.
---

Use `python3 <skill-directory>/scripts/code_review.py start --help` to choose a
source. Add `--tailscale` for private HTTPS access from another tailnet device,
`--read-only` to open a view-only diff without comments, reviewed marks, or
review submission, and optionally `--return-url URL` (`http://`/`https://`) to
show a Return link (after submission, or in the header when `--read-only` is
set). Image previews are limited to 32 MiB per image and 128 MiB per
review. If `start` reports that the comparison is too large, tell the user the
numbers and ask how to narrow it.

Share the returned URL and keep the session ID. For `--read-only` sessions, no
submission is possible: do not run `code_review.py result --wait` or ask the
user to submit; share the URL for inspection and either let the session expire
or stop it with `POST <url>cancel` (sending `Origin: <scheme>://<host>`,
`Content-Type: application/json`, and body `{}`).

For interactive reviews, end the turn while the user reviews. When they return,
run `code_review.py result SESSION` (or add `--wait`
in programmatic callers to block until the review ends) and check the
status. If it is `submitted`, return the explicit `approved` verdict (`true` or
`false`), any optional `summary`, and each comment in `comments`: general
comments (`scope: "general"`, `path: null`), file comments (`scope: "file"`),
and inline comments (`scope: "inline"` with `side`, `start_line`/`end_line`,
`start`/`end`, and `selected_text`). Then apply actionable feedback and verify
the changes.
Pause when the reviewer requests discussion or a decision is needed.

For any other status, report it and pause (`approved` and `summary` are only
present when `status` is `submitted`; legacy sessions submitted before this
version may omit `approved`, `summary`, and inline `scope`/`start_line`/`end_line`).
If the status is `pending`, ask the user to submit the review. Missing comments
do not imply approval.
If the user asks to recover saved comments, run
`code_review.py result SESSION --include-unsubmitted` and check the returned
status. If it is `submitted`, tell the user and handle the verdict, summary,
and `comments` as submitted feedback using the steps above. Otherwise, report
`unsubmitted_comments` as drafts and wait for the user to decide how to use
them.

For follow-up rounds of the same review, reuse the same comparison scope (and
`--state-dir`, if set) so unchanged files keep their reviewed checkmarks: update
the same `--patch` path in place, or stay on the same branch with the same
`--repo`, stable `--base`, `--head`, and `--merge-base` arguments (omit `--head`
for working-tree reviews, or pass a moving ref like `--head HEAD` when using
`--merge-base`, rather than pinning a changing commit SHA or committing on a
detached `HEAD`).
