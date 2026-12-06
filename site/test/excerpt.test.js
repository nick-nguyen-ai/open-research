// Search excerpts come from page text, which is contribution content: hostile. The search overlay renders an
// excerpt as React text and <mark> elements built from excerptParts; nothing of it is ever parsed as HTML.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { excerptParts } from "../src/lib/excerpt.mjs";

test("an excerpt splits into text and marked text at Pagefind's <mark> markers", () => {
  assert.deepEqual(excerptParts("prefix <mark>caching</mark> cut the <mark>wait</mark>."), [
    { text: "prefix ", mark: false }, { text: "caching", mark: true }, { text: " cut the ", mark: false },
    { text: "wait", mark: true }, { text: ".", mark: false }
  ]);
});

test("markup in an excerpt stays text: an img with onerror and an escaped script are never elements", () => {
  const parts = excerptParts(`see <img src=x onerror="alert(1)"> and &lt;script&gt;alert(2)&lt;/script&gt; <mark>here</mark>`);
  assert.deepEqual(parts, [
    { text: `see <img src=x onerror="alert(1)"> and <script>alert(2)</script> `, mark: false },
    { text: "here", mark: true }
  ]);
});

test("nested, unbalanced and stray marks never produce anything but text and marks", () => {
  assert.deepEqual(excerptParts("a <mark>b <mark>c</mark> d</mark> e"), [
    { text: "a ", mark: false }, { text: "b c d", mark: true }, { text: " e", mark: false }
  ]);
  assert.deepEqual(excerptParts("x</mark> y <mark>z"), [{ text: "x y ", mark: false }, { text: "z", mark: true }]);
  assert.deepEqual(excerptParts("<MARK>q</MARK> <mark onclick=alert(1)>r</mark>"), [
    { text: "<MARK>q</MARK> <mark onclick=alert(1)>r", mark: false }
  ]);
  assert.deepEqual(excerptParts(""), []);
  assert.deepEqual(excerptParts(undefined), []);
});

test("the search overlay renders excerpts without innerHTML", () => {
  const source = readFileSync(new URL("../src/components/islands/SearchOverlay.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML/);
  assert.match(source, /excerptParts\(/);
});

test("pagefind is pinned to one exact version", () => {
  const site = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(site.devDependencies.pagefind, /^\d+\.\d+\.\d+$/);
});
