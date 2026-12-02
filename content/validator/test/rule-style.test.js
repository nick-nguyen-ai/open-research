import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stringify } from "yaml";
import { check, CHECKS, WORD_LIMIT } from "../src/rules/style.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContribution } from "../src/load.js";
import { loadStandard } from "../src/standard.js";
import { imageReferences } from "../src/prose.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
// "w1 w2 ... wN." as one sentence of exactly n words.
const words = (n, prefix = "word") => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`).join(" ");
const sentence = (n) => `Start ${words(n - 1)}.`;
const D = String.fromCharCode(0x2014);
const FRONT = { id: "demo", type: "note", title: "Demo" };

function withDir({ body, front = FRONT, claims }, fn) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-style-"));
  try {
    mkdirSync(join(dir, "evidence"), { recursive: true });
    writeFileSync(join(dir, "index.md"), `---\n${stringify(front)}---\n\n${body}\n`);
    if (claims) writeFileSync(join(dir, "evidence", "claims.yaml"), stringify(claims));
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const run = (opts) => withDir(typeof opts === "string" ? { body: opts } : opts, (dir) => check(loadContribution(dir), { standard }));
const FRONT_LINES = 1 + Object.keys(FRONT).length + 1; // "---", the keys, "---"; the body starts two lines later (blank line)

test("the rule is registered as C-S6 with the 26-word limit", () => {
  assert.deepEqual(CHECKS, ["C-S6"]);
  assert.equal(WORD_LIMIT, 26);
  assert.ok(RULES.some((r) => r.CHECKS?.includes("C-S6")));
});

test("a 27-word sentence is flagged with its count, the limit, its file line and a fix", () => {
  const findings = run(`Intro.\n\n${sentence(27)}`);
  assert.equal(findings.length, 1);
  const f = findings[0];
  assert.equal(f.rule, "style");
  assert.equal(f.check, "C-S6");
  assert.equal(f.line, FRONT_LINES + 1 + 3);
  assert.match(f.message, /27 words/);
  assert.match(f.message, /limit is 26/);
  assert.match(f.message, new RegExp(`line ${f.line}`));
  assert.ok(f.fix.length > 20);
});

test("a 26-word sentence passes", () => {
  assert.deepEqual(run(sentence(26)), []);
});

test("a 27-word sentence wrapped across three lines is flagged once, at its first line", () => {
  const w = words(26).split(" ");
  const body = `Intro.\n\nStart ${w.slice(0, 9).join(" ")}\n${w.slice(9, 18).join(" ")}\n${w.slice(18).join(" ")}.`;
  const findings = run(body);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /27 words/);
  assert.equal(findings[0].line, FRONT_LINES + 1 + 3);
});

test("a boundary after an abbreviation such as Fig. is not a boundary, a real one is", () => {
  // 13 + 14 words: one sentence if "Fig." were a boundary-free abbreviation misread, two if read right.
  const body = `The results appear in Fig. 2 ${words(8)}. They improve on the baseline ${words(8)} and hold.`;
  assert.deepEqual(run(body), []);
  const joined = `The results appear in Fig. 2 ${words(22)}.`;
  assert.equal(run(joined).length, 1);
});

test("a 40-word block quote is exempt", () => {
  assert.deepEqual(run(`> ${words(40)}.`), []);
});

test("an exact quotation in quotation marks is not counted when the sentence cites its source", () => {
  const quoted = `"${words(30)}"`;
  assert.deepEqual(run({ body: `The authors write ${quoted} [@smith2025].` }), []);
  assert.deepEqual(run({ body: `The authors write “${words(30)}” [3].` }), []);
  const claims = [{ id: "quote-1", kind: "citation", text: "x", refs: ["smith2025"], locator: "p. 1" }];
  assert.deepEqual(run({ body: `The authors write ${quoted} [claim:quote-1].`, claims }), []);
  // Without a citation the same sentence is the author's own prose and is checked.
  const findings = run(`The authors write ${quoted}.`);
  assert.equal(findings.length, 1);
  assert.match(findings[0].fix, /quot/i);
});

test("the author's own words around a cited quotation still count", () => {
  const findings = run(`${words(27)} says "${words(30)}" [@smith2025].`);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /28 words|27 words|29 words/);
});

test("claim markers and citations are not counted", () => {
  const body = `${words(26)} [claim:a-b] [@smith2025; @jones2026] [3, 12] (Lewis et al., 2020).`;
  assert.deepEqual(run(body), []);
  assert.equal(run(`${words(27)} [claim:a-b] [@smith2025].`).length, 1);
});

test("a URL or file path is one word, inline code is one word", () => {
  const url = "https://example.org/a/very/long/path/with.many/dots?and=query&more=values#and-a-fragment";
  assert.deepEqual(run(`${words(22)} see ${url} here.`), []);
  assert.deepEqual(run(`${words(22)} in \`src/validator/rules/style.js --flag value\` here.`), []);
  // The dots of a URL never end a sentence, so a 20 + 20 word pair stays two sentences.
  assert.deepEqual(run(`${words(20)} at https://example.org/a.b.c. ${words(20, "Word")} then.`), []);
});

