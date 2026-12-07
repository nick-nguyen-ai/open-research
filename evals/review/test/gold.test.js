// Gold cases (Task 58, N63). Each test builds a fixture repository in a temp folder with `git init`, commits a
// contribution folder with a publication review in it, and writes gold records about that commit. No network, no model
// and no real date: the case's as_of is the commit's own date, which the fixture sets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inject, loadCases } from "../inject.mjs";
import { GOLD_LABELS, loadGoldCases } from "../gold.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const PLUGIN = resolve(HERE, "..", "..", "toolkit", "plugins", "a4e");
const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
const NOTE = loadCases(join(HERE, "cases.yaml")).find((c) => c.id === "note-clean-1-clean");

const temps = [];
test.after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});
const temp = (prefix = "a4e-gold-") => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

// A repository holding one contribution under content/contributions/<id>/, with a reviews/ folder, committed on a
// fixed date by a fixture identity (no signing, whatever the developer's git config says).
function fixtureRepo() {
  const repo = temp("a4e-gold-repo-");
  const git = (...args) => execFileSync("git", args, {
    cwd: repo, encoding: "utf8",
    env: { ...process.env, GIT_AUTHOR_DATE: "2026-11-20T10:00:00Z", GIT_COMMITTER_DATE: "2026-11-20T10:00:00Z" }
  }).trim();
  git("init", "-q");
  git("config", "user.name", "Gold Fixture");
  git("config", "user.email", "gold-fixture@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.autocrlf", "false");
  const parent = join(repo, "content", "contributions");
  mkdirSync(parent, { recursive: true });
  const { dir } = inject(NOTE.dir, null, parent);
  mkdirSync(join(dir, "reviews"));
  writeFileSync(join(dir, "reviews", "round-01.json"), "{\"decision\": \"pass\"}\n");
  git("add", "-A");
  git("commit", "-q", "-m", "fixture");
  const commit = git("rev-parse", "HEAD");
  // The fingerprint of the contribution as committed, without its reviews/.
  const copy = temp("a4e-gold-copy-");
  const { dir: plain } = inject(dir, null, copy);
  return { repo, commit, id: NOTE.base_contribution, fingerprint: checks.fingerprint(plain) };
}

const record = (fx, over = {}) => ({
  contribution: fx.id, fingerprint: fx.fingerprint, commit: fx.commit, check: "C-R4", correct: "fail",
  source: "ruling", source_file: "content/records/rulings/segmenter-counts-sentences--001.yaml",
  label: "objective-error", label_note: "The sentence claims more than the counts show.", ...over
});
function goldDir(records) {
  const dir = temp("a4e-gold-dir-");
  writeFileSync(join(dir, ".gitkeep"), "");
  for (const [name, r] of Object.entries(records)) writeFileSync(join(dir, `${name}.yaml`), Object.entries(r).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n") + "\n");
  return dir;
}

test("an empty gold folder gives no case", () => {
  assert.deepEqual(loadGoldCases(goldDir({}), HERE, { outDir: temp() }), []);
});

test("loadGoldCases rebuilds a case at its commit, without reviews/, when the fingerprint matches", () => {
  const fx = fixtureRepo();
  const outDir = temp();
  const [c] = loadGoldCases(goldDir({ "segmenter-cr4": record(fx) }), fx.repo, { outDir });
  assert.equal(c.id, "gold-segmenter-cr4");
  assert.equal(c.set, "gold");
  assert.equal(c.kind, "reviewer");
  assert.equal(c.type, "note");
  assert.equal(c.base_contribution, fx.id);
  assert.equal(c.defect, null);
  assert.deepEqual(c.checks, []);
  assert.equal(c.as_of, "2026-11-20", "the commit's date");
  assert.equal(c.fingerprint, fx.fingerprint);
  assert.deepEqual(c.gold, {
    check: "C-R4", correct: "fail", strength: "strong", label: "objective-error", source: "ruling",
    source_file: "content/records/rulings/segmenter-counts-sentences--001.yaml", contribution: fx.id, commit: fx.commit
  });
  assert.ok(c.dir.startsWith(outDir), "the case folder is under outDir");
  assert.ok(existsSync(join(c.dir, "index.md")));
  assert.ok(!existsSync(join(c.dir, "reviews")), "no publication review in the case");
  assert.equal(checks.fingerprint(c.dir), fx.fingerprint);
});

test("a gold record may give its own as_of, which the case then uses instead of the commit's date", () => {
  const fx = fixtureRepo();
  const [c] = loadGoldCases(goldDir({ dated: record(fx, { as_of: "2026-11-25" }) }), fx.repo, { outDir: temp() });
  assert.equal(c.as_of, "2026-11-25");
  for (const bad of ["2026-13-01", "2026-02-30", "25 November", ""]) {
    assert.throws(() => loadGoldCases(goldDir({ g: record(fx, { as_of: bad }) }), fx.repo, { outDir: temp() }), /as_of must be a date \(YYYY-MM-DD\)/);
  }
});

test("loadGoldCases refuses a record whose fingerprint does not match the folder at its commit", () => {
  const fx = fixtureRepo();
  const wrong = `v1:${"0".repeat(64)}`;
  assert.throws(() => loadGoldCases(goldDir({ bad: record(fx, { fingerprint: wrong }) }), fx.repo, { outDir: temp() }),
    /bad\.yaml: the fingerprint of segmenter-counts-sentences at [0-9a-f]{40} is v1:[0-9a-f]{64}, not v1:0{64}/);
});

test("the first two labels make strong cases and the others weak ones", () => {
  const fx = fixtureRepo();
  assert.deepEqual(GOLD_LABELS, { "objective-error": "strong", "missing-artifact": "strong", "ambiguous-method": "weak", "editorial-exception": "weak" });
  const dir = goldDir(Object.fromEntries(Object.keys(GOLD_LABELS).map((label) => [label, record(fx, { label, correct: "pass" })])));
  const cases = loadGoldCases(dir, fx.repo, { outDir: temp() });
  assert.deepEqual(Object.fromEntries(cases.map((c) => [c.gold.label, c.gold.strength])), GOLD_LABELS);
});

test("loadGoldCases refuses a record with a missing or unknown field, a bad value or a commit it cannot find", () => {
  const fx = fixtureRepo();
  const refuse = (r, pattern) => assert.throws(() => loadGoldCases(goldDir({ g: r }), fx.repo, { outDir: temp() }), pattern);
  const { label_note: _n, ...noNote } = record(fx);
  refuse(noNote, /missing label_note/);
  refuse({ ...record(fx), extra: 1 }, /unknown field extra/);
  refuse(record(fx, { correct: "yes" }), /correct must be pass or fail/);
  refuse(record(fx, { source: "hunch" }), /source must be ruling or discrepancy/);
  refuse(record(fx, { label: "obvious" }), /label must be one of/);
  refuse(record(fx, { commit: "abc" }), /commit must be a full 40-character commit/);
  refuse(record(fx, { commit: "f".repeat(40) }), /cannot read segmenter-counts-sentences at f{40}/);
  refuse(record(fx, { contribution: "Not An Id" }), /contribution must be a contribution id/);
  const outDir = temp();
  assert.throws(() => loadGoldCases(goldDir({ "Bad Name": record(fx) }), fx.repo, { outDir }), /Bad Name\.yaml: a gold file is named <id>\.yaml/);
  assert.deepEqual(readdirSync(outDir), [], "nothing is left behind by a refused record");
});
