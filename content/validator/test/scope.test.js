import { test } from "node:test";
import assert from "node:assert/strict";
import { affectedIds } from "../src/scope.js";

test("changed holds the id of every contribution with a changed path", () => {
  const { changed, records } = affectedIds([
    "content/contributions/a/index.md",
    "content/contributions/a/figures/one.png",
    "content/contributions/b/runs/r1.yaml",
    "content/contributions/c"
  ]);
  assert.deepEqual([...changed].sort(), ["a", "b"]);
  assert.equal(records.size, 0);
});

test("paths outside content/contributions/<id>/ are ignored", () => {
  const { changed } = affectedIds([
    "content/benchmarks/x.yaml",
    "content/validator/src/runner.js",
    "site/content/contributions/a/index.md",
    "README.md"
  ]);
  assert.equal(changed.size, 0);
});

test("backslash and ./ spellings are normalised", () => {
  const { changed } = affectedIds(["content\\contributions\\a\\index.md", "./content/contributions/b/index.md"]);
  assert.deepEqual([...changed].sort(), ["a", "b"]);
});

test("an empty list gives two empty sets", () => {
  const { changed, records } = affectedIds([]);
  assert.ok(changed instanceof Set && records instanceof Set);
  assert.equal(changed.size + records.size, 0);
});
