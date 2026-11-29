---
name: request-human-code-review
description: >-
  Request a human review of a Git diff or standalone patch in a browser. Use
  when someone wants to mark files reviewed or leave file-level and inline comments.
  For agent-led code review, use the project's review workflow.
---

Use `python3 <skill-directory>/scripts/code_review.py start --help` to choose a
source. Add `--tailscale` for private HTTPS access from another tailnet device.
Image previews are limited to 32 MiB per image and 128 MiB per review.
If `start` reports that the comparison is too large, tell the user the numbers
and ask how to narrow it.

Share the returned URL and keep the session ID. End the turn while the user
reviews. When they return, run `code_review.py result SESSION` and check the
status. If it is `submitted`, return each comment with its file and, for inline
comments, its lines and selected text. Then apply actionable feedback and verify
the changes.
Pause when the reviewer requests discussion or a decision is needed.

For any other status, report it and pause. If the status is `pending`, ask the
user to submit the review. Missing comments do not imply approval.
If the user asks to recover saved comments, run
`code_review.py result SESSION --include-unsubmitted` and check the returned
status. If it is `submitted`, tell the user and handle `comments` as submitted
feedback using the steps above. Otherwise, report `unsubmitted_comments` as
drafts and wait for the user to decide how to use them.

For follow-up rounds of the same review, reuse the same comparison scope (and
`--state-dir`, if set) so unchanged files keep their reviewed checkmarks: update
the same `--patch` path in place, or stay on the same branch with the same
`--repo`, stable `--base`, `--head`, and `--merge-base` arguments (omit `--head`
for working-tree reviews, or pass a moving ref like `--head HEAD` when using
`--merge-base`, rather than pinning a changing commit SHA or committing on a
detached `HEAD`).
