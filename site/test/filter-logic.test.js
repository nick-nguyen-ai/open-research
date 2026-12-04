import test from "node:test";
import assert from "node:assert/strict";
import { applyFilter } from "../src/components/islands/filter-logic.mjs";

const cards = [
  { slug: "a", type: "paper", category: "evals", tags: ["caching"] },
  { slug: "b", type: "tutorial", category: "rag", tags: ["chunking"] },
  { slug: "c", type: "note", category: "evals", tags: ["drift", "caching"] }
];

test("no constraints returns all", () => {
  assert.equal(applyFilter(cards, { type: "all", category: "all", tag: null }).length, 3);
});

test("type and category constrain independently", () => {
  assert.deepEqual(applyFilter(cards, { type: "paper", category: "all", tag: null }).map((c) => c.slug), ["a"]);
  assert.deepEqual(applyFilter(cards, { type: "all", category: "evals", tag: null }).map((c) => c.slug), ["a", "c"]);
});

test("tag matches membership and combines with type", () => {
  assert.deepEqual(applyFilter(cards, { type: "all", category: "all", tag: "caching" }).map((c) => c.slug), ["a", "c"]);
  assert.deepEqual(applyFilter(cards, { type: "note", category: "all", tag: "caching" }).map((c) => c.slug), ["c"]);
});
