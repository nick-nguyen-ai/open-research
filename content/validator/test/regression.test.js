// Regression tests for published work (review 2, section 5.3). Each stage boundary freezes the contributions published
// on main under published-fixtures/<id>/ (beside test/, never inside a folder named test: node --test would run a
// frozen contribution's own .mjs files as tests). Each is a content root that also holds SOURCE.md (the commit it came
// from) and standard-at-publication/ (common.yaml and <type>.yaml of the release its latest scorecard names). Later
// boundaries add their contributions to PUBLISHED. A failure here blocks the boundary merge: a change to the checks or
// the standard must not fail work that is already published, and the recorded decision must still follow from the
// recorded answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { combine } from "../src/combine.js";
import { fingerprint, manifest } from "../src/fingerprint.js";
import { loadContent } from "../src/load.js";
import { stringify } from "yaml";
import { RULES, runValidation } from "../src/runner.js";
import { applicableChecks, loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";
import { FAKE_KEY } from "../../../toolkit/plugins/a4e/test/fake-secrets.mjs";

const VALIDATOR = fileURLToPath(new URL("..", import.meta.url));
const FIXTURES = join(VALIDATOR, "published-fixtures");
// Stage 1: the first Note, merged by 8e8222a (pull request #3). Stage 2: the first Tutorial, merged by 5e5268f (#7).
const PUBLISHED = ["paper-orchestra-limitation-instruction", "publish-your-first-note"];

const rootOf = (id) => join(FIXTURES, id);
const ROUND = /^round-(\d+)\.json$/;

function published(id) {
  const content = loadContent(rootOf(id));
  assert.deepEqual(content.errors, [], `${id}: the fixture loads`);
  assert.equal(content.contributions.length, 1, `${id}: the fixture root holds one contribution`);
  const c = content.contributions[0];
  assert.equal(c.dirName, id);
  const dir = join(rootOf(id), "contributions", id);
  const files = readdirSync(join(dir, "reviews")).filter((f) => ROUND.test(f)).sort((a, b) => Number(ROUND.exec(a)[1]) - Number(ROUND.exec(b)[1]));
  assert.ok(files.length > 0, `${id}: the fixture has its scorecards`);
  const rounds = files.map((file) => ({ file: `reviews/${file}`, card: JSON.parse(readFileSync(join(dir, "reviews", file), "utf8")) }));
  return { frontmatter: c.frontmatter, dir, rounds, latest: rounds.at(-1).card, latestFile: rounds.at(-1).file };
}

// The standard the scorecards were made with, as far as combining goes: the current standard with common.yaml and the
// type file of the release the scorecards name, both saved beside the fixture (Task 44 review M4), so a later release
// that changes a common check changes nothing here.
function standardAtPublication(id, type, tmp) {
  const saved = join(rootOf(id), "standard-at-publication");
  for (const file of ["common.yaml", `${type}.yaml`]) assert.ok(existsSync(join(saved, file)), `${id}: standard-at-publication/${file} is beside the fixture`);
  const dir = join(tmp, "standard");
  cpSync(STANDARD_DIR, dir, { recursive: true });
  copyFileSync(join(saved, "common.yaml"), join(dir, "common.yaml"));
  copyFileSync(join(saved, `${type}.yaml`), join(dir, "types", `${type}.yaml`));
  return loadStandard(dir);
}

function withStandardAtPublication(id, fn) {
  const { frontmatter } = published(id);
  const tmp = mkdtempSync(join(tmpdir(), "a4e-regression-"));
  try {
    const standard = standardAtPublication(id, frontmatter.type, tmp);
    return fn(standard, applicableChecks(standard, frontmatter));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// The first must-pass reviewer check of the standard at publication that every reviewer of the latest scorecard
// passed: a fail ruling on it, or a fail answer to it, fails the round.
function passedMustPass(id) {
  const { latest } = published(id);
  return withStandardAtPublication(id, (standard, applicable) => applicable.find((c) => c.kind !== "script" && c.must_pass !== false
    && latest.reviewers.every((r) => r.checks.find((a) => a.id === c.id)?.pass === true)).id);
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

// ---- node --test never runs a frozen contribution's code (Task 44 review M5, ruling S3-21) ----

// Node's default test patterns (Node 20 to 24): a file named as a test, or any .js, .cjs or .mjs file below a folder
// named test.
const TEST_FILE = /(?:^|[.\-_])test\.[cm]?js$|^test-.+\.[cm]?js$/;
const SCRIPT = /\.[cm]?js$/;
function filesBelow(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) filesBelow(abs, out);
    else out.push(abs);
  }
  return out;
}

test("node --test runs no file of a frozen contribution: no folder named test holds one, and none is named as a test", () => {
  const files = filesBelow(FIXTURES).map((abs) => relative(VALIDATOR, abs).split(sep));
  assert.ok(files.some((parts) => parts.at(-1) === "stringify-undefined.mjs"), "the frozen Tutorial's sample code is there");
  const found = files.filter((parts) => TEST_FILE.test(parts.at(-1)) || (SCRIPT.test(parts.at(-1)) && parts.slice(0, -1).includes("test")));
  assert.deepEqual(found.map((parts) => parts.join("/")), []);
});

for (const id of PUBLISHED) {
  test(`the published ${id} still validates, with scope null and with it in scope.records, whose record path gives its effective decision`, () => {
    published(id); // the root holds the contribution, so no finding is not an empty root
    assert.deepEqual(runValidation(rootOf(id), { standardDir: STANDARD_DIR }), []);
    // A record naming the contribution reaches the scorecard rule's record path, which gives the effective decision as a
    // notice; with nothing in scope there is no notice (Task 44 review M2).
    const notices = [];
    assert.deepEqual(runValidation(rootOf(id), { standardDir: STANDARD_DIR, notices, scope: { changed: new Set(), records: new Set([id]) } }), []);
    assert.deepEqual(notices, [`${id}: effective decision pass after rulings`]);
    const none = [];
    assert.deepEqual(runValidation(rootOf(id), { standardDir: STANDARD_DIR, notices: none, scope: { changed: new Set(), records: new Set() } }), []);
    assert.deepEqual(none, []);
  });

  test(`the latest scorecard of ${id} names the fingerprint and manifest of the frozen folder (Task 44 review M3)`, () => {
    const { dir, latest } = published(id);
    assert.equal(fingerprint(dir), latest.fingerprint);
    assert.deepEqual(manifest(dir), latest.manifest);
  });

  test(`every scorecard of ${id} records the decision one-reviewer combining gives on its recorded reviewers with the standard of the release it names`, () => {
    const { rounds, latest } = published(id);
    const { releases } = JSON.parse(readFileSync(join(STANDARD_DIR, "releases.json"), "utf8"));
    const release = releases.find((r) => r.criteria_version === latest.criteria_version);
    assert.ok(release, `${id}: release ${latest.criteria_version} is in releases.json`);
    assert.equal(release.standard_sha256, latest.standard_sha256, `${id}: the scorecard's standard hash is that release's`);
    assert.equal(release.final, true, `${id}: published under a final release`);

    withStandardAtPublication(id, (standard, applicable) => {
      const type = standard.types[latest.type];
      assert.equal(type.reviewers, 1, `${id}: a one-reviewer type`);
      for (const { file, card } of rounds) {
        // Every round was made with the release whose files are saved beside the fixture.
        assert.equal(card.standard_sha256, latest.standard_sha256, `${id} ${file}`);
        const result = combine(type, applicable, card.reviewers);
        assert.equal(result.decision, card.decision, `${id} ${file}`);
        assert.deepEqual(result.failed, card.failed, `${id} ${file}`);
        assert.deepEqual({ checks: result.checks, dimensions: result.dimensions }, card.combined, `${id} ${file}`);
      }

      // The comparison has teeth: one must-pass answer turned to a fail changes the decision.
      const { id: check, flipped } = withOneFailure(latest.reviewers, applicable);
      const failed = combine(type, applicable, flipped);
      assert.equal(failed.decision, "fail", `${id}: failing ${check} fails the round`);
      assert.deepEqual(failed.failed.map((f) => f.id), [check]);
    });
  });
}

// ---- Task 51: invariant and publication checks (N31) on the frozen contributions ----

const OTHER = "scorecard-note";
const OTHER_FIXTURE = fileURLToPath(new URL(`./fixtures/scorecard-root/contributions/${OTHER}/`, import.meta.url));
const TODAY = "2026-12-10";

// A scratch content root holding a copy of the frozen contributions `ids` and, with `other`, a second contribution
// beside them that is not published.
function frozenCopy({ ids = PUBLISHED, other = false } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "a4e-regression-scope-"));
  for (const id of ids) cpSync(join(rootOf(id), "contributions", id), join(tmp, "contributions", id), { recursive: true });
  if (other) cpSync(OTHER_FIXTURE, join(tmp, "contributions", OTHER), { recursive: true });
  return tmp;
}
const frozenDir = (root, id) => join(root, "contributions", id);
const inside = (root, id, findings) => findings.filter((f) => f.file === frozenDir(root, id) || f.file.startsWith(frozenDir(root, id) + sep));

