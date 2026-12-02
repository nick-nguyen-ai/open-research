import { test } from "node:test";
import assert from "node:assert/strict";
import { getValidator } from "../src/schemas.js";

test("accepts valid benchmark and rejects one without metrics", () => {
  const v = getValidator("benchmark");
  const bench = {
    id: "internal-eval-suite",
    owner: { name: "Nick", team: "Model Validation" },
    description: "Shared regression eval suite for validation prompts.",
    data_pointer: "ghe://model-validation/eval-suite",
    metrics: [{ name: "accuracy", definition: "exact-match over gold labels", higher_is_better: true }]
  };
  assert.equal(v(bench), true);
  assert.equal(v({ ...bench, metrics: [] }), false);
});

const result = {
  id: "acc-gain",
  kind: "result",
  text: "Accuracy rose",
  values: [{ value: 78.9, unit: "%", run: "treat-01", file: "results/treat-01/scores.json", pointer: "/accuracy", scale: 100 }],
  rounding: 1
};
const citation = { id: "prior-rag", kind: "citation", text: "Retrieval helps", refs: ["lewis2020"], locator: "Table 2", values: [{ value: 5, unit: "%" }] };
const observation = {
  id: "wide-drop",
  kind: "observation",
  text: "Wide tables are dropped",
  artifact: "wide.md",
  values: [{ value: 12, unit: "columns", locator: "L4" }]
};
const reference = {
  key: "lewis2020",
  title: "Retrieval-augmented generation",
  authors: ["Patrick Lewis"],
  year: 2020,
  identifier: { kind: "doi", value: "10.5555/xyz" },
  checked: { status: "resolved", method: "crossref", date: "2026-12-02", metadata: "equivalent", detail: "ok" }
};

function claimsOk(entry) {
  return getValidator("claims")([entry]);
}

test("valid claims of all three kinds pass", () => {
  assert.equal(claimsOk(result), true);
  assert.equal(claimsOk(citation), true);
  assert.equal(claimsOk(observation), true);
  assert.equal(claimsOk({ id: "cost", kind: "result", text: "t", table: { run: "c-01", file: "r/c.csv", key: "config", columns: ["cost"] } }), true);
});

test("a result claim with values: [] fails", () => {
  assert.equal(claimsOk({ ...result, values: [] }), false);
});

test("a result claim with neither values nor table fails", () => {
  const { values, ...rest } = result;
  assert.equal(claimsOk(rest), false);
});

test("a value written as a string fails", () => {
  assert.equal(claimsOk({ ...result, values: [{ ...result.values[0], value: "78" }] }), false);
});

test("a claim with both values and table fails", () => {
  assert.equal(claimsOk({ ...result, table: { file: "r/c.csv" } }), false);
});

test("a result value needs file and pointer", () => {
  assert.equal(claimsOk({ ...result, values: [{ value: 1, pointer: "/a" }] }), false);
  assert.equal(claimsOk({ ...result, values: [{ value: 1, file: "a.json" }] }), false);
});

test("an excerpt of 301 characters fails and 300 passes", () => {
  assert.equal(claimsOk({ ...citation, excerpt: "x".repeat(301) }), false);
  assert.equal(claimsOk({ ...citation, excerpt: "x".repeat(300) }), true);
});

test("an observation value locator of 'line 4' fails", () => {
  assert.equal(claimsOk({ ...observation, values: [{ value: 12, locator: "line 4" }] }), false);
});

test("an observation needs an artifact and takes no run", () => {
  const { artifact, ...rest } = observation;
  assert.equal(claimsOk(rest), false);
  assert.equal(claimsOk({ ...observation, values: [{ value: 12, run: "r-01" }] }), false);
});

test("a citation needs refs, and its values carry only value and unit", () => {
  assert.equal(claimsOk({ ...citation, refs: [] }), false);
  const { refs, ...rest } = citation;
  assert.equal(claimsOk(rest), false);
  assert.equal(claimsOk({ ...citation, values: [{ value: 5, file: "a.json" }] }), false);
});

test("an unknown kind, a negative rounding and an unknown field fail", () => {
  assert.equal(claimsOk({ ...result, kind: "guess" }), false);
  assert.equal(claimsOk({ ...result, rounding: -1 }), false);
  assert.equal(claimsOk({ ...result, rounding: 1.5 }), false);
  assert.equal(claimsOk({ ...result, color: "red" }), false);
});

test("the registry must be a list", () => {
  assert.equal(getValidator("claims")(result), false);
  assert.equal(getValidator("claims")([]), true);
});

test("valid references pass", () => {
  const v = getValidator("references");
  assert.equal(v([reference]), true);
  assert.equal(v([{ ...reference, authors: undefined, year: undefined, checked: { status: "unchecked" } }]), true);
});

test("a reference with checked.status 'ok' fails", () => {
  assert.equal(getValidator("references")([{ ...reference, checked: { status: "ok" } }]), false);
});

test("a reference with checked.metadata 'match' fails", () => {
  assert.equal(getValidator("references")([{ ...reference, checked: { status: "resolved", metadata: "match" } }]), false);
});

test("a reference needs a known identifier kind, a title and a checked block", () => {
  const v = getValidator("references");
  assert.equal(v([{ ...reference, identifier: { kind: "isbn", value: "1" } }]), false);
  assert.equal(v([{ ...reference, title: "" }]), false);
  const { checked, ...rest } = reference;
  assert.equal(v([rest]), false);
  assert.equal(v([{ ...reference, year: "2020" }]), false);
});

test("a pointer may be a JSON pointer, the empty pointer or a CSV cell", () => {
  const withPointer = (pointer) => ({ ...result, values: [{ ...result.values[0], pointer }] });
  assert.equal(claimsOk(withPointer("/a/b~1c")), true);
  assert.equal(claimsOk(withPointer("")), true);
  assert.equal(claimsOk(withPointer("row:3,col:cost_usd")), true);
  assert.equal(claimsOk(withPointer("accuracy")), false);
  assert.equal(claimsOk(withPointer("row:x,col:a")), false);
});