test("a list item over 26 words is flagged as a list item, 26 is not", () => {
  const long = run(`- ${words(27)}`);
  assert.equal(long.length, 1);
  assert.match(long[0].message, /list item/);
  assert.match(long[0].message, /27 words/);
  assert.deepEqual(run(`- ${words(26)}`), []);
  const wrapped = run(`1. ${words(14)}\n   ${words(13)}`);
  assert.equal(wrapped.length, 1);
  assert.equal(wrapped[0].line, FRONT_LINES + 1 + 1);
});

test("a table cell holding a long URL or path is not a sentence, a cell of prose over the limit is flagged on its row", () => {
  const url = "https://example.org/" + "a".repeat(200) + ".html";
  assert.deepEqual(run(`| Source | Note |\n| --- | --- |\n| ${url} | content/contributions/some-folder/evidence/results/run-1/output.csv |`), []);
  const findings = run(`| Name | Note |\n| --- | --- |\n| a | ${words(10)} |\n| b | ${words(30)} |`);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /table cell/);
  assert.match(findings[0].message, /30 words/);
  assert.equal(findings[0].line, FRONT_LINES + 1 + 4);
});

test("a heading is not a sentence: a long heading is not flagged for length", () => {
  assert.deepEqual(run(`## ${words(40)}`), []);
});

test("an em dash is flagged in a paragraph, a heading, a table cell and the frontmatter title", () => {
  const body = `## Head ${D} line\n\nOne ${D} two.\n\n| A | B |\n| --- | --- |\n| x ${D} y | z |`;
  const findings = run({ body, front: { ...FRONT, title: `A ${D} B` } }).filter((f) => /em dash/.test(f.message));
  assert.deepEqual(findings.map((f) => f.line), [4, FRONT_LINES + 2, FRONT_LINES + 4, FRONT_LINES + 8]);
  assert.match(findings[0].fix, /hyphen/);
  assert.equal(new Set(findings.map((f) => f.rule)).size, 1);
});

test("an em dash inside a fenced block or inline code is program text and is not flagged", () => {
  const body = `Plain \`code ${D} here\` and \`\`a ${D} b\`\`.\n\n\`\`\`\nfenced ${D} too\n\`\`\`\n\n~~~text\nx ${D} y\n~~~\n\nSpan \`one\ntwo ${D} three\` ends.`;
  assert.deepEqual(run(body), []);
  // The line after the code is still scanned, with the true line number.
  const f = run(`\`\`\`\na\n\`\`\`\n\nthen ${D} here`);
  assert.equal(f.length, 1);
  assert.equal(f[0].line, FRONT_LINES + 1 + 5);
});

