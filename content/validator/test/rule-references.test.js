import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stringify } from "yaml";
import { check, CHECKS, IDENTIFIER_PATTERNS } from "../src/rules/references.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContribution } from "../src/load.js";
import { loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const OK = { status: "resolved", method: "crossref", date: "2026-12-02", metadata: "equivalent" };
const ref = (key, over = {}) => ({
  key, title: `Title of ${key}`, year: 2025,
  identifier: { kind: "doi", value: "10.1234/abc.5" }, checked: OK, ...over
});

function withDir({ body, refs, claims }, fn) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-refs-"));
  try {
    mkdirSync(join(dir, "evidence"), { recursive: true });
    writeFileSync(join(dir, "index.md"), `---\n${stringify({ id: "demo", type: "note" })}---\n\n${body}\n`);
    if (refs) writeFileSync(join(dir, "evidence", "references.yaml"), stringify(refs));
    if (claims) writeFileSync(join(dir, "evidence", "claims.yaml"), stringify(claims));
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function run(opts) {
  return withDir(opts, (dir) => {
    const notices = [];
    const findings = check(loadContribution(dir), { standard, notices });
    return { findings, notices };
  });
}

test("the rule is C-S5 and is registered", () => {
  assert.deepEqual(CHECKS, ["C-S5"]);
  assert.ok(RULES.some((r) => r.CHECKS === CHECKS));
});

test("a clean contribution gives no finding and no notice", () => {
  const r = run({ body: "Caching helps. [@smith2025]", refs: [ref("smith2025")] });
  assert.deepEqual(r, { findings: [], notices: [] });
});

test("a contribution with no references and no citations is not this rule's business", () => {
  assert.deepEqual(run({ body: "Nothing cited here." }).findings, []);
});

test("[@smith2025; @jones2026] resolves two keys", () => {
  const refs = [ref("smith2025"), ref("jones2026")];
  assert.deepEqual(run({ body: "Both agree. [@smith2025; @jones2026]", refs }).findings, []);
  const { findings } = run({ body: "Both agree. [@smith2025; @jones2026]", refs: [ref("smith2025")] });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /jones2026/);
  assert.doesNotMatch(findings[0].message, /smith2025/);
});

test("a key with no entry names the key and the line, and the fix says what to add", () => {
  const { findings } = run({ body: "Intro.\n\nIt works. [@ghost2024]", refs: [ref("other")] });
  const f = findings.find((x) => /ghost2024/.test(x.message));
  assert.ok(f);
  assert.equal(f.check, "C-S5");
  assert.equal(f.rule, "references");
  assert.equal(f.line, 8);
  assert.match(f.file, /index\.md$/);
  assert.match(f.fix, /references\.yaml/);
});

test("the same missing key twice is reported once", () => {
  const { findings } = run({ body: "A. [@ghost2024]\n\nB. [@ghost2024]" });
  assert.equal(findings.filter((f) => /ghost2024/.test(f.message)).length, 1);
});

test("a citation inside code is not a citation", () => {
  assert.deepEqual(run({ body: "Write `[@ghost2024]` to cite.\n\n```\n[@other]\n```" }).findings, []);
});

test("a bracket that starts with @ but is not a key list is reported", () => {
  const { findings } = run({ body: "See [@smith2025; and others]." , refs: [ref("smith2025")] });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /and others/);
  assert.match(findings[0].fix, /\[@a; @b\]/);
});

test("a citation claim naming a key with no entry is left to C-S3, which already reports it", () => {
  const claims = [{ id: "c", kind: "citation", text: "x", refs: ["ghost2021"], locator: "p. 1" }];
  const { findings } = run({ body: "Fact. [claim:c]", refs: [ref("smith2025")], claims });
  assert.equal(findings.filter((f) => /ghost2021/.test(f.message)).length, 0);
});

test("an entry cited only through a claim counts as cited", () => {
  const claims = [{ id: "c", kind: "citation", text: "x", refs: ["smith2025"], locator: "p. 1" }];
  assert.deepEqual(run({ body: "Fact. [claim:c]", refs: [ref("smith2025")], claims }).findings, []);
});

