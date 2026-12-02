import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import { check, CHECKS } from "../src/rules/typechecks/note.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContribution } from "../src/load.js";
import { loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const words = (n, prefix = "word") => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`).join(" ");
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const TOOLS = [{ name: "demo-tool", version: "1.2.3" }];
const front = (extra = {}) => ({ id: "demo", type: "note", title: "Demo claim", tools: TOOLS, ...extra });
const obs = (artifact, id = "o") => ({ id, kind: "observation", text: "x", artifact });

// files: path relative to the contribution folder, string or Buffer.
function withDir({ frontmatter = front(), body = "Plain text.", claims, runs, files = {} }, fn) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-note-"));
  try {
    mkdirSync(join(dir, "evidence"), { recursive: true });
    writeFileSync(join(dir, "index.md"), `---\n${stringify(frontmatter)}---\n\n${body}\n`);
    if (claims) writeFileSync(join(dir, "evidence", "claims.yaml"), stringify(claims));
    for (const [id, record] of Object.entries(runs ?? {})) {
      mkdirSync(join(dir, "evidence", "runs"), { recursive: true });
      writeFileSync(join(dir, "evidence", "runs", `${id}.yaml`), stringify(record));
    }
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const run = (opts) => withDir(opts, (dir) => check(loadContribution(dir), { standard }));
const only = (findings, id) => findings.filter((f) => f.check === id);

test("the rule exports CHECKS for the three Note script checks and is registered", () => {
  assert.deepEqual(CHECKS, ["N1.s", "N3.s", "N7"]);
  assert.ok(RULES.some((r) => r.CHECKS === CHECKS && r.check === check));
});

test("N3.s fails on an empty placeholder.txt", () => {
  const f = only(run({ claims: [obs("placeholder.txt")], files: { "evidence/placeholder.txt": "" } }), "N3.s");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /evidence artifact/);
  assert.ok(f[0].fix);
});

test("N3.s fails on a text artifact holding only blank lines", () => {
  assert.equal(only(run({ claims: [obs("a.txt")], files: { "evidence/a.txt": "\n  \n\t\n" } }), "N3.s").length, 1);
});

test("N3.s passes on a valid PNG screenshot", () => {
  assert.deepEqual(only(run({ claims: [obs("shot.png")], files: { "evidence/shot.png": PNG } }), "N3.s"), []);
});

test("N3.s fails on a zero-byte .png", () => {
  assert.equal(only(run({ claims: [obs("shot.png")], files: { "evidence/shot.png": "" } }), "N3.s").length, 1);
});

test("N3.s fails when there is no artifact at all", () => {
  assert.equal(only(run({}), "N3.s").length, 1);
});

test("N3.s accepts a run output as the evidence artifact", () => {
  const record = { id: "r1", recorded: "live", observed: { exit_code: 0, outputs: [{ path: "results/r1/out.txt" }] } };
  assert.deepEqual(only(run({ runs: { r1: record }, files: { "evidence/results/r1/out.txt": "42 rows\n" } }), "N3.s"), []);
});

test("N3.s fails when a tool has no version", () => {
  const f = only(run({ frontmatter: front({ tools: [{ name: "a", version: "1" }, { name: "b" }] }), claims: [obs("a.txt")], files: { "evidence/a.txt": "ok\n" } }), "N3.s");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /version/);
  assert.ok(f[0].fix);
});

test("N3.s passes with no tools and a tools_not_applicable reason", () => {
  const frontmatter = { id: "demo", type: "note", title: "Demo claim", tools_not_applicable: "No software was used; the observation is a reading of a printed manual." };
  assert.deepEqual(only(run({ frontmatter, claims: [obs("a.txt")], files: { "evidence/a.txt": "ok\n" } }), "N3.s"), []);
});

test("N3.s fails when there are neither tools nor a reason", () => {
  const frontmatter = { id: "demo", type: "note", title: "Demo claim" };
  assert.equal(only(run({ frontmatter, claims: [obs("a.txt")], files: { "evidence/a.txt": "ok\n" } }), "N3.s").length, 1);
});

test("N7 counts prose inside a list and a table", () => {
  const body = `${words(500)}.\n\n- ${words(400, "item")}\n\n| a | b |\n| --- | --- |\n| ${words(300, "cell")} | x |\n`;
  const f = only(run({ body }), "N7");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /1,?20\d|1,?2\d\d words|\b12\d\d\b/);
  assert.ok(f[0].fix);
  // The same words without the list and the table are under the limit.
  assert.deepEqual(only(run({ body: `${words(500)}.` }), "N7"), []);
});

test("N7 does not count fenced code", () => {
  const body = `Short text.\n\n\`\`\`\n${words(2000, "code")}\n\`\`\`\n`;
  assert.deepEqual(only(run({ body }), "N7"), []);
});

test("N1.s fails a 16-word title", () => {
  const f = only(run({ frontmatter: front({ title: words(16, "t") }) }), "N1.s");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /16/);
  assert.deepEqual(only(run({ frontmatter: front({ title: words(15, "t") }) }), "N1.s"), []);
});

test("only a Note is checked", () => {
  const frontmatter = front({ type: "tutorial", title: words(30, "t"), tools: undefined });
  assert.deepEqual(run({ frontmatter }), []);
});

test("a Note with one observation artifact and one versioned tool passes every Note check", () => {
  const f = run({ claims: [obs("a.txt")], files: { "evidence/a.txt": "ok\n" } });
  assert.deepEqual(f, []);
});

test("through runValidation, a 16-word title gives one N1.s finding with a fix", () => {
  withDir({ frontmatter: front({ title: words(16, "t") }), claims: [obs("a.txt")], files: { "evidence/a.txt": "ok\n" } }, (dir) => {
    const found = only(runValidation(null, { contributionDir: dir, standardDir: STANDARD_DIR }), "N1.s");
    assert.equal(found.length, 1);
    assert.ok(found[0].fix.length > 0);
  });
});
