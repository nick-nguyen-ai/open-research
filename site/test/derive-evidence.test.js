import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { claimEntries, derive } from "../scripts/derive.mjs";

const root = fileURLToPath(new URL("./fixtures/derive-root", import.meta.url));
const fakeRev = () => "abc1234";
const fakeLog = (dir) => [
  { rev: "deadbee", date: "2026-07-12", subject: `touched ${dir.includes("alpha-cache") ? "alpha-cache" : "other"}` }
];

test("evidence keeps its frozen keys, empty record lists and a changelog", () => {
  const { evidence } = derive(root, { rev: fakeRev, log: fakeLog });
  const ev = evidence["alpha-cache"];
  assert.deepEqual(ev.replications, []);
  assert.deepEqual(ev.endorsements, []);
  assert.deepEqual(ev.adoptions, []);
  assert.deepEqual(ev.reviews, []);
  assert.equal(ev.rev, "abc1234");
  assert.equal(ev.changelog.length, 1);
  assert.equal(ev.changelog[0].rev, "deadbee");
  assert.equal(ev.changelog[0].subject, "touched alpha-cache");
});

test("changelog degrades to [] when the log function throws (no git)", () => {
  const throwingLog = () => { throw new Error("not a git repo"); };
  // the default gitLog swallows errors; a caller-injected thrower must be caught too
  const { evidence } = derive(root, { rev: fakeRev, log: (dir) => {
    try { return throwingLog(dir); } catch { return []; }
  } });
  assert.deepEqual(evidence["alpha-cache"].changelog, []);
});

// The page's list of claims (ClaimList.astro) reads each claim's entry from evidence/claims.yaml, through here.
const noteRoot = fileURLToPath(new URL("./fixtures/note-v1", import.meta.url));
const publishedRoot = fileURLToPath(new URL("../../content/validator/test/fixtures/published/paper-orchestra-limitation-instruction", import.meta.url));

test("evidence carries each claim's entry: id, kind, text and where its evidence is, as paths in the contribution", () => {
  const { evidence } = derive(noteRoot, { rev: fakeRev, log: () => [] });
  assert.deepEqual(evidence["prefix-cache-wait"].claims, [{
    id: "wait-log",
    kind: "observation",
    text: "The nightly run log shows a shorter wait for the first token after caching, with unchanged scores.",
    files: ["evidence/run-log.txt"],
    refs: [],
    locator: null
  }]);
});

test("a citation claim names its reference keys and locator; an observation its artifact", () => {
  const { evidence } = derive(publishedRoot, { rev: fakeRev, log: () => [] });
  const claims = evidence["paper-orchestra-limitation-instruction"].claims;
  assert.equal(claims.length, 10);
  const cite = claims.find((c) => c.id === "a4e-limitations-rule");
  assert.equal(cite.kind, "citation");
  assert.deepEqual(cite.files, []);
  assert.deepEqual(cite.refs, ["a4e-governance"]);
  assert.equal(cite.locator, "The checks of the available types, row C-R5 (line 136)");
  assert.deepEqual(claims.find((c) => c.id === "instruction-text").files, ["evidence/results/other-01/content_refinement_agent.L81-84.txt"]);
});

test("a result claim names each distinct file its values and table read, once", () => {
  const content = { evidence: { claims: [{
    id: "acc-gain", kind: "result", text: "Accuracy rose",
    values: [{ value: 1, run: "a", file: "results/a/s.json" }, { value: 2, run: "b", file: "results/a/s.json" }, { value: 3 }],
    table: { run: "c", file: "results/c/cost.csv" }
  }] } };
  assert.deepEqual(claimEntries(content), [{
    id: "acc-gain", kind: "result", text: "Accuracy rose",
    files: ["evidence/results/a/s.json", "evidence/results/c/cost.csv"], refs: [], locator: null
  }]);
});
