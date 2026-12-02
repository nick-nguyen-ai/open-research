import test from "node:test";
import assert from "node:assert/strict";
import { buildDigest } from "../scripts/build-digest.mjs";

function content() {
  return {
    contributions: [
      { dirName: "new-one", frontmatter: { id: "new-one", title: "New one", type: "note", lifecycle: "published", updated: "2026-07-14", authors: [{ name: "Ann", team: "t1", division: "D1" }] } },
      { dirName: "old-one", frontmatter: { id: "old-one", title: "Old one", type: "note", lifecycle: "published", updated: "2026-06-01", authors: [{ name: "Old", team: "t9" }] } }
    ],
    errors: []
  };
}

test("buildDigest anchors to the latest content date and includes only the 7-day window", () => {
  const d = buildDigest(content());
  assert.equal(d.anchor, "2026-07-14");
  assert.equal(d.window.start, "2026-07-08");
  assert.equal(d.window.end, "2026-07-14");
  assert.deepEqual(d.contributions.map((c) => c.slug), ["new-one"]); // old-one is out of window
  assert.deepEqual(d.replications, []);
  assert.deepEqual(d.adoptions, []);
  assert.deepEqual(d.movers.map((m) => [m.name, m.points]), [["Ann", 10]]); // only authoring scores in-window
});

test("buildDigest on empty content returns empty sections and does not throw", () => {
  const d = buildDigest({ contributions: [], errors: [] }, { now: () => new Date("2026-07-14T00:00:00Z") });
  assert.equal(d.anchor, "2026-07-14");
  assert.deepEqual([d.contributions, d.replications, d.adoptions, d.movers], [[], [], [], []]);
});
