import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check } from "../src/rules/crossrefs.js";
import { runValidation } from "../src/runner.js";
import { STANDARD_DIR } from "./standard-dir.js";

function content(overrides = {}) {
  return {
    root: "/fake",
    contributions: [
      {
        dirName: "prompt-cache-evals", dir: "d", file: "contrib.md",
        frontmatter: { id: "prompt-cache-evals", benchmarks: ["internal-eval-suite"], related: { internal: [] } },
        body: "", raw: ""
      }
    ],
    benchmarks: [{ file: "b.yaml", data: { id: "internal-eval-suite" } }],
    errors: [],
    ...overrides
  };
}

test("all references resolving produces no findings", () => {
  assert.deepEqual(check(content()), []);
});

test("unknown benchmark refs in frontmatter are flagged", () => {
  const c = content();
  c.contributions[0].frontmatter.benchmarks = ["also-nope"];
  const findings = check(c);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule, "crossref");
  assert.match(findings[0].message, /also-nope/);
});

test("unknown related.internal id is flagged", () => {
  const c = content();
  c.contributions[0].frontmatter.related.internal = ["missing-friend"];
  const findings = check(c);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /missing-friend/);
});

// ---- Task 51 fix round 1: crossrefs is an invariant rule ----

test("a benchmarks-only pull request that deletes a benchmark an unchanged contribution names gets the crossref finding", () => {
  const root = mkdtempSync(join(tmpdir(), "a4e-crossrefs-scope-"));
  try {
    cpSync(fileURLToPath(new URL("./fixtures/valid-root/", import.meta.url)), root, { recursive: true });
    rmSync(join(root, "benchmarks", "internal-eval-suite.yaml"));
    // The changed path content/benchmarks/internal-eval-suite.yaml names no contribution: both sets are empty.
    const findings = runValidation(root, { standardDir: STANDARD_DIR, scope: { changed: new Set(), records: new Set() } });
    assert.deepEqual(findings.map((f) => f.rule), ["crossref"]);
    assert.match(findings[0].message, /benchmark "internal-eval-suite" is not in the benchmark registry/);
    assert.ok(findings[0].fix);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