test("a list item of two short sentences passes; one long sentence in a list item is flagged", () => {
  assert.deepEqual(run(`- Start ${words(14)}. Then ${words(14)}.`), []);
  assert.deepEqual(run(`1. Start ${words(14)}.\n   Then ${words(14)}.`), []);
  const long = run(`- ${sentence(30)}`);
  assert.equal(long.length, 1);
  assert.match(long[0].message, /list item/);
  assert.match(long[0].message, /30 words/);
  // The sentence that is long is reported at its own line inside the item.
  const second = run(`- Short one.\n  ${sentence(30)}`);
  assert.equal(second.length, 1);
  assert.equal(second[0].line, FRONT_LINES + 1 + 2);
});

test("a heading level that is skipped is flagged; going down by one or back up is not", () => {
  const findings = run("## A\n\ntext.\n\n#### B\n");
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /heading/);
  assert.match(findings[0].message, /level 4/);
  assert.match(findings[0].message, /level 2/);
  assert.equal(findings[0].line, FRONT_LINES + 1 + 5);
  assert.deepEqual(run("## A\n\n### B\n\n#### C\n\n## D\n\n### E\n"), []);
  assert.deepEqual(run("## A\n\n### B\n\n#### C\n\n## D\n"), []);
});

test("the first heading is the baseline, a document may start at level 2 or 1", () => {
  assert.deepEqual(run("## A\n\n### B\n"), []);
  assert.deepEqual(run("# A\n\n## B\n"), []);
  assert.equal(run("# A\n\n### B\n").length, 1);
});

test("a heading inside fenced code is not structure", () => {
  assert.deepEqual(run("## A\n\n```md\n#### not a heading\n```\n\n### B\n"), []);
});

test("an image with empty or whitespace alt text is flagged, one with any alt text is not", () => {
  for (const img of ["![](a.png)", "![ ](a.png)", "![   ](a.png)"]) {
    const findings = run(`Text.\n\n${img}`);
    assert.equal(findings.length, 1, img);
    assert.match(findings[0].message, /alt text/);
    assert.equal(findings[0].line, FRONT_LINES + 1 + 3);
    assert.match(findings[0].fix, /describe/i);
  }
  assert.deepEqual(run("![image](a.png)"), []);
  assert.deepEqual(run("![Latency by cache size](a.png)"), []);
});

test("images in code are not images; HTML and reference-style images are checked", () => {
  assert.deepEqual(run("Write `![](a.png)` to embed.\n\n```\n![](b.png)\n```"), []);
  assert.equal(run('<img src="a.png">').length, 1);
  assert.equal(run('<img src="a.png" alt="">').length, 1);
  assert.deepEqual(run('<img src="a.png" alt="A chart">'), []);
  assert.equal(run("![][chart]\n\n[chart]: a.png").length, 1);
  assert.deepEqual(imageReferences("x\n![a](b.png) ![](c.png)"), [{ alt: "a", line: 2 }, { alt: "", line: 2 }]);
});

test("an unquoted <img> alt value counts as alt text", () => {
  assert.deepEqual(run("<img alt=photo src=a.png>"), []);
  assert.deepEqual(imageReferences("<img src=a.png alt=photo>"), [{ alt: "photo", line: 1 }]);
  assert.equal(run("<img src=a.png>").length, 1);
});

test("a contribution with several problems reports each once", () => {
  const findings = run(`## A\n\n#### B\n\n${sentence(30)}\n\nA ${D} b.\n\n![](x.png)`);
  assert.equal(findings.length, 4);
  assert.ok(findings.every((f) => f.fix && f.check === "C-S6" && Number.isInteger(f.line)));
});

test("through runValidation, a 27-word sentence gives one C-S6 finding with a fix", () => {
  withDir({ body: sentence(27) }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S6");
    assert.equal(findings.length, 1);
    assert.ok(findings[0].fix.length > 0);
  });
});
