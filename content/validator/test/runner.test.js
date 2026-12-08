import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runValidation, RULES } from "../src/runner.js";
import { loadContent } from "../src/load.js";
import * as filesRule from "../src/rules/files.js";
import * as safetyRule from "../src/rules/safety.js";
import * as crossrefRule from "../src/rules/crossrefs.js";
import * as linksRule from "../src/rules/links.js";
import * as recordsRule from "../src/rules/records.js";
import * as schemaRule from "../src/rules/schema.js";
import * as scorecardRule from "../src/rules/scorecard.js";
import * as scorecardImmutableRule from "../src/rules/scorecard-immutable.js";
import { STANDARD_DIR } from "./standard-dir.js";

const validRoot = fileURLToPath(new URL("./fixtures/valid-root/", import.meta.url));
const brokenRoot = fileURLToPath(new URL("./fixtures/broken-root/", import.meta.url));
const standardDir = STANDARD_DIR;

test("valid fixture tree produces no findings", () => {
  assert.deepEqual(runValidation(validRoot, { standardDir }), []);
});

test("broken fixture tree reports each expected rule", () => {
  const rules = new Set(runValidation(brokenRoot, { standardDir }).map((f) => f.rule));
  for (const expected of ["schema", "template", "crossref", "links", "safety"]) {
    assert.ok(rules.has(expected), `expected a "${expected}" finding`);
  }
});

test("real repo content validates clean", () => {
  const realRoot = fileURLToPath(new URL("../..", import.meta.url));
  assert.deepEqual(runValidation(realRoot, { standardDir }), []);
});

test("the validate command exits 0 on the real content tree", () => {
  const bin = fileURLToPath(new URL("../bin/validate.js", import.meta.url));
  assert.doesNotThrow(() => execFileSync(process.execPath, [bin], { stdio: "pipe" }));
});

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

test("every finding of every fixture tree carries a non-empty fix", () => {
  for (const name of ["valid-root", "broken-root", "secrets-root", "watchlist-root"]) {
    for (const f of runValidation(join(fixtures, name), { standardDir })) {
      assert.ok(typeof f.fix === "string" && f.fix.length > 0, `${name}: ${f.rule}: ${f.message} has no fix`);
    }
  }
});

test("every registered rule exports CHECKS as an array and check as a function", () => {
  assert.ok(RULES.length >= 5);
  for (const rule of RULES) {
    assert.ok(Array.isArray(rule.CHECKS));
    assert.equal(typeof rule.check, "function");
  }
});

test("every module in RULES exports KIND as invariant or publication", () => {
  for (const rule of RULES) assert.ok(rule.KIND === "invariant" || rule.KIND === "publication", `${rule.check.name}: KIND ${rule.KIND}`);
});

test("files, safety, crossrefs, links, records and scorecard immutability are the invariant rules; everything else is a publication rule", () => {
  const invariant = [filesRule, safetyRule, crossrefRule, linksRule, recordsRule, scorecardImmutableRule];
  for (const rule of invariant) assert.ok(RULES.includes(rule));
  assert.deepEqual(RULES.filter((r) => r.KIND === "invariant"), RULES.filter((r) => invariant.includes(r)));
  assert.equal(scorecardRule.KIND, "publication");
  assert.equal(schemaRule.KIND, "publication");
});

test("a rule without a valid KIND is refused, never run in the wrong scope", () => {
  for (const KIND of [undefined, "other"]) {
    RULES.push({ KIND, CHECKS: [], check: () => [] });
    try {
      assert.throws(() => runValidation(validRoot, { standardDir }), /KIND/);
    } finally {
      RULES.pop();
    }
  }
});

test("rules receive ctx with the documented defaults", () => {
  const seen = [];
  const probe = { KIND: "publication", CHECKS: [], check: (content, ctx) => (seen.push(ctx), []) };
  RULES.push(probe);
  try {
    runValidation(validRoot, { today: "2026-01-02", standardDir });
  } finally {
    RULES.pop();
  }
  const ctx = seen[0];
  assert.equal(ctx.standard.version.criteria_version, "2026.12.19");
  assert.equal(ctx.standard.dir, resolve(standardDir));
  assert.equal(ctx.scope, null);
  assert.equal(ctx.contributionDir, null);
  assert.equal(ctx.today, "2026-01-02");
  assert.equal(ctx.baseContent, null);
  // No governance folder in the fixture and no base: the editors file is <root>/governance, absent, so no editors.
  assert.equal(ctx.governance.file, join(validRoot, "governance", "editors.yaml"));
  assert.deepEqual(ctx.governance.editors, []);
  assert.deepEqual([...ctx.changedPaths], []);
  assert.deepEqual(ctx.notices, []);
});

