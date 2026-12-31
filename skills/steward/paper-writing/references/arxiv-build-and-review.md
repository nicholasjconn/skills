# arXiv build and tracked review

Read this reference before building LaTeX, arXiv HTML, a submission archive, or
an iterative tracked review.

## Canonical and derived files

- `paper/paper.tex` is canonical.
- `paper/references.bib`, generated figures, and source data are canonical
  supporting inputs.
- `paper/paper.pdf` and `paper/arxiv-html/paper.html` are clean derivatives.
- Keep each displayed source in `review-baselines/<version>/paper.tex`.
  Give each rebuild a new version. Record which version the user accepted.
- Keep the tracked TeX, PDF, and HTML under `review/<version>/`, separate
  from the clean files.

Never hand-edit a tracked derivative to change manuscript content. Fix the
canonical source and regenerate.

## Clean PDF

Use a conventional arXiv-compatible LaTeX build unless a selected venue
requires a different template. Run PDFLaTeX, BibTeX, and enough subsequent
PDFLaTeX passes to resolve citations and references. Fail on compilation
errors, undefined citations, missing figures, or missing bibliography entries.
Reuse the paper workspace's most recent verified build invocation or script
so figure and bibliography paths stay consistent across rounds.

Build the source archive from an explicit file list. Extract the archive into
an agent-only temporary directory and compile again. The archive validation PDF
must match the canonical page count and contain no undefined references.

## arXiv-style HTML

Use LaTeXML with the ar5iv bindings used by arXiv. A host `latexmlc` binary
without ar5iv bindings is not equivalent. Prefer a pinned, verified
`latexml/ar5ivist` container and record the tag or digest in the build notes.
Because the arXiv toolchain changes, verify the current official rendering
environment before publication.

When the workspace already records a successful pinned container invocation,
reuse it directly. Do not probe the host converter or reconstruct the
container entrypoint during an ordinary comment round.

The conversion must finish with `Status:conversion:0` and no unresolved
bibliography or citation warnings. Inspect figures, equations, tables, links,
author metadata, and the opening pages in both PDF and HTML.

## Build a review

With no accepted baseline, use the clean HTML for the first review. Otherwise
compare the last accepted snapshot to the revised canonical manuscript with
`latexdiff`. Build the tracked PDF and ar5iv HTML with the same supporting
files as the clean build. Resolve paths from the same working directory as
the clean build.

For example, set `baseline` to the accepted snapshot, `review` to the new
review directory, and `skill` to the directory containing `SKILL.md`. Use
absolute paths. From the paper workspace, run the first command before
compilation and the second after converting the tracked TeX to HTML.

```bash
latexdiff "$baseline" paper/paper.tex > "$review/paper.tex"
node "$skill/scripts/prepare_tracked_review_html.mjs" "$review/paper.html"
```

The helper edits the tracked HTML in place. Verify that
`paper-writing-tracked-review-legend` appears once, explains both colors,
and identifies the preceding accepted version as the baseline. Check for
`text-decoration-line: line-through` on `.ltx_ulem_sout`.

## Comment loop

1. Save the clean source for this version before sharing the review.
2. If installed, use `$request-human-html-review` with a fresh output path
   and no restored comments. Otherwise share the HTML and its local assets
   privately through the host. Ask for comments tied to sections or quoted
   text and explicit acceptance of the displayed version.
3. Keep the previous baseline during chat edits. On **Send** or explicit
   acceptance, record the displayed snapshot as the new baseline. A closed
   page, timeout, or draft does not count as acceptance.
4. Read submitted feedback once and preserve it verbatim with its targets.
   Retain the original JSON when supplied. Recover autosaved drafts only
   on explicit request.
5. Apply new comments to the canonical source, update the review and change
   logs, rebuild clean and tracked artifacts, and open the next review.

## Visual verification

Before sharing, inspect the HTML and check the rendered page.

- Deleted spans include `ltx_ulem_sout` and display a visible line through the
  glyphs.
- Added spans are blue and have no line through.
- The legend is visible near the top of the paper.
- The clean HTML contains no redline legend or review markup.
- The tracked source compares only the intended old and new canonical files.