test("an entry never cited fails with a fix", () => {
  const { findings } = run({ body: "Caching helps. [@smith2025]", refs: [ref("smith2025"), ref("unused2020")] });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /unused2020/);
  assert.match(findings[0].message, /never cited/);
  assert.match(findings[0].file, /references\.yaml$/);
  assert.match(findings[0].fix, /\[@unused2020\]/);
});

test("DOI identifiers", () => {
  const good = ["10.1234/abc", "10.1038/nature12373", "10.123456789/a-b_c(1)"];
  const bad = ["https://doi.org/10.1234/abc", "doi:10.1234/abc", "10.12/abc", "10.1234/", "10.1234/a b", "11.1234/abc"];
  for (const v of good) assert.match(v, IDENTIFIER_PATTERNS.doi, v);
  for (const v of bad) assert.doesNotMatch(v, IDENTIFIER_PATTERNS.doi, v);
  const { findings } = run({
    body: "X. [@a]",
    refs: [ref("a", { identifier: { kind: "doi", value: "https://doi.org/10.1234/abc" } })]
  });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /DOI/);
  assert.match(findings[0].message, /doi\.org/);
  assert.match(findings[0].fix, /10\.1234\/abc/);
});

test("arXiv identifiers: modern and historical forms", () => {
  const [modern, historical] = IDENTIFIER_PATTERNS.arxiv;
  for (const v of ["1706.03762", "2401.12345v2", "0704.0001"]) assert.match(v, modern, v);
  for (const v of ["hep-th/9901001", "math.GT/0309136v2", "cond-mat/0001001"]) assert.match(v, historical, v);
  for (const v of ["arXiv:1706.03762", "1706.037", "1706.03762v", "hep-th/99010", "hep-th/9901001x"]) {
    assert.doesNotMatch(v, modern, v);
    assert.doesNotMatch(v, historical, v);
  }
  const arx = (value) => [ref("a", { identifier: { kind: "arxiv", value }, checked: { status: "unchecked" } })];
  assert.deepEqual(run({ body: "X. [@a]", refs: arx("hep-th/9901001") }).findings, []);
  assert.deepEqual(run({ body: "X. [@a]", refs: arx("1706.03762v5") }).findings, []);
  const { findings } = run({ body: "X. [@a]", refs: arx("arXiv:1706.03762") });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /arXiv/);
});

test("a URL must be https", () => {
  const url = (value) => [ref("a", { identifier: { kind: "url", value }, checked: { status: "unchecked" } })];
  assert.deepEqual(run({ body: "X. [@a]", refs: url("https://example.org/paper") }).findings, []);
  const { findings } = run({ body: "X. [@a]", refs: url("http://example.org/paper") });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /http:\/\//);
  assert.match(findings[0].fix, /https:\/\/example\.org\/paper/);
  assert.equal(run({ body: "X. [@a]", refs: url("example.org/paper") }).findings.length, 1);
  assert.equal(run({ body: "X. [@a]", refs: url("https://") }).findings.length, 1);
});

test("a valid DOI with metadata mismatch fails", () => {
  const refs = [ref("a", { checked: { ...OK, metadata: "mismatch" } })];
  const { findings } = run({ body: "X. [@a]", refs });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /title or year/);
  assert.match(findings[0].fix, /title|year/);
});

test("metadata uncertain passes with the notice", () => {
  const refs = [ref("a", { checked: { ...OK, metadata: "uncertain" } })];
  const { findings, notices } = run({ body: "X. [@a]", refs });
  assert.deepEqual(findings, []);
  assert.deepEqual(notices, ["a: title or year could not be confirmed; reviewers check it"]);
});

test("status inaccessible and unchecked pass", () => {
  for (const status of ["inaccessible", "unchecked"]) {
    const r = run({ body: "X. [@a]", refs: [ref("a", { checked: { status } })] });
    assert.deepEqual(r, { findings: [], notices: [] }, status);
  }
});

test("status not-found fails", () => {
  const { findings } = run({ body: "X. [@a]", refs: [ref("a", { checked: { status: "not-found", method: "crossref", date: "2026-12-02" } })] });
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /not found|not-found/);
  assert.match(findings[0].fix, /correct the identifier|remove/);
});

