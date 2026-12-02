import test from "node:test";
import assert from "node:assert/strict";
import { deriveArena, buildScoreModel } from "../scripts/derive.mjs";

// Minimal content builder — mirrors the loader's shape.
function contrib(id, authors, { status = "published", title = id, tier = "finding", result = null } = {}) {
  return { dirName: id, dir: `/x/${id}`, file: `/x/${id}/index.md`,
    frontmatter: { id, title, tier, status, result, authors }, body: "", raw: "" };
}
const A = (name, team, division) => ({ name, team, ...(division ? { division } : {}) });

function content({ contributions = [] } = {}) {
  return { contributions, errors: [] };
}
const now = () => new Date("2026-07-14T00:00:00Z");

test("authored gives 10 to each author; generated is an iso date", () => {
  const a = deriveArena(content({ contributions: [contrib("c1", [A("Ann", "t1", "D1")])] }), { now });
  assert.equal(a.generated, "2026-07-14");
  const ann = a.individuals.find((i) => i.name === "Ann");
  assert.equal(ann.score, 10);
  assert.equal(ann.handle, "ann");
  assert.deepEqual(ann.breakdown, { authored: 1, replicationsReceived: 0, replicationsPerformed: 0, adoptions: 0, endorsements: 0, reviewsPerformed: 0 });
});

test("authored: multi-author contribution gives the full 10 to each author, not split", () => {
  const a = deriveArena(content({
    contributions: [contrib("c1", [A("Ann", "t1"), A("Bea", "t1"), A("Cal", "t1")])]
  }), { now });
  assert.equal(a.individuals.find((i) => i.name === "Ann").score, 10);
  assert.equal(a.individuals.find((i) => i.name === "Bea").score, 10);
  assert.equal(a.individuals.find((i) => i.name === "Cal").score, 10);
});

test("draft contributions do not score", () => {
  const a = deriveArena(content({ contributions: [contrib("c1", [A("Ann", "t1")], { status: "draft" })] }), { now });
  assert.deepEqual(a.individuals, []);
});

test("equal scores order by name", () => {
  const a = deriveArena(content({
    contributions: [contrib("ccc", [A("Cid", "t3")]), contrib("aaa", [A("Ann", "t1")]), contrib("bbb", [A("Bob", "t2")])]
  }), { now });
  assert.deepEqual(a.individuals.map((i) => i.name), ["Ann", "Bob", "Cid"]);
});

test("handle collision between two distinct names gets a numeric suffix", () => {
  const a = deriveArena(content({
    contributions: [contrib("c1", [A("Al-ex", "t1")]), contrib("c2", [A("Al Ex", "t2")])]
  }), { now });
  const handles = a.individuals.map((i) => i.handle).sort();
  assert.deepEqual(handles, ["al-ex", "al-ex-2"]);
});

test("teams and divisions roll up; null-division teams are excluded from divisions", () => {
  const a = deriveArena(content({
    contributions: [contrib("c1", [A("Ann", "t1", "D1")]), contrib("c2", [A("Bea", "t2")])] // t2 has no division
  }), { now });
  assert.deepEqual(a.teams.map((t) => t.team).sort(), ["t1", "t2"]);
  assert.deepEqual(a.divisions.map((d) => d.division), ["D1"]); // t2 excluded (no division)
  assert.deepEqual(a.divisions[0].teams, ["t1"]);
});

test("buildScoreModel throws loudly on content errors", () => {
  assert.throws(() => buildScoreModel({ contributions: [], errors: [{ file: "x", rule: "y", message: "z" }] }), /errors/);
});
