import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { builtinModules } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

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
    const fresh = readFileSync(out);
    const committed = readFileSync(bundlePath);
    assert.ok(fresh.equals(committed), "a4e-checks.mjs is stale: run npm run bundle:checks");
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
  for (const name of ["runValidation", "loadContent", "loadContribution", "getValidator", "main"]) {
    assert.equal(typeof mod[name], "function", name);
  }
  assert.equal(typeof mod.getValidator("contribution"), "function");
  assert.deepEqual(mod.runValidation(validRoot), []);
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
