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
