---
name: stew-engine
description: >-
  Delegate coding tasks and manage automated coding, review, and shipping jobs
  via Steward Engine (`stew-engine`). Not for direct coding, `al dispatch`, or
  human-approved prose, skill, or prompt edits.
---

# stew-engine

Steward Engine is an automated coding system that handles coding, worktree
isolation, review, and shipping. A **task** is the written specification you
submit; a **job** is the durable Engine run executing it.

Your responsibility is to scope and write the task, start the job, and handle
its outcome. Use `stew-engine --help`, `stew-engine <subcommand> --help`, and
`stew-engine workflows` for live workflows, commands, and flags.

## When not to use

- **Human-approved prose, skills, prompts, and instructions:** Do not run
  `stew-engine` on non-code wording the user has already reviewed and approved.
  Routing approved text through coder, simplifier, automated code-review, and
  second human-review loops wastes tokens and re-litigates finished decisions.
  Publish those edits directly per repository rules (or via `skill-sync` for
  shared skills).
- **Direct coding or `al dispatch`:** Use `stew-engine` only for engineering
  work that benefits from isolated worktrees, automated code review, and
  shipping.

## 1. Write and scope the task

- **Describe outcomes, constraints, and verification.** State the desired
  behavior, hard constraints, and how to verify success.
- **Leave implementation decisions to the implementer** unless a specific
  approach is genuinely required. Whenever you prescribe an implementation
  choice, explain why it is necessary.
- **Scope tasks cleanly.** Keep unrelated work in separate tasks, and do not
  artificially slice tightly coupled edits that belong in one reviewable change
  into tiny dependent jobs.
- **Verify referenced repo facts.** Read the target repository's `AGENTS.md`
  for hard constraints and verify any files, symbols, or current behaviors you
  cite before starting the job.
- **Parallelize independent tasks; watch for collisions.** Independent tasks
  with low file or interface overlap can run in parallel as separate jobs (each
  gets its own isolated worktree and branch).
- **Pass multi-line tasks from a file** (rather than inline shell strings) to
  avoid quoting errors.

## 2. Handle job responses, waits, and failures

Jobs pause on structured **waits** when input or approval is needed, and report
status and history through `stew-engine inspect` and `stew-engine events`.

- **Task-check warning (`confirm_task_check`):** On high-difficulty tasks, the
  Engine may pause before creating a worktree if the task appears
  over-prescriptive, poorly scoped, or based on a mistaken premise. Inspect the
  Engine's concerns against the repository:
  - **If you agree and can fix it without a user decision:** Reply `stop` on
    the flagged job (ending it cleanly with the repository untouched), rewrite
    or split the task to address the concerns, and start fresh job(s).
  - **If you disagree, need a user decision, or a retry is flagged again:**
    Escalate to the user with the Engine's concerns. Never override with
    `proceed` on your own, and do not try to patch the running job.
- **All other human waits:** Do not resolve these autonomously unless asked.
  Surface them to the user and help them work through the decision.
- **Failed or stalled jobs:** Inspect status and events for the root cause.
  Without asking first, you may resume a job after a clearly transient failure
  (or after resolving an auth/environment issue). Always inform the user what
  failed and ask whether the underlying defect or flakiness should be tracked.
  Escalate before retrying if the root cause is unclear, a retry fails again,
  or recovery involves a substantive tradeoff.
