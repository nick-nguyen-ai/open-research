import { test } from "node:test";
import assert from "node:assert/strict";
import { proseUnits, parseMarkers, sectionOf, wordCount } from "../src/prose.js";

const texts = (units, kind) => units.filter((u) => !kind || u.kind === kind).map((u) => u.text);

test("two sentences in one paragraph are two units", () => {
  const units = proseUnits("The results appear in Fig. 2. They improve on the baseline.\n");
  assert.deepEqual(texts(units), ["The results appear in Fig. 2.", "They improve on the baseline."]);
  assert.ok(units.every((u) => u.kind === "sentence" && u.line === 1));
});

test("a sentence wrapped across three source lines is one unit with the first line number", () => {
  const body = "Intro.\n\nThe method wraps\nacross three\nsource lines.\n";
  const units = proseUnits(body);
  assert.deepEqual(texts(units), ["Intro.", "The method wraps across three source lines."]);
  assert.equal(units[1].line, 3);
});

test("a later sentence in a paragraph carries the line where it starts", () => {
  const units = proseUnits("First one is here.\nSecond one starts\nhere and ends.\n");
  assert.deepEqual(units.map((u) => u.line), [1, 2]);
});

test("abbreviations do not split a sentence", () => {
  for (const abbr of ["e.g.", "i.e.", "etc.", "vs.", "Fig.", "No."]) {
    const units = proseUnits(`We use ${abbr} This Thing here.\n`);
    assert.equal(units.length, 1, abbr);
  }
  assert.equal(proseUnits("Some tools, e.g. this one, work.\n").length, 1);
});

test("a question mark and an exclamation mark end a sentence", () => {
  assert.equal(proseUnits("Does it work? Yes it does! Good.\n").length, 3);
});

test("a table cell holding a URL creates no sentence break and is not split", () => {
  const body = "| Source | Link |\n| --- | --- |\n| Data | https://a.b/c.d?e=f |\n";
  const units = proseUnits(body);
  assert.equal(units.length, 1);
  assert.equal(units[0].kind, "table");
  assert.deepEqual(units[0].cells, [["Source", "Link"], ["Data", "https://a.b/c.d?e=f"]]);
});

test("a bare URL inside a sentence does not end it", () => {
  const units = proseUnits("See https://a.b/c.d?e=f. Then go on.\n");
  assert.deepEqual(texts(units), ["See https://a.b/c.d?e=f.", "Then go on."]);
});

test("a heading inside a fenced block produces no heading unit", () => {
  const body = "## Real\n\n```\n# Heading\n## Another\n```\n\nText after.\n";
  const units = proseUnits(body);
  assert.deepEqual(texts(units, "heading"), ["Real"]);
  assert.equal(units.find((u) => u.text === "Text after.").section, "Real");
});

test("fenced code and HTML comments are removed, line numbers stay true", () => {
  const body = "Before.\n\n```js\nconst a = 1. Not prose.\n```\n\n<!-- hidden. text\nmore -->\n\nAfter.\n";
  const units = proseUnits(body);
  assert.deepEqual(texts(units), ["Before.", "After."]);
  assert.equal(units[1].line, 10);
});

test("inline code becomes the single token CODE and carries no numbers", () => {
  const units = proseUnits("Run `make -j 8` and then `x.y` twice.\n");
  assert.equal(units[0].text, "Run CODE and then CODE twice.");
});

test("link targets are removed and link text is kept", () => {
  const units = proseUnits("See [the paper](https://x.org/a.b.c) and ![a plot](img/p.png). Done.\n");
  assert.deepEqual(texts(units), ["See the paper and a plot.", "Done."]);
});

test("a marker inside inline code is not a marker", () => {
  const units = proseUnits("Write `[claim:x-1]` to mark a claim.\n");
  assert.deepEqual(units[0].markers, []);
  assert.deepEqual(parseMarkers("Write `[claim:x-1]` to mark a claim.\n"), []);
});

test("markers in fenced code and comments are ignored", () => {
  const body = "```\n[claim:in-fence]\n```\n<!-- [claim:in-comment] -->\n[claim:real]\n";
  assert.deepEqual(parseMarkers(body), [{ id: "real", line: 5 }]);
});

test("two adjacent markers give two markers", () => {
  const body = "Accuracy rose to 91% [claim:a][claim:b].\n";
  assert.deepEqual(parseMarkers(body), [{ id: "a", line: 1 }, { id: "b", line: 1 }]);
  assert.deepEqual(proseUnits(body)[0].markers, ["a", "b"]);
});

