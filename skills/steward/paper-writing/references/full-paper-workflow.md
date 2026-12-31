# Full paper workflow

Read this reference for a new paper, a full rewrite, or the independent
multi-agent rendition process.

## Evidence packet

Give each writer the same evidence and instructions. Include these items.

- The approved outline and section order.
- Thesis and narrative notes copied without reinterpretation.
- Methods and results with claim-level source paths.
- Evidence limits and unresolved discrepancies.
- Literature-review conclusions and citation database.
- Figure thumbnails or descriptions plus source data.
- The voice brief and project-specific style rules.
- The required output path and instruction to write a complete paper.

Do not send raw credentials, unrelated conversations, or the other writers'
outputs. Prefer source paths available in the shared workspace over embedding
large evidence collections in every prompt.

## Default writer panel

Use the exact panel the caller specifies. For a full rendition workflow
without a specified panel, request one independent draft from the latest
available version of each model below at the listed reasoning level.

1. Gemini Neon High
2. Gemini Carbon High
3. Claude Fable High
4. Claude Opus High
5. Codex Astra High
6. Codex Sol High
7. Muse Wonder Full High

Check each provider's current model catalog and access at dispatch time.
Keep the named model family and reasoning level fixed. Record the requested
name and the exact model identifier used for each draft.

Use native subagents for Codex and the host's authorized provider tools for
other targets (for example, `$dispatch-agent` if installed).
Start a fresh conversation for each draft. Run independent writers in
parallel when supported and give each a distinct output path.

If a target fails, check authentication and configuration. Retry only with
new evidence. Report any remaining failure and ask the user before changing
the panel, model, or reasoning level. Never silently drop a writer.

## Rendition contract

Each writer reads the shared packet and cited evidence, then writes every
section in the approved outline as publication prose. Preserve uncertainty
and evidence labels. Follow the voice brief without inventing personal
claims or experience. Save each draft to `renditions/<target-slug>/paper.md`.

Record the requested and actual model names, reasoning levels, prompts,
handles, status, and raw output paths in the tracker or a dispatch manifest.
Never overwrite a rendition with another writer's text.

## Ranking

Rank only complete renditions. Use these five criteria by default.

1. Voice fidelity
2. Story and outline fidelity
3. Technical and evidentiary accuracy
4. Clarity and cohesion
5. Contribution to the final synthesis

Each column must contain every integer from 1 through the writer count exactly
once. Do not use ties, scores disguised as ranks, or an average that hides a
material weakness. Share the compact table with the user. Preserve a short
evaluation note for each rendition in `rendition-rankings.md`.

## Synthesis ledger

Before writing the canonical paper, create `synthesis-ledger.md` with one row
per rendition.

| Rendition | Best contribution | Evidence check | Planned use |
| --- | --- | --- | --- |

The best contribution may be a structure, transition, explanation, limitation,
or phrasing pattern. Copy no factual claim until the evidence check passes.
When drafts conflict, primary evidence and the approved outline win.

Synthesis is a new continuous draft. Do not assemble the paper as a patchwork
of passages with inconsistent terminology or voice. A rendition can rank last
overall and still contribute one excellent treatment.

## Final pass

Read the whole paper in order and check the following points.

- The abstract states the actual contribution and evidence boundary.
- The introduction reaches the reviewed research question quickly.
- Every section advances the outline's story.
- Method claims match implementation and recorded protocols.
- Result language matches the statistical design.
- Limitations are direct rather than defensive filler.
- The conclusion answers the research question without expanding the claim.
- Terminology, person, tense, and quantitative values remain consistent.
- Paper-specific voice constraints pass deterministic scans where possible.