test("an entry the schema rule rejects is skipped, not reported twice", () => {
  const { findings } = run({ body: "X. [@a]", refs: [{ key: "a", title: "T" }, "oops"] });
  assert.deepEqual(findings, []);
});

test("through runValidation a not-found reference gives one C-S5 finding with a fix", () => {
  const refs = [ref("a", { checked: { status: "not-found" } })];
  withDir({ body: "X. [@a]", refs }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S5");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, "references");
    assert.ok(findings[0].fix.length > 0);
    assert.match(findings[0].file, /references\.yaml$/);
  });
});

test("an entry finding names the line of its key in references.yaml", () => {
  const refs = [ref("smith2025"), ref("unused2020", { checked: { status: "not-found" }, identifier: { kind: "doi", value: "bad" } })];
  withDir({ body: "Caching helps. [@smith2025]", refs }, (dir) => {
    const text = readFileSync(join(dir, "evidence", "references.yaml"), "utf8").split("\n");
    const keyLine = text.findIndex((l) => /key: unused2020/.test(l)) + 1;
    const findings = check(loadContribution(dir), { standard, notices: [] });
    assert.equal(findings.length, 3);
    for (const f of findings) assert.equal(f.line, keyLine, f.message);
  });
});

test("a citation finding names the line of the citation, not the start of its sentence", () => {
  const body = "Intro.\n\nThis sentence starts here and\ncontinues on a second line\nbefore it cites. [@ghost2024]";
  const { findings } = run({ body, refs: [ref("other"), ref("x")] });
  const f = findings.find((x) => /ghost2024/.test(x.message));
  assert.equal(f.line, 10);
  assert.match(f.message, /line 10/);
});

test("an uncited entry in a text that cites with numbers gets a fix naming the [@key] form", () => {
  const { findings } = run({ body: "Retrieval helps [1] and more [2, 3].", refs: [ref("lewis2020")] });
  assert.equal(findings.length, 1);
  assert.match(findings[0].fix, /\[@lewis2020\]/);
  assert.match(findings[0].fix, /numbers such as \[1\]/);
  const plain = run({ body: "Nothing cited.", refs: [ref("lewis2020")] }).findings;
  assert.doesNotMatch(plain[0].fix, /numbers such as/);
});

test("the Note template itself gives no C-S5 finding once its example entries exist", () => {
  const template = readFileSync(join(STANDARD_DIR, "templates", "note.md"), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  const refs = [ref("lewis2020"), ref("gao2023")];
  withDir({ body: template, refs }, (dir) => {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S5");
    assert.deepEqual(findings, []);
  });
  assert.match(template, /\[@lewis2020; @gao2023\]/);
  assert.match(template, /evidence\/references\.yaml/);
});

test("a key written with a character the key pattern does not allow is reported whole, not cut at the character", () => {
  for (const [written, body] of [["@smith.2025", "A. [@smith.2025]"], ["@smith:2025", "A. [@smith:2025, p. 3]"], ["@jones/2026", "A. [@smith2025; @jones/2026]"]]) {
    const { findings } = run({ body, refs: [ref("smith"), ref("smith2025")] });
    const hit = findings.filter((f) => f.message.includes(written));
    assert.equal(hit.length, 1, body);
    assert.match(hit[0].message, /malformed key/);
    assert.doesNotMatch(hit[0].message, /has no entry/);
    assert.match(hit[0].fix, /letters, digits, hyphen or underscore/);
    assert.equal(hit[0].line > 0, true);
  }
});

test("a key followed by a locator is still a key", () => {
  assert.deepEqual(run({ body: "A. [@smith2025, p. 3]\n\nB. [@smith2025 p. 3]", refs: [ref("smith2025")] }).findings, []);
});

test("a metadata mismatch on an entry with no title does not print undefined", () => {
  const refs = [{ key: "a", identifier: { kind: "doi", value: "10.1234/abc.5" }, checked: { ...OK, metadata: "mismatch" } }];
  const { findings } = run({ body: "X. [@a]", refs });
  assert.equal(findings.length, 1);
  assert.doesNotMatch(findings[0].message, /undefined/);
  assert.match(findings[0].message, /different title or year/);
});