test("marker ids follow the id grammar", () => {
  const body = "[claim:Bad] [claim:-bad] [claim:ok-1] [claim:9x]\n";
  assert.deepEqual(parseMarkers(body).map((m) => m.id), ["ok-1", "9x"]);
});

test("a marker after the full stop stays with its sentence", () => {
  const units = proseUnits("Accuracy is 91%. [claim:acc] Next sentence.\n");
  assert.deepEqual(texts(units), ["Accuracy is 91%. [claim:acc]", "Next sentence."]);
  assert.deepEqual(units[0].markers, ["acc"]);
});

test("a blockquote is kind quote", () => {
  const units = proseUnits("> A quoted line that\n> wraps. And continues.\n\nPlain.\n");
  assert.equal(units[0].kind, "quote");
  assert.equal(units[0].text, "A quoted line that wraps. And continues.");
  assert.equal(units[1].kind, "sentence");
});

test("a table carries the markers of its caption line, above or below", () => {
  const above = "Table 1: cost [claim:cost]\n| a | b |\n|---|---|\n| 1 | 2 |\n";
  const u = proseUnits(above);
  const t = u.find((x) => x.kind === "table");
  assert.deepEqual(t.markers, ["cost"]);
  assert.deepEqual(t.cells, [["a", "b"], ["1", "2"]]);
  assert.equal(t.line, 2);

  const below = "| a | b |\n|---|---|\n| 1 | 2 |\nTable 2: size [claim:size]\n";
  assert.deepEqual(proseUnits(below).find((x) => x.kind === "table").markers, ["size"]);

  const none = "| a |\n|---|\n| 1 |\n\n\nTable 3: far [claim:far]\n";
  assert.deepEqual(proseUnits(none).find((x) => x.kind === "table").markers, []);
});

test("a caption separated from its table by exactly one blank line still attaches; two blank lines do not", () => {
  const below = "| a |\n|---|\n| 1 |\n\nTable 1: near [claim:near]\n";
  assert.deepEqual(proseUnits(below).find((x) => x.kind === "table").markers, ["near"]);
  const above = "Table 1: near [claim:near]\n\n| a |\n|---|\n| 1 |\n";
  assert.deepEqual(proseUnits(above).find((x) => x.kind === "table").markers, ["near"]);
  const farBelow = "| a |\n|---|\n| 1 |\n\n\nTable 1: far [claim:far]\n";
  assert.deepEqual(proseUnits(farBelow).find((x) => x.kind === "table").markers, []);
  const farAbove = "Table 1: far [claim:far]\n\n\n| a |\n|---|\n| 1 |\n";
  assert.deepEqual(proseUnits(farAbove).find((x) => x.kind === "table").markers, []);
});

test("across one blank line only a caption-shaped line attaches: Table <n> or Table:, or markers alone", () => {
  const tableOf = (cap, gap = "\n\n") => proseUnits(`${cap}${gap}| a |\n|---|\n| 1 |\n`).find((x) => x.kind === "table").markers;
  assert.deepEqual(tableOf("Table 3: size [claim:a]"), ["a"]);
  assert.deepEqual(tableOf("table: size [claim:a]"), ["a"]);
  assert.deepEqual(tableOf("[claim:a] [claim:b]"), ["a", "b"]);
  assert.deepEqual(tableOf("Accuracy was 91.2% [claim:a]."), []);
  assert.deepEqual(tableOf("Tables help [claim:a]."), []);
  assert.deepEqual(tableOf("Accuracy was 91.2% [claim:a].", "\n"), ["a"], "a touching line keeps today's behaviour");
  const below = proseUnits("| a |\n|---|\n| 1 |\n\nSee the results [claim:a].\n").find((x) => x.kind === "table").markers;
  assert.deepEqual(below, []);
});

test("list items are their own units, wrapped lines join", () => {
  const body = "- First item. Two sentences.\n- Second item\n  wraps here\n1. Numbered\n";
  const units = proseUnits(body);
  assert.deepEqual(units.map((u) => u.kind), ["list-item", "list-item", "list-item"]);
  assert.deepEqual(texts(units), ["First item. Two sentences.", "Second item wraps here", "Numbered"]);
  assert.deepEqual(units.map((u) => u.line), [1, 2, 4]);
});

test("section is the nearest preceding level-2 heading", () => {
  const body = "# Title\n\nIntro.\n\n## Method\n\nWe do it.\n\n### Detail\n\nMore.\n\n## Results\n\nDone.\n";
  const units = proseUnits(body);
  const by = (t) => units.find((u) => u.text === t);
  assert.equal(by("Intro.").section, null);
  assert.equal(by("We do it.").section, "Method");
  assert.equal(by("More.").section, "Method");
  assert.equal(by("Done.").section, "Results");
  assert.equal(by("Detail").kind, "heading");
});

