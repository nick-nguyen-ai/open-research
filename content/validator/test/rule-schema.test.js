import { test } from "node:test";
import assert from "node:assert/strict";
import { check, CHECKS } from "../src/rules/schema.js";

const goodFm = {
  id: "prompt-cache-evals",
  title: "Prompt caching cut our eval suite cost by 60%",
  type: "note",
  authors: [{ name: "Nick", handle: "nick-l", team: "Model Validation" }],
  category: "evals",
  tags: ["caching"],
  lifecycle: "published",
  created: "2026-07-13",
  updated: "2026-07-13"
};

function content(overrides = {}) {
  return {
    root: "/fake",
    contributions: [],
    benchmarks: [],
    errors: [],
    ...overrides
  };
}

function run(frontmatter, dirName = "prompt-cache-evals") {
  return check(content({ contributions: [{ dirName, dir: "d", file: "f", frontmatter, body: "", raw: "" }] }));
}

function without(obj, ...keys) {
  const copy = { ...obj };
  for (const k of keys) delete copy[k];
  return copy;
}

test("exports its check id", () => {
  assert.deepEqual(CHECKS, ["C-S1"]);
});

test("valid content produces no findings", () => {
  assert.deepEqual(run(goodFm), []);
});

test("every contribution type validates", () => {
  assert.deepEqual(run({ ...goodFm, type: "tutorial" }), []);
  assert.deepEqual(run({ ...goodFm, type: "technical-report" }), []);
  assert.deepEqual(run({ ...goodFm, type: "paper", paper_kind: "empirical" }), []);
  assert.deepEqual(run({ ...goodFm, type: "paper", paper_kind: "survey" }), []);
});

test("tier is rejected with a message naming type", () => {
  const findings = run({ ...without(goodFm, "type"), tier: "note" });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /\btype\b/.test(f.message)), JSON.stringify(findings));
  assert.ok(findings.some((f) => /"tier"/.test(f.message)));
});

test("an unknown type value is rejected", () => {
  assert.ok(run({ ...goodFm, type: "finding" }).length >= 1);
  assert.ok(run({ ...goodFm, type: "research-paper" }).length >= 1);
});

test("type paper without paper_kind is rejected", () => {
  const findings = run({ ...goodFm, type: "paper" });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /paper_kind/.test(f.message)));
});

test("paper_kind outside the paper type is rejected", () => {
  const findings = run({ ...goodFm, type: "note", paper_kind: "empirical" });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /paper_kind/.test(f.message)));
});

test("an unknown paper_kind is rejected", () => {
  assert.ok(run({ ...goodFm, type: "paper", paper_kind: "opinion" }).length >= 1);
});

test("compares_items is allowed on a note only", () => {
  assert.deepEqual(run({ ...goodFm, compares_items: true }), []);
  assert.deepEqual(run({ ...goodFm, compares_items: false }), []);
  const findings = run({ ...goodFm, type: "tutorial", compares_items: true });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /compares_items/.test(f.message)));
});

test("an author without a handle is rejected", () => {
  const findings = run({ ...goodFm, authors: [{ name: "Nick", team: "Model Validation" }] });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /handle/.test(f.message)));
});

test("an author handle must be 1 to 39 letters, digits or hyphens", () => {
  for (const handle of ["", "has space", "under_score", "a".repeat(40)]) {
    assert.ok(run({ ...goodFm, authors: [{ name: "N", handle }] }).length >= 1, `handle "${handle}"`);
  }
  assert.deepEqual(run({ ...goodFm, authors: [{ name: "N", handle: "a".repeat(39) }] }), []);
});

test("team is optional on an author", () => {
  assert.deepEqual(run({ ...goodFm, authors: [{ name: "Nick", handle: "nick-l" }] }), []);
});

test("author email and division are rejected", () => {
  assert.ok(run({ ...goodFm, authors: [{ name: "N", handle: "n", email: "n@example.com" }] }).length >= 1);
  assert.ok(run({ ...goodFm, authors: [{ name: "N", handle: "n", division: "D" }] }).length >= 1);
});

test("status is rejected with a message naming lifecycle", () => {
  const findings = run({ ...without(goodFm, "lifecycle"), status: "published" });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /lifecycle/.test(f.message)), JSON.stringify(findings));
  assert.ok(findings.some((f) => /"status"/.test(f.message)));
});

test("lifecycle draft is rejected", () => {
  assert.ok(run({ ...goodFm, lifecycle: "draft" }).length >= 1);
});

test("lifecycle superseded requires superseded_by", () => {
  const findings = run({ ...goodFm, lifecycle: "superseded" });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /superseded_by/.test(f.message)));
  assert.deepEqual(run({ ...goodFm, lifecycle: "superseded", superseded_by: "newer-note" }), []);
});

test("superseded_by is rejected while the contribution is published", () => {
  const findings = run({ ...goodFm, superseded_by: "newer-note" });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /superseded_by/.test(f.message)));
});

