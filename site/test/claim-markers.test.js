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
// A superscript is left out of the search index (data-pagefind-ignore), so excerpts never fuse a number to a word.
const sup = (inner) => `<sup class="claim-refs" data-pagefind-ignore="">${inner}</sup>`;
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
  // Its number still carries the id the list of claims links back to, so the back link has a target.
  assert.equal(html, `<p><a href="https://example.org/a">A finding${sup('<span id="claim-ref-x">1</span>')}</a></p>`);
});

test("every claim in the recorded order has exactly one back-link target, wherever its first marker sits", async () => {
  const { code, metadata } = await renderFull("[Link [claim:in-link]](https://example.org/a) then [claim:in-link] and [claim:plain].");
  for (const id of metadata.frontmatter.claimOrder) {
    assert.equal(code.split(`id="claim-ref-${id}"`).length - 1, 1, `${id} in ${code}`);
  }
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

test("References lines of one paragraph: a line without a key continues the entry above it", async () => {
  const html = await render("## References\n\n[@one] First, a long title\nthat wraps, 2024\n[@two] Second, 2025");
  assert.ok(html.includes('<li id="ref-one"><span class="ref-key">[@one]</span> First, a long title that wraps, 2024</li>'), html);
  assert.ok(html.includes('<li id="ref-two"><span class="ref-key">[@two]</span> Second, 2025</li>'), html);
});

// ---- citations in the text ---------------------------------------------------------------------------

const cite = (...parts) => `<span class="citation">[${parts.join("")}]</span>`;
const key = (k) => `<a href="#ref-${k}" class="cite-ref">@${k}</a>`;

test("a citation in the text links each key to its References entry, and the keys are recorded", async () => {
  const { code, metadata } = await renderFull("It says so [@a4e-governance]. Both agree [@one; @two_b, p. 3].");
  assert.equal(code, `<p>It says so ${cite(key("a4e-governance"))}. Both agree ${cite(key("one"), "; ", key("two_b"), ", p. 3")}.</p>`);
  assert.deepEqual(metadata.frontmatter.citedKeys, ["a4e-governance", "one", "two_b"]);
});

test("a citation in code, a bracket that is not a key list, and an email are left as written", async () => {
  const html = await render("Write `[@key]`. See [@not.a.key] and [@] and me@example.org.");
  assert.doesNotMatch(html, /cite-ref/);
});

test("the References list's own keys are not turned into citations, and its keys are recorded", async () => {
  const { code, metadata } = await renderFull(`${REFS}\n\nNot a reference.`);
  assert.doesNotMatch(code, /cite-ref/);
  assert.deepEqual(metadata.frontmatter.referenceKeys, ["a4e-governance", "other"]);
});

// ---- the Tutorial's Outcome box and Check yourself options --------------------------------------------

test("the Outcome box breaks only before each label, not where the author wrapped a line", async () => {
  const html = await render("## Outcome\n\n> **You will have:** a thing\n> that wraps.\n> **Time:** 5 minutes.");
  assert.ok(html.includes("<p><strong>You will have:</strong> a thing\nthat wraps.<br>\n<strong>Time:</strong> 5 minutes.</p>"), html);
});

test("a Check yourself question breaks before each lettered option on its own line, and nowhere else", async () => {
  const html = await render("## Verify\n\n1. What does it hold? See e.g. a. b.\n   a. One thing.\n   b. `two`\n\nText\na. not a list.");
  assert.ok(html.includes("<li>What does it hold? See e.g. a. b.<br>\na. One thing.<br>\nb. <code>two</code></li>"), html);
  assert.ok(html.includes("<p>Text\na. not a list.</p>"), html);
});
