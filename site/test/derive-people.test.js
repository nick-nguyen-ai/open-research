import test from "node:test";
import assert from "node:assert/strict";
import { derivePeople, deriveArena } from "../scripts/derive.mjs";

const now = () => new Date("2026-07-14T00:00:00Z");
const content = {
  contributions: [
    { dirName: "c1", dir: "/x/c1", file: "/x/c1/index.md", body: "", raw: "",
      frontmatter: { id: "c1", title: "C1", tier: "note", status: "published", result: null,
        authors: [{ name: "Ann Lee", team: "t1", division: "D1" }] } }
  ],
  errors: []
};

test("derivePeople keys by handle and covers every scored individual", () => {
  const people = derivePeople(content);
  const arena = deriveArena(content, { now });
  assert.equal(Object.keys(people).length, arena.individuals.length);
  for (const ind of arena.individuals) {
    assert.ok(people[ind.handle], `profile missing for ${ind.handle}`);
    assert.equal(people[ind.handle].score, ind.score);
  }
});

test("rank 1 is the top of the individuals board and the profile shape is frozen", () => {
  const people = derivePeople(content);
  const arena = deriveArena(content, { now });
  assert.equal(people[arena.individuals[0].handle].rank, 1);
  assert.deepEqual(Object.keys(people["ann-lee"]).sort(),
    ["breakdown", "contributions", "division", "handle", "name", "rank", "received", "replicationsPerformed", "reviewsPerformed", "score", "team"]);
  assert.deepEqual(people["ann-lee"].contributions, [{ slug: "c1", title: "C1", tier: "note", result: null }]);
});
