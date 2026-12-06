import test from "node:test";
import assert from "node:assert/strict";
import { deriveBenchmarks } from "../scripts/derive.mjs";

function content() {
  return {
    contributions: [
      { dirName: "reranker", frontmatter: { id: "reranker", title: "Reranker", lifecycle: "published", benchmarks: ["rerank-eval-set"] } },
      { dirName: "old", frontmatter: { id: "old", title: "Old", lifecycle: "superseded", superseded_by: "reranker", benchmarks: ["rerank-eval-set"] } }
    ],
    benchmarks: [
      { file: "rerank-eval-set.yaml", data: {
        id: "rerank-eval-set", owner: { name: "Sofia", team: "markets-analytics" },
        description: "Reranking eval set with graded relevance labels.",
        data_pointer: "ghe://x", metrics: [{ name: "ndcg@10", definition: "ndcg at ten", higher_is_better: true }] } }
    ],
    errors: []
  };
}

test("deriveBenchmarks joins published contributions by benchmark id; replications stay empty until Stage 5", () => {
  const [b] = deriveBenchmarks(content());
  assert.equal(b.id, "rerank-eval-set");
  assert.deepEqual(b.owner, { name: "Sofia", team: "markets-analytics" });
  assert.equal(b.metrics[0].higher_is_better, true);
  assert.deepEqual(b.contributions, [{ slug: "reranker", title: "Reranker" }]); // draft excluded
  assert.deepEqual(b.replications, []);
});
