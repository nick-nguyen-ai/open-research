import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadContent } from "../src/load.js";

const root = fileURLToPath(new URL("./fixtures/valid-root/", import.meta.url));
const brokenRoot = fileURLToPath(new URL("./fixtures/broken-root/", import.meta.url));

test("loads contributions with parsed frontmatter and body", () => {
  const content = loadContent(root);
  assert.equal(content.errors.length, 0);
  assert.equal(content.contributions.length, 1);
  const c = content.contributions[0];
  assert.equal(c.dirName, "prompt-cache-evals");
  assert.equal(c.frontmatter.tier, "finding");
  assert.match(c.body, /## Summary/);
});

test("normalizes unquoted YAML dates to strings", () => {
  const content = loadContent(root);
  assert.equal(content.contributions[0].frontmatter.created, "2026-07-13");
});

test("loads benchmark records", () => {
  const content = loadContent(root);
  assert.equal(content.benchmarks.length, 1);
  assert.equal(content.benchmarks[0].data.id, "internal-eval-suite");
});

test("an empty content root yields empty collections and no errors", () => {
  const empty = mkdtempSync(join(tmpdir(), "empty-content-"));
  try {
    const content = loadContent(empty);
    assert.deepEqual(content, { root: empty, contributions: [], benchmarks: [], watchlist: [], errors: [] });
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test("the retired record collections are no longer loaded", () => {
  const content = loadContent(root);
  for (const key of ["replications", "endorsements", "adoptions", "reviews"]) {
    assert.equal(key in content, false, `content.${key} must not exist`);
  }
});

test("missing index.md yields a structure finding", () => {
  const content = loadContent(brokenRoot);
  const finding = content.errors.find((e) => e.rule === "structure" && e.file.includes("no-index"));
  assert.ok(finding, "expected a structure finding for the no-index directory");
});

test("malformed record YAML yields a parse finding", () => {
  const content = loadContent(brokenRoot);
  const finding = content.errors.find((e) => e.rule === "parse" && e.file.includes("bad.yaml"));
  assert.ok(finding, "expected a parse finding for bad.yaml");
});
