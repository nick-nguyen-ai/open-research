import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { claimEntries, derive, referenceEntries } from "../scripts/derive.mjs";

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

test("evidence carries each reference's entry from references.yaml, for a page whose References section lacks it", () => {
  const { evidence } = derive(publishedRoot, { rev: fakeRev, log: () => [] });
  assert.deepEqual(evidence["paper-orchestra-limitation-instruction"].references, [
    { key: "paperorchestra-prompt", authors: ["Google LLC"], title: "methods/prompts/content_refinement_agent.py, google-research/paper-orchestra",
      year: 2026, url: "https://github.com/google-research/paper-orchestra/blob/d9bae997e793a015ed38bb1605be9eb58c00284f/methods/prompts/content_refinement_agent.py" },
    { key: "a4e-governance", authors: [], title: "A4E governance framework", year: 2026,
      url: "https://github.com/nick-nguyen-ai/open-research/blob/08f58d6a06566e9f9d78e617c1cdfc9e68b30472/docs/governance.md" }
  ]);
});

test("a reference's address comes from its identifier: a DOI and an arXiv id become links", () => {
  const refs = referenceEntries({ evidence: { references: [
    { key: "d", title: "T", identifier: { kind: "doi", value: "10.1000/x y" } },
    { key: "a", title: "T", identifier: { kind: "arxiv", value: "1706.03762" } }
  ] } });
  assert.deepEqual(refs.map((r) => r.url), ["https://doi.org/10.1000/x%20y", "https://arxiv.org/abs/1706.03762"]);
});

// The site builds content that has not passed validation (a hostile fixture loads cleanly), so only an https
// address becomes a link, and only strings are authors.
test("a reference's address is a link only when it is https; other values give no address", () => {
  const refs = referenceEntries({ evidence: { references: [
    { key: "j", identifier: { kind: "url", value: "javascript:alert(1)" } },
    { key: "h", identifier: { kind: "url", value: "http://example.org/x" } },
    { key: "d", identifier: { kind: "url", value: "data:text/html,x" } },
    { key: "s", authors: ["A", { name: "B" }, 3], identifier: { kind: "url", value: "https://example.org/x" } }
  ] } });
  assert.deepEqual(refs.map((r) => r.url), [null, null, null, "https://example.org/x"]);
  assert.deepEqual(refs[3].authors, ["A"]);
});
