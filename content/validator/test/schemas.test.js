import { test } from "node:test";
import assert from "node:assert/strict";
import { getValidator, formatErrors } from "../src/schemas.js";

const valid = {
  id: "prompt-cache-evals",
  title: "Prompt caching cut our eval suite cost by 60%",
  type: "note",
  authors: [{ name: "Nick", handle: "nick-l", team: "Model Validation" }],
  category: "evals",
  tags: ["caching", "cost"],
  lifecycle: "published",
  created: "2026-07-13",
  updated: "2026-07-13"
};

test("accepts valid contribution frontmatter", () => {
  assert.equal(getValidator("contribution")(valid), true);
});

test("rejects unknown type", () => {
  assert.equal(getValidator("contribution")({ ...valid, type: "finding" }), false);
});

test("rejects missing required field", () => {
  const { title, ...rest } = valid;
  const v = getValidator("contribution");
  assert.equal(v(rest), false);
  assert.match(formatErrors(v.errors), /title/);
});

test("rejects author without handle", () => {
  assert.equal(
    getValidator("contribution")({ ...valid, authors: [{ name: "Nick", team: "Model Validation" }] }),
    false
  );
});

test("throws for unknown schema name", () => {
  assert.throws(() => getValidator("nope"), /No schema/);
});

test("contribution with result and result_detail no longer validates", () => {
  const validate = getValidator("contribution");
  assert.equal(validate({ ...valid, result: "-60% cost per run", result_detail: "$18.40 to $7.30" }), false);
});
