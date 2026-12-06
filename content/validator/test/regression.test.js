// Regression tests for published work (review 2, section 5.3). Each stage boundary freezes the contributions published
// on main under test/fixtures/published/<id>/, a content root that also holds SOURCE.md (the commit it came from) and
// standard-at-publication/<type>.yaml (the type file of the release its latest scorecard names). Later boundaries add
// their contributions to PUBLISHED. A failure here blocks the boundary merge: a change to the checks or the standard
// must not fail work that is already published, and the recorded decision must still follow from the recorded answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { combine } from "../src/combine.js";
import { loadContent } from "../src/load.js";
import { runValidation } from "../src/runner.js";
import { applicableChecks, loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const FIXTURES = fileURLToPath(new URL("./fixtures/published/", import.meta.url));
// Stage 1: the first Note, merged by 8e8222a (pull request #3).
const PUBLISHED = ["paper-orchestra-limitation-instruction"];

const rootOf = (id) => join(FIXTURES, id);
const ROUND = /^round-(\d+)\.json$/;

function published(id) {
  const content = loadContent(rootOf(id));
  assert.deepEqual(content.errors, [], `${id}: the fixture loads`);
  assert.equal(content.contributions.length, 1, `${id}: the fixture root holds one contribution`);
  const c = content.contributions[0];
  assert.equal(c.dirName, id);
  const reviews = join(rootOf(id), "contributions", id, "reviews");
  const rounds = readdirSync(reviews).filter((f) => ROUND.test(f)).sort((a, b) => Number(ROUND.exec(a)[1]) - Number(ROUND.exec(b)[1]));
  assert.ok(rounds.length > 0, `${id}: the fixture has its scorecards`);
  const latest = JSON.parse(readFileSync(join(reviews, rounds.at(-1)), "utf8"));
  return { frontmatter: c.frontmatter, latest };
}

// The standard the scorecard was made with, as far as combining goes: the current standard's common checks with the
// type file of the release the scorecard names. common.yaml is the current one; it has not changed since 2026.12.12.
function standardAtPublication(id, type, tmp) {
  const typeFile = join(rootOf(id), "standard-at-publication", `${type}.yaml`);
  assert.ok(existsSync(typeFile), `${id}: standard-at-publication/${type}.yaml is beside the fixture`);
  const dir = join(tmp, "standard");
  cpSync(STANDARD_DIR, dir, { recursive: true });
  copyFileSync(typeFile, join(dir, "types", `${type}.yaml`));
  return loadStandard(dir);
}

// The answers of every reviewer with the first must-pass reviewer check failed.
function withOneFailure(reviewers, applicable) {
  const id = applicable.find((c) => c.kind !== "script" && c.must_pass !== false).id;
  const flipped = structuredClone(reviewers);
  for (const r of flipped) {
    const answer = r.checks.find((a) => a.id === id);
    Object.assign(answer, { pass: false, what: "flipped by the test", where: "index.md", fix: "none" });
  }
  return { id, flipped };
}

for (const id of PUBLISHED) {
  test(`the published ${id} still validates, with scope null and with it in scope.records`, () => {
    published(id); // the root holds the contribution, so no finding is not an empty root
    assert.deepEqual(runValidation(rootOf(id), { standardDir: STANDARD_DIR }), []);
    assert.deepEqual(runValidation(rootOf(id), { standardDir: STANDARD_DIR, scope: { changed: new Set(), records: new Set([id]) } }), []);
  });

  test(`the latest scorecard of ${id} records the decision combine gives on its recorded reviewers with the type file of the release it names`, () => {
    const { frontmatter, latest } = published(id);
    const { releases } = JSON.parse(readFileSync(join(STANDARD_DIR, "releases.json"), "utf8"));
    const release = releases.find((r) => r.criteria_version === latest.criteria_version);
    assert.ok(release, `${id}: release ${latest.criteria_version} is in releases.json`);
    assert.equal(release.standard_sha256, latest.standard_sha256, `${id}: the scorecard's standard hash is that release's`);
    assert.equal(release.final, true, `${id}: published under a final release`);

    const tmp = mkdtempSync(join(tmpdir(), "a4e-regression-"));
    try {
      const standard = standardAtPublication(id, frontmatter.type, tmp);
      const applicable = applicableChecks(standard, frontmatter);
      const result = combine(standard.types[frontmatter.type], applicable, latest.reviewers);
      assert.equal(result.decision, latest.decision);
      assert.deepEqual(result.failed, latest.failed);
      assert.deepEqual({ checks: result.checks, dimensions: result.dimensions }, latest.combined);

      // The comparison has teeth: one must-pass answer turned to a fail changes the decision.
      const { id: check, flipped } = withOneFailure(latest.reviewers, applicable);
      const failed = combine(standard.types[frontmatter.type], applicable, flipped);
      assert.equal(failed.decision, "fail", `${id}: failing ${check} fails the round`);
      assert.deepEqual(failed.failed.map((f) => f.id), [check]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
}
