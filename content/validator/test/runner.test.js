import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runValidation, RULES } from "../src/runner.js";
import { loadContent } from "../src/load.js";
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

test("rules receive ctx with the documented defaults", () => {
  const seen = [];
  const probe = { CHECKS: [], check: (content, ctx) => (seen.push(ctx), []) };
  RULES.push(probe);
  try {
    runValidation(validRoot, { today: "2026-01-02", standardDir });
  } finally {
    RULES.pop();
  }
  const ctx = seen[0];
  assert.equal(ctx.standard.version.criteria_version, "2026.12.18");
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
  const probe = { CHECKS: [], check: (content, ctx) => (ctx.notices.push("hello"), seen.push(ctx), []) };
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
  const probe = { CHECKS: [], check: (content, ctx) => (seen.push(ctx.baseContent), []) };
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
    RULES.push({ CHECKS: [], check: (content, ctx) => (seen.push(ctx.contributionDir), []) });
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