test("CRLF input behaves like LF", () => {
  const units = proseUnits("One.\r\nTwo\r\nwraps.\r\n");
  assert.deepEqual(texts(units), ["One.", "Two wraps."]);
  assert.deepEqual(units.map((u) => u.line), [1, 2]);
});

test("sectionOf returns the text and the line where it starts", () => {
  const body = "# T\n\n## Abstract\nLine one.\nLine two.\n\n```\n## Not a heading\n```\n\n## Next\nOther.\n";
  const s = sectionOf(body, "Abstract");
  assert.equal(s.startLine, 4);
  assert.match(s.text, /^Line one\.\nLine two\./);
  assert.match(s.text, /## Not a heading/);
  assert.doesNotMatch(s.text, /Other/);
  assert.equal(sectionOf(body, "Missing"), null);
  assert.equal(sectionOf(body, "Next").text.trim(), "Other.");
});

test("sectionOf ignores a heading inside a fence", () => {
  assert.equal(sectionOf("```\n## Abstract\nx\n```\n", "Abstract"), null);
});

test("wordCount counts whitespace separated tokens", () => {
  assert.equal(wordCount(""), 0);
  assert.equal(wordCount("  a  b\tc\nd "), 4);
  assert.equal(wordCount("Run CODE twice"), 3);
});

test("a marker or bracket right after the stop stays with its sentence", () => {
  assert.deepEqual(texts(proseUnits("91%.[claim:a] Next sentence.\n")), ["91%.[claim:a]", "Next sentence."]);
  assert.deepEqual(texts(proseUnits("It works.[1] Then it fails.\n")), ["It works.[1]", "Then it fails."]);
  const u = proseUnits("91%.\n[claim:acc]\nNext.\n");
  assert.deepEqual(texts(u), ["91%. [claim:acc]", "Next."]);
  assert.deepEqual(u[0].markers, ["acc"]);
  assert.equal(u[1].line, 3);
});

test("honorifics, et al., and single initials do not split", () => {
  for (const s of ["Smith et al. Showed it.", "Dr. Jones agreed.", "J. Smith agreed.", "See Eq. 3 and Sec. 4 and Ref. 5.",
    "Mr. Lee, Mrs. Lee, Ms. Lee and Prof. Lee met.", "Use approx. Ten items, cf. Table 1."]) {
    assert.equal(proseUnits(s + "\n").length, 1, s);
  }
});

test("a wrapped line starting like a list marker continues the paragraph", () => {
  assert.deepEqual(texts(proseUnits("It happened in\n2019. Then more.\n")), ["It happened in 2019.", "Then more."]);
  assert.deepEqual(texts(proseUnits("We counted\n- 3 items and\n+ 4 more.\n")), ["We counted - 3 items and + 4 more."]);
  assert.equal(proseUnits("Intro\n1. one\n2. two\n").filter((u) => u.kind === "list-item").length, 2);
  assert.equal(proseUnits("- a\n- b\n").filter((u) => u.kind === "list-item").length, 2);
});

test("a sentence may start with a digit, and a parenthetical citation closes the previous one", () => {
  assert.deepEqual(texts(proseUnits("We used 3 seeds. 10 epochs each.\n")), ["We used 3 seeds.", "10 epochs each."]);
  assert.deepEqual(texts(proseUnits("It works. (Smith 2020) Then fails.\n")), ["It works. (Smith 2020)", "Then fails."]);
});

test("fenced code inside a list item or a quote is blanked", () => {
  const body = "- item\n  ```\n  # Heading\n  Not prose. Really.\n  ```\n\n> ```\n> # Quoted heading\n> Code. Here.\n> ```\n\nAfter.\n";
  assert.deepEqual(texts(proseUnits(body)), ["item", "After."]);
});

test("a link target containing a parenthesis leaves no stray bracket", () => {
  assert.equal(proseUnits("See [Rust](https://en.wikipedia.org/wiki/Rust_(language)) now.\n")[0].text, "See Rust now.");
});

test("a table without leading pipes is a table", () => {
  const u = proseUnits("a | b\n--- | ---\n1 | 2\n\nAfter.\n");
  assert.equal(u[0].kind, "table");
  assert.deepEqual(u[0].cells, [["a", "b"], ["1", "2"]]);
  assert.equal(u[1].text, "After.");
});

test("a page locator does not end a sentence", () => {
  const units = proseUnits("It is shown in the paper [@smith2025, p. 3] and holds.");
  assert.equal(units.length, 1);
});
