---
name: commit-local-batches
description: >-
  Prepare accumulated local changes for commit in review batches.
  Use when the user explicitly asks to work through accumulated local edits.
  Excludes single named commits, status checks and PR shipping.
disable-model-invocation: true
---

# Commit local work in batches

Minimize the user's total review time. Aim for a short sequence of
independent reviews, each focused enough to finish in one sitting.

## Scope and approvals

Start only on an explicit user request. Default to review only in the active
checkout. Follow the repository's rules for review, branching and Git writes.
Approval of a diff alone does not authorize staging, committing or pushing.
If the user explicitly authorizes an operation for each approved batch, apply
that instruction within its scope for as long as repository rules permit.

Keep a tracker and patch files in the project's private scratch directory or,
if none is defined, a private temporary directory outside the checkout.
Record the checkout, target branch, requested endpoint (review, commit or
push), reviewers, pending outcomes and next step. For each batch retain the
base SHA, patch versions, checks, review references, decisions and Git results.
When continuing, reconcile the tracker with live Git and review state.

## Plan the batches

Compare the index, working tree and untracked files with the current branch
tip. Keep existing staged changes and work in progress from other sessions
separate unless explicitly included. Flag secrets, generated artifacts and
large or duplicated assets before including them. Check whether shared files
belong in another source repository. Look for files that shouldn't be
committed. Suggest deleting them or adding them to `.gitignore`.

Use the current branch as the target unless directed otherwise. Before a
push, verify the remote branch and account for any local-only commits it
would publish. If the target differs from HEAD, reconcile both histories
before preparing a patch. Obtain authorization for any required Git writes.

Consider the whole diff before choosing the first batch. Group by outcome,
keeping related code, tests, documentation and cleanup together. Combine
small changes the user can assess together. Split only when a separate
decision or a more focused review is worth another interruption. Avoid
arbitrary file or line limits.

Give a short outline in dependency order. For review only, group dependencies
so each patch stands alone.

Use the reviewers the user or repository selected. If none are specified,
ask with the outline which independent reviewers to use or whether to
proceed without them. Wait for the user's answer before starting the first
batch.

## Review one batch

1. Save the exact diff against the target tip as `<batch>/review.patch` in
   scratch without touching the index. Include intended additions, deletions,
   modes and binaries. Check that the batch works without later edits. When
   those edits could affect testing, apply the patch to a plain export of
   the base and run focused checks there.
2. Read the full diff and surrounding context. Give each selected reviewer
   the same snapshot independently. Check correctness, unnecessary complexity,
   obsolete code and redundant tests. Assess all findings, fix accepted issues
   within scope and record why others were declined. Validate the final patch
   and return material revisions to the reviewers before handoff.
3. Present the exact patch using the project's interactive review workflow.
   Use `request-human-code-review` when available and appropriate. If no review
   tool is configured, share the patch through an approved private channel.
   Lead with the review link or patch, then briefly explain the outcome,
   target, checks, reviewer conclusions and any decision needed. Pause for
   the user's verdict.
4. Retrieve the verdict and comments from the review channel. A current
   change request overrides a conflicting approval checkbox. For requested
   edits, archive the previous patch, revise at the same path and repeat
   step 2. Reopen the review unless the user explicitly waives another look
   at those edits and project rules allow it.

## Close the batch and continue

Record the verdict. Keep rejected or deferred work out of later batches.
For approved work, perform only the requested Git operations. Ask for any
missing permission specific to those operations. Hold dependent batches
until their prerequisites are in the base.

Before writing, recheck the base, index and approved patch. If the base
moved, revalidate the patch against the new tip. Return changed scope or
behavior to review. Stop on overlapping edits or unexpected staging. If
unrelated staged work prevents an exact commit, leave the index intact and
report the conflict.

For disjoint later edits in the same file, stage only the approved patch.
Verify the entire proposed commit matches the reviewed paths, modes and
contents. Never commit by working file path over a partially staged file.
Verify the resulting commit and remote tip after any authorized push.

Regroup the remaining work after each round to avoid one-off reviews. Leave
new work outside the original scope unless the user adds it.

## Definition of done

- Every original outcome reached the requested endpoint or the user explicitly
  excluded or deferred it.
- Review and validation evidence matches each final patch and any resulting
  commit. Pushed commits are verified on the intended remote branch.
- Excluded and concurrent work remains intact.

Close with the outcomes, verified target and any in-scope exceptions.
