// Claim markers and the References list, as the site's Markdown pipeline renders them (spec 5.3: "The site
// renders a marker as a small link to the evidence"). The cases run through Astro's own processor configured
// with the `markdownConfig` object astro.config.mjs uses, as render.test.js does.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import { parseMarkers } from "@openresearch/validator/index";
import { markdownConfig } from "../src/lib/render.mjs";
import { CLAIM_MARKER, stripClaimMarkers } from "../src/lib/claim-markers.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const processor = await createMarkdownProcessor(markdownConfig);
const FILE = pathToFileURL(join(REPO, "site", "test", "fixtures", "note-v1", "contributions", "prefix-cache-wait", "index.md"));
const renderFull = (md) => processor.render(md, { fileURL: FILE });
const render = async (md) => (await renderFull(md)).code;
const sup = (inner) => `<sup class="claim-refs">${inner}</sup>`;
const ref = (id, n, first = true) =>
  `<a href="#claim-${id}" class="claim-ref"${first ? ` id="claim-ref-${id}"` : ""} aria-label="Evidence for claim ${n}">${n}</a>`;

// ---- markers -----------------------------------------------------------------------------------------

test("a claim marker becomes a superscript link to its evidence entry, hugging the sentence it follows", async () => {
  const html = await render("Cost fell. [claim:wait-log] Then it rose.");
  assert.equal(html, `<p>Cost fell.${sup(ref("wait-log", 1))} Then it rose.</p>`);
});

test("markers are numbered by first appearance; a repeated marker keeps its number and only the first is a target", async () => {
  const html = await render("A. [claim:b-one]\n\nB. [claim:a-two]\n\nC. [claim:b-one]");
  assert.equal(html, [
    `<p>A.${sup(ref("b-one", 1))}</p>`,
    `<p>B.${sup(ref("a-two", 2))}</p>`,
    `<p>C.${sup(ref("b-one", 1, false))}</p>`
  ].join("\n"));
});

test("adjacent markers share one superscript, separated by a comma", async () => {
  for (const md of ["Both. [claim:x][claim:y]", "Both. [claim:x] [claim:y]"]) {
    const html = await render(md);
    assert.equal(html, `<p>Both.${sup(`${ref("x", 1)},${ref("y", 2)}`)}</p>`, md);
  }
});

test("a marker at the start of a line or after inline code still renders, and the order is recorded for the page", async () => {
  const { code, metadata } = await renderFull("Use `a4e check`. [claim:one]\nNext line.\n[claim:two]");
  assert.ok(code.includes(`<code>a4e check</code>.${sup(ref("one", 1))}`), code);
  assert.ok(code.includes(`Next line.${sup(ref("two", 2))}`), code);
  assert.deepEqual(metadata.frontmatter.claimOrder, ["one", "two"]);
});

test("a marker inside code is the author's text and stays as written", async () => {
  const html = await render("Write `[claim:id]` after a sentence.\n\n```md\nText. [claim:id]\n```");
  assert.ok(html.includes("<code>[claim:id]</code>"), html);
  assert.ok(html.replace(/<[^>]+>/g, "").includes("Text. [claim:id]"), html);
  assert.doesNotMatch(html, /claim-ref/);
});

test("a marker inside a link's text is shown as a plain superscript, never a link inside a link", async () => {
  const html = await render("[A finding [claim:x]](https://example.org/a)");
  assert.equal(html, `<p><a href="https://example.org/a">A finding${sup("1")}</a></p>`);
});

test("text that only looks like a marker is left alone", async () => {
  const html = await render("See [claim:] and [claim:Upper] and [claims:x].");
  assert.equal(html, "<p>See [claim:] and [claim:Upper] and [claims:x].</p>");
});

test("the site reads a marker exactly as the validator does", () => {
  const body = "One. [claim:a-1][claim:b] Two [claim:c-d-e].\n[claim:Bad] [claim:-x] [claim:9z]";
  const ours = [...body.matchAll(CLAIM_MARKER)].map((m) => m[1]);
  assert.deepEqual(ours, parseMarkers(body).map((m) => m.id));
});

test("stripClaimMarkers removes every marker and the space before it, for summaries", () => {
  assert.equal(stripClaimMarkers("Cost fell. [claim:a] Then [claim:b][claim:c] rose."), "Cost fell. Then rose.");
  assert.equal(stripClaimMarkers("No marker."), "No marker.");
});

// ---- references --------------------------------------------------------------------------------------

const REFS = "## References\n\n" +
  "- [@a4e-governance] A4E, A4E governance framework, 2026, https://example.org/a/very/long/path\n" +
  "- [@other] Someone, Other work, 2025";

test("each References entry is its own list item, anchored by its key, with the key set apart", async () => {
  const html = await render(REFS);
  assert.ok(html.includes('<ul class="references">'), html);
  assert.ok(html.includes('<li id="ref-a4e-governance"><span class="ref-key">[@a4e-governance]</span> A4E, A4E governance framework, 2026, <a href="https://example.org/a/very/long/path">'), html);
  assert.ok(html.includes('<li id="ref-other"><span class="ref-key">[@other]</span> Someone, Other work, 2025</li>'), html);
});

test("References written as lines of one paragraph become one list item per entry", async () => {
  const html = await render("## References\n\n[@one] First, 2024, https://example.org/1\n[@two] Second, 2025");
  assert.doesNotMatch(html, /<p>\[@one\]/);
  assert.ok(html.includes('<ul class="references">'), html);
  assert.ok(html.includes('<li id="ref-one"><span class="ref-key">[@one]</span> First, 2024, <a href="https://example.org/1">https://<wbr>example.org/<wbr>1</a></li>'), html);
  assert.ok(html.includes('<li id="ref-two"><span class="ref-key">[@two]</span> Second, 2025</li>'), html);
});

test("a References section of prose, or a list elsewhere, is left as written", async () => {
  assert.equal(await render("## References\n\nNone."), '<section data-section="references"><h2 id="references">References</h2>\n<p>None.</p></section>');
  const html = await render("## Context\n\n- [@a] not a reference list");
  assert.doesNotMatch(html, /references|ref-key/);
});

test("a long address in References may break after each slash, never inside a name, and keeps its link", async () => {
  const html = await render("## References\n\n- [@a] Doc, https://github.com/org/repo/blob/0123abc/docs/governance.md");
  assert.ok(html.includes('<a href="https://github.com/org/repo/blob/0123abc/docs/governance.md">https://<wbr>github.com/<wbr>org/<wbr>repo/<wbr>blob/<wbr>0123abc/<wbr>docs/<wbr>governance.md</a>'), html);
});
