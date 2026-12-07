// Regression tests for published work (review 2, section 5.3). Each stage boundary freezes the contributions published
// on main under test/fixtures/published/<id>/, a content root that also holds SOURCE.md (the commit it came from) and
// standard-at-publication/<type>.yaml (the type file of the release its latest scorecard names). Later boundaries add
// their contributions to PUBLISHED. A failure here blocks the boundary merge: a change to the checks or the standard
// must not fail work that is already published, and the recorded decision must still follow from the recorded answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { combine } from "../src/combine.js";
import { loadContent } from "../src/load.js";
import { stringify } from "yaml";
import { RULES, runValidation } from "../src/runner.js";
import { applicableChecks, loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";
import { FAKE_KEY } from "../../../toolkit/plugins/a4e/test/fake-secrets.mjs";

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
    const notices = [];
    assert.deepEqual(runValidation(rootOf(id), { standardDir: STANDARD_DIR, notices, scope: { changed: new Set(), records: new Set([id]) } }), []);
    assert.deepEqual(notices, [`${id}: effective decision pass after rulings`]);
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

// ---- Task 51: invariant and publication checks (N31) on the frozen Note ----

const FROZEN = PUBLISHED[0];
const OTHER = "scorecard-note";
const OTHER_FIXTURE = fileURLToPath(new URL(`./fixtures/scorecard-root/contributions/${OTHER}/`, import.meta.url));
const TODAY = "2026-12-10";

// A scratch content root holding a copy of the frozen Note and, with `other`, a second contribution beside it.
function frozenCopy({ other = false } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-regression-scope-"));
  cpSync(join(rootOf(FROZEN), "contributions"), join(tmp, "contributions"), { recursive: true });
  if (other) cpSync(OTHER_FIXTURE, join(tmp, "contributions", OTHER), { recursive: true });
  return tmp;
}
const frozenDir = (root) => join(root, "contributions", FROZEN);
const insideFrozen = (root, findings) => findings.filter((f) => f.file === frozenDir(root) || f.file.startsWith(frozenDir(root) + sep));

test("with scope null, a copy of the frozen Note seeded with an unresolved claim marker still gets C-S3 (ruling S3-1)", () => {
  const root = frozenCopy();
  try {
    assert.deepEqual(runValidation(root, { standardDir: STANDARD_DIR }), [], "the copy validates as the fixture does");
    const index = join(frozenDir(root), "index.md");
    writeFileSync(index, readFileSync(index, "utf8").replace("[claim:licence]", "[claim:no-such-claim]"));
    const findings = runValidation(root, { standardDir: STANDARD_DIR });
    assert.ok(findings.some((f) => f.check === "C-S3" && /no-such-claim/.test(f.message)), JSON.stringify(findings));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a new mandatory publication check does not fail an unchanged published contribution", () => {
  const root = frozenCopy({ other: true });
  // A test-only publication rule that every contribution fails.
  const strict = { KIND: "publication", CHECKS: [], check: (content) => content.contributions.map((c) => ({ file: c.file, rule: "new-check", message: `${c.dirName} fails the new check`, fix: "meet the new check" })) };
  RULES.push(strict);
  try {
    // A pull request changing the other contribution: the frozen Note is untouched, so the new check does not reach it.
    const scoped = runValidation(root, { standardDir: STANDARD_DIR, scope: { changed: new Set([OTHER]), records: new Set() } });
    assert.deepEqual(insideFrozen(root, scoped), []);
    assert.deepEqual(scoped.filter((f) => f.rule === "new-check").map((f) => f.message), [`${OTHER} fails the new check`]);
    // With scope null (a push to main) the new check runs on every contribution, the frozen Note included (ruling S3-1).
    const whole = runValidation(root, { standardDir: STANDARD_DIR });
    assert.deepEqual(whole.filter((f) => f.rule === "new-check").map((f) => f.message).sort(), [`${FROZEN} fails the new check`, `${OTHER} fails the new check`]);
  } finally {
    RULES.pop();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a secret added to an unchanged contribution still fails C-S7", () => {
  const root = frozenCopy({ other: true });
  try {
    writeFileSync(join(frozenDir(root), "evidence", "notes.txt"), `The key is ${FAKE_KEY} here.\n`);
    const findings = runValidation(root, { standardDir: STANDARD_DIR, scope: { changed: new Set([OTHER]), records: new Set() } });
    const inside = insideFrozen(root, findings);
    assert.ok(inside.length > 0);
    assert.ok(inside.every((f) => f.check === "C-S7" || f.check === "C-S8"), JSON.stringify(inside));
    assert.ok(inside.some((f) => f.check === "C-S7" && f.file.endsWith("notes.txt")));
    assert.ok(findings.every((f) => !f.message.includes(FAKE_KEY) && !f.fix.includes(FAKE_KEY)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("original scorecard decisions of the frozen Note stay unchanged after rulings exist", () => {
  const root = frozenCopy();
  try {
    const file = join(frozenDir(root), "reviews", "round-01.json");
    const bytes = readFileSync(file);
    assert.ok(bytes.equals(readFileSync(join(rootOf(FROZEN), "contributions", FROZEN, "reviews", "round-01.json"))));
    const card = JSON.parse(bytes.toString("utf8"));
    mkdirSync(join(root, "governance"));
    writeFileSync(join(root, "governance", "editors.yaml"), stringify([{ handle: "ed-person", name: "Ed Person", kind: "person", since: "2026-12-01" }]));
    mkdirSync(join(root, "records", "rulings"), { recursive: true });
    writeFileSync(join(root, "records", "rulings", `${FROZEN}--001.yaml`), stringify({
      contribution: FROZEN, scorecard: "reviews/round-01.json", fingerprint: card.fingerprint, role: "author", round: 1,
      item: "N2", trigger: "appeal", decision: "fail", reason: "The editor finds the evidence does not show what the check asks for.",
      editor: { handle: "ed-person", name: "Ed Person", kind: "person" }, date: TODAY
    }));
    const notices = [];
    assert.deepEqual(runValidation(root, { standardDir: STANDARD_DIR, today: TODAY, notices, scope: { changed: new Set(), records: new Set([FROZEN]) } }), []);
    assert.deepEqual(notices, [`${FROZEN}: effective decision fail after rulings`]);
    assert.deepEqual(runValidation(root, { standardDir: STANDARD_DIR, today: TODAY }), [], "a push to main does not verify scorecards");
    assert.ok(readFileSync(file).equals(bytes), "the scorecard file is byte for byte as published");
    assert.equal(card.decision, "pass", "the original decision is the one recorded at publication");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
