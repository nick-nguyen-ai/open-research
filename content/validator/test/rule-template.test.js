import { test } from "node:test";
import assert from "node:assert/strict";
import { check, REQUIRED_HEADINGS } from "../src/rules/template.js";

const reportBody = `
## Abstract
Enabling prompt caching on shared eval prefixes cut cost 60% with identical scores.
## Background
Nightly evals re-send the same system prompt.
## Method
Mark the shared prefix cacheable.
## Results
Cost dropped from $18.40 to $7.30 per run.
## Discussion
The saving holds while the shared prefix stays above one thousand tokens.
## How to replicate
Run the bundle against any suite with a shared prefix.
`;

function contribution(type, bodyText) {
  return {
    root: "/fake",
    contributions: [{ dirName: "x", dir: "d", file: "f", frontmatter: { type }, body: bodyText, raw: "" }],
    benchmarks: [], errors: []
  };
}

test("technical report with all required sections passes", () => {
  assert.deepEqual(check(contribution("technical-report", reportBody)), []);
});

test("technical report missing a section is flagged per missing heading", () => {
  const noResults = reportBody.replace("## Results", "## Proof");
  const findings = check(contribution("technical-report", noResults));
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /"## Results"/);
  assert.match(findings[0].message, /type "technical-report"/);
});

test("note requires no headings but rejects near-empty body", () => {
  assert.deepEqual(check(contribution("note", "A useful note about prompt caching that is comfortably over the minimum length for a publishable body.")), []);
  const findings = check(contribution("note", "too short"));
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /under 100 characters/);
});

test("paper requires the full paper skeleton", () => {
  const paper = REQUIRED_HEADINGS.paper.map((h) => `## ${h}\nSubstantial section text here.`).join("\n");
  assert.deepEqual(check(contribution("paper", paper)), []);
  const noRelated = paper.replace("## Related work", "## Prior art");
  const findings = check(contribution("paper", noRelated));
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /"## Related work"/);
});

test("every type has a headings entry", () => {
  assert.deepEqual(
    Object.keys(REQUIRED_HEADINGS).sort(),
    ["note", "paper", "technical-report", "tutorial"]
  );
});
