// The site lays out cleanly at every width from 320 px to 1440 px (Task 62a fix round 1). The masthead: the
// name and its expansion stay on one line, the links and controls sit beside the name where they fit and take a
// row of their own where they do not, and nothing runs past the masthead's rule or the page's edge. A Note's
// claims list: a long path or commit hash in a claim breaks rather than widening the page. Measured in a browser
// at every 8 px from 320 to 1440 (see the Task 62a report); these tests keep the rules that make it so.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const styleOf = (component) => {
  const source = readFileSync(new URL(`../src/components/${component}`, import.meta.url), "utf8");
  return source.slice(source.indexOf("<style>"), source.indexOf("</style>"));
};
// A component's media query blocks, and its CSS without them.
const MEDIA = /@media([^{]*)\{((?:[^{}]*\{[^}]*\})*)[^}]*\}/g;
// The declarations of a rule, by its exact selector, outside any media query or inside the one named.
function rule(component, selector, media = null) {
  const style = styleOf(component);
  const scope = media === null ? style.replace(MEDIA, "") : [...style.matchAll(MEDIA)].find((m) => m[1].includes(media))?.[2] ?? "";
  const m = new RegExp(`(?:^|[}>/])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(scope);
  assert.ok(m, `no rule for ${selector} in ${component}${media ? ` @media${media}` : ""}`);
  return m[1];
}

test("the masthead wraps as a whole: the links and controls take a row of their own where they do not fit", () => {
  assert.match(rule("Masthead.astro", ".mast"), /flex-wrap:\s*wrap/);
  assert.match(rule("Masthead.astro", ".mast"), /row-gap:\s*\d+px/);
});

test("the name and its expansion never break across lines", () => {
  assert.match(rule("Masthead.astro", ".logo"), /white-space:\s*nowrap/);
});

test("the links and controls wrap among themselves rather than run past the edge", () => {
  assert.match(rule("Masthead.astro", ".right"), /flex-wrap:\s*wrap/);
  assert.match(rule("Masthead.astro", "nav"), /flex-wrap:\s*wrap/);
});

// Contribute, search and the theme switch are one group: when the row wraps they move together, so a control is
// never left alone on a row of its own.
test("the three controls wrap as one group", () => {
  const source = readFileSync(new URL("../src/components/Masthead.astro", import.meta.url), "utf8");
  assert.match(source, /<div class="act">\s*<a class="cta"[^]*?data-search-open[^]*?data-theme-toggle[^]*?<\/div>/);
  assert.match(rule("Masthead.astro", ".act"), /display:\s*flex/);
  assert.match(rule("Masthead.astro", ".act"), /flex-wrap:\s*nowrap/);
});

// Below 360 px the four links do not fit on one row; two rows of two read as deliberate, where a wrapping row
// would leave the last link alone on its own line.
test("on the narrowest screens the four links sit in two rows of two", () => {
  assert.match(rule("Masthead.astro", "nav", "(max-width: 359px)"), /display:\s*grid;[^}]*grid-template-columns:\s*auto auto/);
});

test("a claim's text breaks a long path or commit hash rather than widen the page", () => {
  assert.match(rule("ClaimList.astro", ".ct"), /overflow-wrap:\s*anywhere/);
});