test("tools_not_applicable needs at least 20 characters", () => {
  const findings = run({ ...goodFm, tools_not_applicable: "too short" });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /tools_not_applicable/.test(f.message)));
  assert.deepEqual(run({ ...goodFm, tools_not_applicable: "A conceptual write-up with no tools." }), []);
});

test("tools with an entry and tools_not_applicable are mutually exclusive", () => {
  const na = "A conceptual write-up with no tools.";
  assert.deepEqual(run({ ...goodFm, tools: [{ name: "vitest", version: "2.1.0" }] }), []);
  assert.deepEqual(run({ ...goodFm, tools: [{ name: "vitest" }, { name: "node" }] }), []);
  const findings = run({ ...goodFm, tools: [{ name: "vitest" }], tools_not_applicable: na });
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /tools/.test(f.message)));
});

test("methods and datasets are arrays of strings", () => {
  assert.deepEqual(run({ ...goodFm, methods: ["bm25"], datasets: ["beir"] }), []);
  assert.ok(run({ ...goodFm, methods: "bm25" }).length >= 1);
  assert.ok(run({ ...goodFm, datasets: [1] }).length >= 1);
});

test("the retired fields are rejected", () => {
  for (const extra of [
    { replication_bundle: "bundle/" },
    { result: "-60% cost" },
    { result_detail: "$18.40 to $7.30" }
  ]) {
    assert.ok(run({ ...goodFm, ...extra }).length >= 1, JSON.stringify(extra));
  }
});

test("flags a missing required field", () => {
  const findings = run(without(goodFm, "title"));
  assert.ok(findings.length >= 1);
  assert.ok(findings.some((f) => /title/.test(f.message)));
});

test("flags id/directory mismatch", () => {
  const findings = run(goodFm, "wrong-name");
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /must match directory name/);
});

test("validates records against their schemas", () => {
  const c = content({
    benchmarks: [{ file: "b.yaml", data: { id: "not valid caps" } }],
    watchlist: [{ file: "w.yaml", data: { id: "x" } }]
  });
  const findings = check(c);
  assert.equal(findings.length, 2);
  assert.ok(findings.every((f) => f.rule === "schema"));
});

test("handle and tools_not_applicable failures get their own fix text", () => {
  const bad = run({ ...goodFm, authors: [{ name: "N", handle: "has space" }] });
  assert.match(bad[0].fix, /39 letters, digits or hyphens/);
  const short = run({ ...goodFm, tools_not_applicable: "too short" });
  assert.match(short[0].fix, /at least 20 characters/);
});

test("every finding carries the check id and a non-empty fix", () => {
  const bad = [
    { ...without(goodFm, "type"), tier: "note" },
    { ...goodFm, type: "paper" },
    { ...goodFm, type: "tutorial", compares_items: true },
    { ...goodFm, authors: [{ name: "Nick" }] },
    { ...without(goodFm, "lifecycle"), status: "published" },
    { ...goodFm, lifecycle: "draft" },
    { ...goodFm, lifecycle: "superseded" },
    { ...goodFm, tools_not_applicable: "too short" },
    { ...goodFm, tools: [{ name: "vitest" }], tools_not_applicable: "A conceptual write-up with no tools." },
    { ...goodFm, result: "x" }
  ];
  const findings = [
    ...bad.flatMap((fm) => run(fm)),
    ...run(goodFm, "wrong-name"),
    ...check(content({
      benchmarks: [{ file: "b.yaml", data: { id: "not valid caps" } }],
      watchlist: [{ file: "w.yaml", data: { id: "x" } }]
    }))
  ];
  assert.ok(findings.length >= bad.length);
  for (const f of findings) {
    assert.equal(f.check, "C-S1");
    assert.equal(typeof f.fix, "string");
    assert.ok(f.fix.trim().length > 0, JSON.stringify(f));
  }
});

// ---- type availability (spec 6.1) ----------------------------------------------------------------

import { loadStandard, unavailableTypeMessage } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);

function runWithStandard(frontmatter) {
  return check(content({ contributions: [{ dirName: "prompt-cache-evals", dir: "d", file: "f", frontmatter, body: "", raw: "" }] }), { standard });
}

test("a type the standard has no file for gives one C-S1 finding with the unavailable-type message", () => {
  const findings = runWithStandard({ ...goodFm, type: "paper", paper_kind: "empirical" });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].check, "C-S1");
  assert.equal(findings[0].message, unavailableTypeMessage(standard, "paper"));
  assert.match(findings[0].message, /^Papers are not available in version \S+ of the A4E standard\. Available types: Note, Tutorial, Technical report\.$/);
  assert.equal(findings[0].fix, "Choose an available type, or wait for a plugin release that adds it.");
});

test("an available type gives no availability finding", () => {
  assert.deepEqual(runWithStandard(goodFm), []);
});
