---
name: paper-writing
description: >-
  Write, substantially revise, or finish a journal or arXiv paper (LaTeX/LaTeXML
  + tracked review). Not for short posts or light proofreading.
---

# Paper Writing

Produce one evidence-grounded manuscript in the author's voice, plus the
clean and tracked artifacts needed for review and arXiv submission.

## Defaults and inputs

- Follow the project's instructions. Use its existing paper workspace or
  create `papers/<paper-slug>/` in the project's working area. Keep a Markdown
  tracker there until completion. Resolve manuscript paths from that workspace
  and skill resources from the directory containing this file.
- Discover the existing paper workspace, outline, narrative notes, review log,
  evidence sources, discrepancy register, literature review, figures, and
  prior renditions before drafting.
- Treat files and primary records as the source of truth. Do not reconstruct a
  paper from conversation memory when the workspace contains canonical state.
- For a revision, resume at the relevant phase. Run independent writers only
  for a requested panel or full rendition workflow.
- Read [references/full-paper-workflow.md](references/full-paper-workflow.md)
  for a new paper, a full rewrite, or the multi-agent rendition process.
- Read [references/arxiv-build-and-review.md](references/arxiv-build-and-review.md)
  before building LaTeX, arXiv HTML, a source archive, or a tracked review.
- Builds require PDFLaTeX, BibTeX and LaTeXML with ar5iv bindings. Tracked
  builds also need `latexdiff` and Node.js. The bundled helper uses only Node
  built-ins. Report missing tools before the affected step.

## Required artifacts

Keep an evidence map, a claim inventory with discrepancies, and a voice brief.
For independent drafts, preserve each `renditions/<target-slug>/paper.md`,
the rank table with reasons, and a synthesis ledger covering every draft.

Keep one canonical `paper/paper.tex` with its bibliography and figures. Derive
the clean PDF, arXiv-style HTML, and submission archive from it. Preserve
review snapshots, tracked sources and renders, and all submitted feedback.

## Global constraints

- Run every requested writer with the specified model and reasoning level.
  Give each the same evidence and voice packet in a separate conversation.
  Keep other drafts, rankings, and synthesis conclusions private.
- Use only authorized providers and inputs. Check before sharing unpublished
  material outside the project if the user has not authorized that transfer.
- When a review comment asks a named provider to judge one rendered asset,
  render that asset and dispatch only the asset and the narrow question from
  the current session. Do not delegate the paper round or publication build to
  another agent merely to perform that visual check. If the provider fails
  before creating a session, preserve the exact failure and do not substitute
  another reviewer or broaden the task into unrelated recovery work.
- Keep claims within the available evidence. Check discrepancies before citing
  numerical results. Label transferred, exploratory, incomplete, or
  scored-job-only evidence at the actual boundary.
- Before comparing costs across runs, trace every recorded value to its rate
  card and normalize every run to one declared price basis. Verify newly added
  runs pass through the same transformation as the existing series.
- Do not infer experimental scope, comparability, compliance, or provenance
  from a run label. Establish those boundaries from the task set, model,
  reasoning level, harness, evaluation specification, and primary records.
- Keep paper-specific style rules with the paper. Record durable publication
  preferences in the author's designated style guide when authorized.
- Give every figure a stable LaTeX label and at least one explicit body-text
  reference. Use `\label` and `\ref` rather than hard-coded figure numbers,
  and verify that every figure is referenced before opening a review.
- After changing any figure's HTML display size, validate its actual rendered
  width, height, and aspect ratio against the source asset. A width-only check
  is insufficient because arXiv/ar5iv maximum-height rules can distort an
  independently overridden width. Verify centering and page overflow in the
  same browser pass.
- Give every section or subsection cited by number a stable LaTeX label and
  generate the displayed number with `\ref` or `\autoref`. Never hard-code a
  section number in prose or captions.
- Never publish or submit externally without the user's explicit confirmation.

## Tracked review

- Keep the clean manuscript free of annotations. In tracked HTML, show red
  struck-out deletions, blue additions without strikeout, and a visible legend.
  Run [the HTML helper](scripts/prepare_tracked_review_html.mjs) after every
  tracked conversion and verify the result before sharing it.
- Save an immutable copy of the clean source behind each displayed version.
  **Send** accepts the displayed changes as the next baseline even when
  comments request further edits. Without a submission button, require
  explicit acceptance of the displayed version.
- Chat edits during an open review keep the same baseline unless the user
  explicitly accepts or resets it. A request to preserve a diff expires at
  submission unless renewed. Show only changes since the last acceptance.

## Human checkpoints

Ask the user when conflicting evidence would change a result or thesis,
a revision would change the agreed outline or central claim, or authorship,
affiliation, venue, license, or publication scope remains undecided. Flag
unavailable writers after checking configuration and access. Obtain explicit
approval before external writes.

## Workflow phases

### 1. Reconstruct the paper

Read the outline and all evidence needed to understand the thesis, methods,
results, limitations, and open questions. Build a claim-to-source map. Resolve
safe inconsistencies and surface material unresolved conflicts.

### 2. Capture the voice

Build a short voice brief from the author's writing samples, style guides,
narrative notes, and review comments. Record observable patterns, habits to
avoid, and paper-specific constraints verbatim. If no samples are available,
request representative prose before claiming a voice match.

### 3. Produce independent renditions

For a requested panel, use the [full workflow](references/full-paper-workflow.md).
Require a complete manuscript from each writer and store it separately.
For a single draft, write or revise the canonical paper and go to phase 6.

### 4. Rank the renditions

Rank complete drafts on up to five criteria, with 1 best and no ties.
Share a compact table with the user and preserve concise reasons.

### 5. Synthesize one paper

Identify the strongest contribution from every rendition. Resolve conflicts
against the evidence and write a continuous paper in the author's voice.
Preserve the agreed outline.

### 6. Final editorial and evidence pass

Read the full canonical paper continuously. Check narrative continuity,
section purpose, terminology, quantitative claims, citations, limitations,
voice, and project-specific style constraints. Iterate locally. Repeat the
writer panel only at the user's request.

### 7. Build and review

Validate the clean PDF, arXiv-style HTML, and source archive. Follow the
[build and review guide](references/arxiv-build-and-review.md) to open a
clean first review or a tracked review against the last accepted source.

### 8. Apply submitted comments

Preserve each submission verbatim, including target data. Perform any requested
narrow asset review, apply actionable feedback once, rebuild, and open the
next review. Recover autosaved drafts only at the user's request.

## Definition of done

- For a panel, every requested writer delivered a preserved full draft.
  The rankings and synthesis ledger cover all renditions. Report incomplete
  work explicitly if any writer failed.
- The canonical paper matches the agreed outline, evidence boundaries, and
  voice constraints.
- Clean PDF, arXiv-style HTML, and source archive build successfully from the
  canonical source.
- Every figure has a stable label and at least one body-text reference.
- Every numbered section reference is label-derived and clickable.
- Each tracked review shows only changes since the last accepted source,
  with the verified legend and styling.

## Guardrails

- Do not let a polished rendition override primary evidence.
- Do not silently repair missing evidence with plausible prose.
- Do not describe a host LaTeXML render as arXiv-equivalent when ar5iv bindings
  were missing or conversion completed with unresolved warnings.
- Do not make the clean manuscript contain review colors, strikeouts, comments,
  or reviewer instructions.

## Final handoff

Report the canonical source, clean PDF, clean HTML, source archive, current
review, writer failures, and unresolved publication blockers.
