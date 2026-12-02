import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, cpSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runValidation, RULES } from "../src/runner.js";
import { loadContent } from "../src/load.js";

const validRoot = fileURLToPath(new URL("./fixtures/valid-root/", import.meta.url));
const brokenRoot = fileURLToPath(new URL("./fixtures/broken-root/", import.meta.url));

test("valid fixture tree produces no findings", () => {
  assert.deepEqual(runValidation(validRoot), []);
});

test("broken fixture tree reports each expected rule", () => {
  const rules = new Set(runValidation(brokenRoot).map((f) => f.rule));
  for (const expected of ["schema", "template", "crossref", "links", "secrets"]) {
    assert.ok(rules.has(expected), `expected a "${expected}" finding`);
  }
});

test("real repo content validates clean", () => {
  const realRoot = fileURLToPath(new URL("../..", import.meta.url));
  assert.deepEqual(runValidation(realRoot), []);
});

test("the validate command exits 0 on the real content tree", () => {
  const bin = fileURLToPath(new URL("../bin/validate.js", import.meta.url));
  assert.doesNotThrow(() => execFileSync(process.execPath, [bin], { stdio: "pipe" }));
});

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

test("every finding of every fixture tree carries a non-empty fix", () => {
  for (const name of ["valid-root", "broken-root", "secrets-root", "secrets-dotfile-root", "secrets-nested-validator-root", "watchlist-root"]) {
    for (const f of runValidation(join(fixtures, name))) {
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
    runValidation(validRoot, { today: "2026-01-02" });
  } finally {
    RULES.pop();
  }
  const ctx = seen[0];
  assert.equal(ctx.standard, null);
  assert.equal(ctx.scope, null);
  assert.equal(ctx.today, "2026-01-02");
  assert.equal(ctx.baseContent, null);
  assert.equal(ctx.governance, null);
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
    runValidation(validRoot, { scope, changedPaths: ["content/contributions/a/index.md"], notices });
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
    runValidation(validRoot, { baseRoot: validRoot });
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
    assert.deepEqual(runValidation(null, { contributionDir: folder }), []);
    assert.deepEqual(runValidation(brokenRoot, { contributionDir: folder }), []);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("runValidation with neither a root nor a contribution folder throws", () => {
  assert.throws(() => runValidation(null, {}), /root/);
});