test("scope, changedPaths and notices are passed through; the notices array is the caller's", () => {
  const seen = [];
  const probe = { KIND: "publication", CHECKS: [], check: (content, ctx) => (ctx.notices.push("hello"), seen.push(ctx), []) };
  RULES.push(probe);
  const notices = [];
  const scope = { changed: new Set(["a"]), records: new Set() };
  try {
    runValidation(validRoot, { scope, changedPaths: ["content/contributions/a/index.md"], notices, standardDir });
  } finally {
    RULES.pop();
  }
  assert.equal(seen[0].scope, scope);
  assert.deepEqual([...seen[0].changedPaths], ["content/contributions/a/index.md"]);
  assert.deepEqual(notices, ["hello"]);
});

test("baseRoot loads ctx.baseContent", () => {
  const seen = [];
  const probe = { KIND: "publication", CHECKS: [], check: (content, ctx) => (seen.push(ctx.baseContent), []) };
  RULES.push(probe);
  try {
    runValidation(validRoot, { baseRoot: validRoot, standardDir });
  } finally {
    RULES.pop();
  }
  assert.deepEqual(seen[0].contributions.map((c) => c.dirName), loadContent(validRoot).contributions.map((c) => c.dirName));
  assert.equal(seen[0].contributions.length, 1);
});

