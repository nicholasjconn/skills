---
name: implement
description: >-
  Implement a large, substantive code change directly or through a planned
  cross-agent workflow, adding plan or code review only when warranted.
---

# implement

## Inputs

Use the task or spec as `<input>`. For a delegated stage, use `/dispatch-agent`
with the supplied target for that role. Report missing targets or dispatch
capabilities when the selected stage needs them.

## Decide Implementation Approach

Inspect the relevant architecture. Reuse existing code and established patterns
when they fit `<input>`, and evolve awkward existing types or boundaries at the
source instead of building local workarounds. Resolve substantive requirements
and tradeoffs before implementation; for an unspecified new public module or
contract, confirm a short (~15-line) type/API skeleton first.

Before implementation, weigh the cost of each step against the benefit it adds.
Decide separately:

- Is a written plan required to confidently complete and verify `<input>`?
- If a plan is required, does its material risk or complexity justify
  independent plan review?
- Would a separate implementer add enough value to justify the handoff?
- Does the implementation's material risk or complexity justify independent
  code review, whether implementation is direct or planned?

A written plan can guide direct implementation.

## Planning

If writing a plan, include the context needed to execute it and a checklist for
verification.

If independent plan review is required, dispatch all `plan_reviewers`
concurrently with self-contained prompts to review the plan against `<input>`
without editing files. Address valid in-scope findings. Review the plan once.

## Implementation

If working directly, implement `<input>`, run targeted checks, and continue to
Finish.

If delegating implementation, dispatch `implementer` to complete `<input>`,
follow any plan, and run targeted checks before returning. Tell it to implement
directly without invoking this skill or dispatching another implementer.

Check completion against `<input>` and any plan. If the implementation
is incomplete, call `dispatch_continue` once with the `implementer` session
handle and a prompt listing the unmet requirements and asking it to complete
them before returning. If implementation remains incomplete after that
continuation, use a fresh dispatch with any plan, the current implementation
state, and the remaining work. Repeat the instruction not to invoke the
`implement` skill or dispatch another implementer in the
fresh prompt. If the continuation did not make meaningful progress, detail a
different approach in that prompt.

## Finish

1. Inspect and simplify the implementation without changing required behavior
   or broadening the task. Remove unnecessary complexity, duplication, dead
   code, premature abstractions, and tests that cannot detect a product defect.

2. If independent code review is required, dispatch `code_reviewer` against
   `<input>` and any plan (not your internal design notes) without editing
   files. Tell it to block on material over-engineering and check for:

   - local workarounds around fixable existing types or boundaries
   - boilerplate added only for literal rule compliance
   - duplicate work across modified functions and their callers read in full

   Evaluate each finding and fix valid in-scope issues, checking findings tied
   to explicit requirements against `<input>` before rejecting them. If fixes
   are substantial, run one fresh final review.

3. Check completion against `<input>` and any plan. Resolve
   gaps until it passes. Passing tests are supporting evidence, not proof of
   completion.

4. Ensure the exact final tree has passed the repository's required verification.
   Reuse valid results only for that tree; run remaining required checks.
   After a fix, apply the same rule to the updated tree and confirm the fix.