// A fail ruling by an editor, bound to the latest scorecard of `id` on a must-pass reviewer check its reviewers passed.
function addFailRuling(root, id) {
  const { latest, latestFile } = published(id);
  if (!existsSync(join(root, "governance"))) {
    mkdirSync(join(root, "governance"));
    writeFileSync(join(root, "governance", "editors.yaml"), stringify([{ handle: "ed-person", name: "Ed Person", kind: "person", since: "2026-12-01" }]));
  }
  mkdirSync(join(root, "records", "rulings"), { recursive: true });
  writeFileSync(join(root, "records", "rulings", `${id}--001.yaml`), stringify({
    contribution: id, scorecard: latestFile, fingerprint: latest.fingerprint, role: "author", round: latest.round,
    item: passedMustPass(id), trigger: "appeal", decision: "fail", reason: "The editor finds the evidence does not show what the check asks for.",
    editor: { handle: "ed-person", name: "Ed Person", kind: "person" }, date: TODAY
  }));
}

// Every scorecard file of `id` in `root`, byte for byte as frozen.
function scorecardsUnchanged(root, id) {
  for (const { file } of published(id).rounds) {
    assert.ok(readFileSync(join(frozenDir(root, id), file)).equals(readFileSync(join(rootOf(id), "contributions", id, file))), `${id} ${file} is byte for byte as published`);
  }
}