test("contributionDir validates just that folder, wherever it is", () => {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-runner-"));
  try {
    const folder = join(tmp, "prompt-cache-evals");
    cpSync(join(validRoot, "contributions", "prompt-cache-evals"), folder, { recursive: true });
    assert.deepEqual(runValidation(null, { contributionDir: folder, standardDir }), []);
    assert.deepEqual(runValidation(brokenRoot, { contributionDir: folder, standardDir }), []);
    // Rules see the folder, so a check that runs only on what is being changed (U9) knows this is one.
    const seen = [];
    RULES.push({ KIND: "publication", CHECKS: [], check: (content, ctx) => (seen.push(ctx.contributionDir), []) });
    try {
      runValidation(null, { contributionDir: folder, standardDir });
    } finally {
      RULES.pop();
    }
    assert.deepEqual(seen, [folder]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("runValidation with neither a root nor a contribution folder throws", () => {
  assert.throws(() => runValidation(null, { standardDir }), /root/);
});

test("runValidation refuses a scope without a changed Set rather than skipping scorecard verification", () => {
  assert.throws(() => runValidation(validRoot, { scope: { ids: ["a"] }, standardDir }), /ctx.scope/);
});

// ---- Task 51: invariant and publication rules (N31) ----

// A content root with two Notes: prompt-cache-evals, and other-note, a copy that names prompt-cache-evals in related.internal.
function twoNotes() {
  const root = mkdtempSync(join(tmpdir(), "a4e-runner-scope-"));
  cpSync(validRoot, root, { recursive: true });
  const other = join(root, "contributions", "other-note");
  cpSync(join(root, "contributions", "prompt-cache-evals"), other, { recursive: true });
  const index = join(other, "index.md");
  writeFileSync(index, readFileSync(index, "utf8").replace("id: prompt-cache-evals", "id: other-note").replace("benchmarks: [internal-eval-suite]", "benchmarks: [internal-eval-suite]\nrelated:\n  internal: [prompt-cache-evals]"));
  return root;
}

// Records the contributions each kind of rule is given.
function seen(root, opts) {
  const ids = { invariant: [], publication: [] };
  const probe = (KIND) => ({ KIND, CHECKS: [], check: (content) => (ids[KIND].push(content.contributions.map((c) => c.dirName).sort()), []) });
  RULES.push(probe("invariant"), probe("publication"));
  try {
    return { findings: runValidation(root, { standardDir, ...opts }), ids: { invariant: ids.invariant[0], publication: ids.publication[0] } };
  } finally {
    RULES.splice(-2, 2);
  }
}

test("with a scope, publication rules see only the changed contributions and invariant rules see every one", () => {
  const root = twoNotes();
  try {
    const { findings, ids } = seen(root, { scope: { changed: new Set(["other-note"]), records: new Set(["prompt-cache-evals"]) } });
    // other-note is changed and has no scorecard; prompt-cache-evals is reached by a record and has none to read.
    assert.deepEqual(findings.map((f) => [f.rule, f.message]), [["scorecard", "the contribution \"other-note\" has no author scorecard in reviews/"]]);
    assert.deepEqual(ids.publication, ["other-note"]);
    assert.deepEqual(ids.invariant, ["other-note", "prompt-cache-evals"]);
    assert.deepEqual(seen(root, { scope: { changed: new Set(), records: new Set() } }).ids.publication, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("with scope null, publication rules see every contribution, as a whole-tree check (ruling S3-1)", () => {
  const root = twoNotes();
  try {
    const { findings, ids } = seen(root, {});
    assert.deepEqual(findings, []);
    assert.deepEqual(ids.publication, ["other-note", "prompt-cache-evals"]);
    assert.deepEqual(ids.invariant, ["other-note", "prompt-cache-evals"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a changed contribution naming an unchanged one in related.internal gives no cross-reference finding", () => {
  const root = twoNotes();
  try {
    const notScorecard = (findings) => findings.filter((f) => f.rule !== "scorecard");
    assert.deepEqual(notScorecard(runValidation(root, { standardDir, scope: { changed: new Set(["other-note"]), records: new Set() } })), []);
    const index = join(root, "contributions", "other-note", "index.md");
    writeFileSync(index, readFileSync(index, "utf8").replace("internal: [prompt-cache-evals]", "internal: [no-such-note]"));
    const findings = notScorecard(runValidation(root, { standardDir, scope: { changed: new Set(["other-note"]), records: new Set() } }));
    assert.deepEqual(findings.map((f) => f.rule), ["crossref"]);
    assert.match(findings[0].message, /no-such-note/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("runValidation with contributionDir and no scope gives no scorecard finding on a draft without reviews/ (ruling S3-2)", () => {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-runner-draft-"));
  try {
    const folder = join(tmp, "prompt-cache-evals");
    cpSync(join(validRoot, "contributions", "prompt-cache-evals"), folder, { recursive: true });
    const findings = runValidation(null, { contributionDir: folder, standardDir });
    assert.deepEqual(findings, []);
    // The same folder with a scope that names it is a changed contribution with no author scorecard.
    const scoped = runValidation(null, { contributionDir: folder, standardDir, scope: { changed: new Set(["prompt-cache-evals"]), records: new Set() } });
    assert.deepEqual(scoped.map((f) => f.rule), ["scorecard"]);
    assert.match(scoped[0].message, /no author scorecard/);
    // The folder is treated as changed whatever the scope: a scope naming another id still runs the content checks
    // on it, and scorecard verification, which follows scope.changed alone, does not run.
    const given = [];
    RULES.push({ KIND: "publication", CHECKS: [], check: (content) => (given.push(content.contributions.map((c) => c.dirName)), []) });
    try {
      assert.deepEqual(runValidation(null, { contributionDir: folder, standardDir, scope: { changed: new Set(["another"]), records: new Set() } }), []);
    } finally {
      RULES.pop();
    }
    assert.deepEqual(given, [["prompt-cache-evals"]]);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("with a scope, load-time C-S3 errors are kept only for changed contributions; parse errors always", () => {
  const root = twoNotes();
  try {
    const claims = join(root, "contributions", "prompt-cache-evals", "evidence", "claims.yaml");
    writeFileSync(claims, readFileSync(claims, "utf8") + readFileSync(claims, "utf8"));
    const load = (findings) => findings.filter((f) => f.rule === "load").map((f) => f.message);
    const run = (scope) => runValidation(root, { standardDir, scope });
    const duplicate = ['duplicate claim id "nightly-log"'];
    assert.deepEqual(load(run(null)), duplicate, "a whole-tree run reports it");
    assert.deepEqual(load(run({ changed: new Set(["prompt-cache-evals"]), records: new Set() })), duplicate);
    assert.deepEqual(load(run({ changed: new Set(["other-note"]), records: new Set() })), [], "not for an unchanged contribution");
    // A file that cannot be read at all is reported whatever the scope.
    writeFileSync(join(root, "contributions", "prompt-cache-evals", "evidence", "references.yaml"), "key: [unclosed\n");
    const parse = run({ changed: new Set(["other-note"]), records: new Set() }).filter((f) => f.rule === "parse");
    assert.equal(parse.length, 1);
    assert.match(parse[0].file, /prompt-cache-evals[\\/]evidence[\\/]references\.yaml$/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("runValidation refuses a scope whose records is not a Set", () => {
  assert.throws(() => runValidation(validRoot, { scope: { changed: new Set(), records: ["a"] }, standardDir }), /ctx.scope/);
});
