import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { STANDARD_DIR } from "./standard-dir.js";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const bundlePath = join(repo, "toolkit/plugins/a4e/checks/a4e-checks.mjs");
const validateMjs = join(repo, "toolkit/plugins/a4e/checks/validate.mjs");
const validateBin = join(repo, "content/validator/bin/validate.js");
const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const validRoot = join(fixtures, "valid-root");
const brokenRoot = join(fixtures, "broken-root");

const isBuiltin = (name) => builtinModules.includes(name.replace(/^node:/, ""));

test("the committed bundle equals a fresh build", async () => {
  const { bundleChecks } = await import(pathToFileURL(join(repo, "scripts/bundle-checks.mjs")).href);
  const tmp = mkdtempSync(join(tmpdir(), "a4e-bundle-"));
  try {
    const out = join(tmp, "a4e-checks.mjs");
    await bundleChecks(out);
    // A Windows checkout may turn the committed file's line endings into CRLF; the content is what must match.
    const text = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
    assert.ok(text(out) === text(bundlePath), "a4e-checks.mjs is stale: run npm run bundle:checks");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("the bundle imports and requires only Node built-ins", () => {
  const source = readFileSync(bundlePath, "utf8");
  assert.ok(!source.includes("\r"), "bundle must use LF line endings");
  // Calls inside a string or template (ajv's generated-code snippets) are not loads, so skip them.
  const specs = [
    ...[...source.matchAll(/^\s*import\s[^"'\n]*?from\s*["']([^"']+)["']/gm)].map((m) => m[1]),
    ...[...source.matchAll(/^\s*import\s*["']([^"']+)["']/gm)].map((m) => m[1]),
    ...[...source.matchAll(/(?<![\w.`"'])(?:__require|require)\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]),
  ];
  assert.ok(specs.length > 0, "expected to find some built-in imports");
  const foreign = specs.filter((s) => !isBuiltin(s));
  assert.deepEqual(foreign, []);
});

test("the built bundle loads and runs", async () => {
  const mod = await import(pathToFileURL(bundlePath).href);
  for (const name of ["runValidation", "loadContent", "loadContribution", "getValidator", "main", "renderReport", "autoMerge"]) {
    assert.equal(typeof mod[name], "function", name);
  }
  assert.equal(typeof mod.getValidator("contribution"), "function");
  assert.deepEqual(mod.runValidation(validRoot, { standardDir: STANDARD_DIR }), []);
});

function run(script, args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
}

test("checks/validate.mjs passes the valid fixture", () => {
  const r = run(validateMjs, [validRoot, "--json"]);
  assert.equal(r.status, 0, r.stderr);
});

test("checks/validate.mjs reports the same findings as bin/validate.js", () => {
  const a = run(validateMjs, [brokenRoot, "--json"]);
  const b = run(validateBin, [brokenRoot, "--json"]);
  assert.equal(a.status, 1);
  assert.equal(b.status, 1);
  assert.deepEqual(JSON.parse(a.stdout), JSON.parse(b.stdout));
  assert.ok(JSON.parse(a.stdout).findings.length > 0);
});

test("checks/validate.mjs applies the auto-merge-paths.json beside it", () => {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-validate-"));
  try {
    const checks = join(tmp, "checks");
    mkdirSync(checks);
    copyFileSync(validateMjs, join(checks, "validate.mjs"));
    copyFileSync(bundlePath, join(checks, "a4e-checks.mjs"));
    cpSync(STANDARD_DIR, join(tmp, "standard"), { recursive: true });
    const changed = join(tmp, "changed.txt");
    writeFileSync(changed, "content/contributions/a/index.md\nREADME.md\n");
    const args = [validRoot, "--json", "--report", join(tmp, "report.md"), "--base-root", validRoot, "--changed-files", changed];

    // No rule file beside it: nothing merges and every changed path blocks.
    let out = JSON.parse(run(join(checks, "validate.mjs"), args).stdout);
    assert.deepEqual(out.blocking_paths, ["content/contributions/a/index.md", "README.md"]);

    writeFileSync(join(checks, "auto-merge-paths.json"),
      JSON.stringify({ allow: ["content/contributions/*/**"], deny: [], also_allow: [] }));
    out = JSON.parse(run(join(checks, "validate.mjs"), args).stdout);
    assert.deepEqual(out.blocking_paths, ["README.md"]);
    assert.equal(out.auto_merge, false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("checks/validate.mjs always passes the standard beside it, and exits 2 when there is none", () => {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-validate-"));
  try {
    const checks = join(tmp, "checks");
    mkdirSync(checks);
    copyFileSync(validateMjs, join(checks, "validate.mjs"));
    copyFileSync(bundlePath, join(checks, "a4e-checks.mjs"));
    const missing = run(join(checks, "validate.mjs"), [validRoot, "--json"]);
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /no A4E standard found at /);
    assert.ok(missing.stderr.includes(join(tmp, "standard")), missing.stderr);

    cpSync(STANDARD_DIR, join(tmp, "standard"), { recursive: true });
    const present = run(join(checks, "validate.mjs"), [validRoot, "--json"]);
    assert.equal(present.status, 0, present.stderr);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