for (const id of PUBLISHED) {
  const others = PUBLISHED.filter((p) => p !== id);

  test(`with scope null, a copy of ${id} seeded with an unresolved claim marker still gets C-S3 (ruling S3-1)`, () => {
    const root = frozenCopy({ ids: [id] });
    try {
      assert.deepEqual(runValidation(root, { standardDir: STANDARD_DIR }), [], "the copy validates as the fixture does");
      const index = join(frozenDir(root, id), "index.md");
      const text = readFileSync(index, "utf8");
      assert.match(text, /\[claim:[a-z0-9-]+\]/);
      writeFileSync(index, text.replace(/\[claim:[a-z0-9-]+\]/, "[claim:no-such-claim]"));
      const findings = runValidation(root, { standardDir: STANDARD_DIR });
      assert.ok(findings.some((f) => f.check === "C-S3" && /no-such-claim/.test(f.message)), JSON.stringify(findings));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test(`${id} stays published under the current standard: a pull request changing another contribution reports nothing on it, even with a new mandatory publication check`, () => {
    const root = frozenCopy({ other: true });
    const changed = { changed: new Set([OTHER]), records: new Set() };
    try {
      assert.deepEqual(inside(root, id, runValidation(root, { standardDir: STANDARD_DIR, today: TODAY, scope: changed })), []);
      // A test-only publication rule that every contribution fails.
      const strict = { KIND: "publication", CHECKS: [], check: (content) => content.contributions.map((c) => ({ file: c.file, rule: "new-check", message: `${c.dirName} fails the new check`, fix: "meet the new check" })) };
      RULES.push(strict);
      try {
        // The frozen contribution is untouched, so the new check does not reach it.
        const scoped = runValidation(root, { standardDir: STANDARD_DIR, today: TODAY, scope: changed });
        assert.deepEqual(inside(root, id, scoped), []);
        assert.deepEqual(scoped.filter((f) => f.rule === "new-check").map((f) => f.message), [`${OTHER} fails the new check`]);
        // With scope null (a push to main) the new check runs on every contribution, the frozen ones included (ruling S3-1).
        const whole = runValidation(root, { standardDir: STANDARD_DIR });
        assert.deepEqual(whole.filter((f) => f.rule === "new-check").map((f) => f.message).sort(), [...PUBLISHED, OTHER].map((p) => `${p} fails the new check`).sort());
      } finally {
        RULES.pop();
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test(`a secret added to an unchanged ${id} still fails C-S7`, () => {
    const root = frozenCopy({ ids: [id], other: true });
    try {
      writeFileSync(join(frozenDir(root, id), "evidence", "notes.txt"), `The key is ${FAKE_KEY} here.\n`);
      const findings = runValidation(root, { standardDir: STANDARD_DIR, today: TODAY, scope: { changed: new Set([OTHER]), records: new Set() } });
      const found = inside(root, id, findings);
      assert.ok(found.length > 0);
      assert.ok(found.every((f) => f.check === "C-S7" || f.check === "C-S8"), JSON.stringify(found));
      assert.ok(found.some((f) => f.check === "C-S7" && f.file.endsWith("notes.txt")));
      assert.ok(findings.every((f) => !f.message.includes(FAKE_KEY) && !f.fix.includes(FAKE_KEY)));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test(`the original scorecard decisions of ${id} stay unchanged after a ruling on it exists`, () => {
    const root = frozenCopy({ ids: [id] });
    try {
      addFailRuling(root, id);
      const notices = [];
      assert.deepEqual(runValidation(root, { standardDir: STANDARD_DIR, today: TODAY, notices, scope: { changed: new Set(), records: new Set([id]) } }), []);
      assert.deepEqual(notices, [`${id}: effective decision fail after rulings`], "the ruling binds");
      assert.deepEqual(runValidation(root, { standardDir: STANDARD_DIR, today: TODAY }), [], "a push to main does not verify scorecards");
      scorecardsUnchanged(root, id);
      assert.equal(published(id).latest.decision, "pass", "the original decision is the one recorded at publication");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test(`the decisions of ${id} stay unchanged when a ruling exists on another published contribution`, () => {
    const root = frozenCopy();
    try {
      for (const o of others) addFailRuling(root, o);
      const notices = [];
      assert.deepEqual(runValidation(root, { standardDir: STANDARD_DIR, today: TODAY, notices, scope: { changed: new Set(), records: new Set(PUBLISHED) } }), []);
      assert.deepEqual(notices.sort(), PUBLISHED.map((p) => `${p}: effective decision ${p === id ? "pass" : "fail"} after rulings`).sort());
      scorecardsUnchanged(root, id);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
