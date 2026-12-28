---
name: interface-audit
description: >-
  Audit product interfaces as component boundaries for complexity,
  over-engineering, and debt (fresh or `--update` refresh), stopping at
  recommendations. Not for implementation.
---

# interface-audit

Produce one evidence-backed audit of product interface boundaries, focused on
unnecessary complexity, over-engineering, duplication, and structural debt
rather than speculative failure-mode hardening.

## Inputs and references

Run a fresh audit by default. `--update [report-path]` refreshes an existing
report. Read `references/report-structure.md`; for an update also read
`references/update-workflow.md`.

Base a fresh audit on direct inspection of the current codebase, not on things
like documentation, issue lists, backlogs, or prose summaries. Do not inspect
prior audit reports unless the user asks for an update.

## Evidence contract

- Score concrete component boundaries, not vague subsystems.
- Verify names and numeric claims; use `partial` when exact measurement adds
  little value.
- Ground complexity, over-engineering, debt, confidence, and recommendations in
  current code. Code is the source of truth for how the system works today, not
  proof that its boundaries or abstractions are necessary—nor are existing tests
  or documentation.
- Preserve row identifiers during updates and never reuse retired identifiers.
- Protect product requirements and explicit architectural constraints unless the
  user approves a behavior change, without letting them excuse complex or
  redundant implementation. Do not preserve stale scores for continuity.

## Workflow

1. Establish fresh or update mode, repository baseline, report path, and scope.
2. Trace the interface chain, contracts, ownership, dependencies, state, tests,
   and meaningful cleanup opportunities. Investigate directly unless coherent,
   independent boundary groups benefit from read-only parallel investigation.
3. Calibrate neighboring rows, update the report, and select the highest-value
   coherent improvement. Revisit only evidence gaps or inconsistencies. If no
   candidate justifies its cost, record `no-material-improvement`.
4. For a material candidate, decide whether it requires broad ownership,
   protocol, data-model, cross-language, or user-workflow redesign. Recommend
   that architecture only when a smaller interface improvement is insufficient;
   otherwise recommend the smallest coherent improvement. State any behavior
   change and require approval before it enters a plan. Include exact
   `/implement` input as a handoff, but do not run it.

Do not edit production code, tests, docs, or memory files, widen beyond product
interfaces, or create parallel reports. Return the report path and either the
recommendation or `no-material-improvement`, with current evidence for every
material score and conclusion.
