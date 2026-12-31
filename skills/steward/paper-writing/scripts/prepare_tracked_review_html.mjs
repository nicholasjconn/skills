#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

const STYLE_ID = "paper-writing-tracked-review-style";
const LEGEND_ID = "paper-writing-tracked-review-legend";

function fail(message) {
  process.stderr.write(`prepare_tracked_review_html: ${message}\n`);
  process.exit(1);
}

const input = process.argv[2];
if (!input || input === "--help" || input === "-h") {
  process.stdout.write(
    "Usage: node prepare_tracked_review_html.mjs /absolute/path/to/tracked-paper.html\n",
  );
  process.exit(input ? 0 : 1);
}

const file = path.resolve(input);
if (!fs.existsSync(file)) fail(`file not found: ${file}`);

let html = fs.readFileSync(file, "utf8");
if (!html.includes("</head>")) fail("HTML has no closing </head> tag");
if (!/<article(?:\s|>)/i.test(html)) fail("HTML has no <article> element");

html = html
  .replace(new RegExp(`<style id=["']${STYLE_ID}["'][\\s\\S]*?<\\/style>\\s*`, "i"), "")
  .replace(new RegExp(`<aside id=["']${LEGEND_ID}["'][\\s\\S]*?<\\/aside>\\s*`, "i"), "");

const style = `
<style id="${STYLE_ID}">
  #${LEGEND_ID} {
    box-sizing: border-box;
    margin: 1rem auto 1.5rem;
    max-width: 72rem;
    padding: 0.85rem 1rem;
    border: 1px solid #d0d5dd;
    border-radius: 0.4rem;
    background: #f9fafb;
    color: #344054;
    font-family: system-ui, sans-serif;
    font-size: 0.95rem;
    line-height: 1.45;
  }
  .ltx_ulem_sout,
  .ltx_ulem_sout * {
    color: #b42318 !important;
    text-decoration-line: line-through !important;
    text-decoration-color: #b42318 !important;
    text-decoration-thickness: 2px !important;
  }
  #${LEGEND_ID} .paper-writing-deleted {
    color: #b42318 !important;
    text-decoration-line: line-through !important;
    text-decoration-color: #b42318 !important;
    text-decoration-thickness: 2px !important;
  }
  span[style*="--ltx-fg-color:#0000FF"],
  #${LEGEND_ID} .paper-writing-added {
    color: #175cd3 !important;
    text-decoration: none !important;
  }
</style>`;

const legend = `<aside id="${LEGEND_ID}" role="note" aria-label="Tracked changes legend">
  <strong>Tracked changes:</strong>
  <span class="paper-writing-deleted">Red crossed-out text was removed.</span>
  <span class="paper-writing-added">Blue text was added.</span>
  This review shows only changes since the immediately preceding accepted version.
</aside>`;

html = html.replace("</head>", `${style}\n</head>`);
html = html.replace(/(<article(?:\s[^>]*)?>)/i, `$1\n${legend}`);

if (!html.includes(`id="${STYLE_ID}"`)) fail("failed to insert tracked-review style");
if (!html.includes(`id="${LEGEND_ID}"`)) fail("failed to insert tracked-review legend");
if (!html.includes("text-decoration-line: line-through !important")) {
  fail("failed to enforce deletion strikeout");
}

fs.writeFileSync(file, html, "utf8");
process.stdout.write(
  `${JSON.stringify({ file, legend: true, deleted: "red line-through", added: "blue" })}\n`,
);
