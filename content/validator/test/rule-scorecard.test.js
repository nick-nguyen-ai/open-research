import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, CHECKS } from "../src/rules/scorecard.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContent } from "../src/load.js";
import { combine } from "../src/combine.js";
import { fingerprint, manifest } from "../src/fingerprint.js";
import { applicableChecks, loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const fixture = fileURLToPath(new URL("./fixtures/scorecard-root/", import.meta.url));
const standard = loadStandard(STANDARD_DIR);
const ID = "scorecard-note";
const DIMS = ["soundness", "evidence", "clarity", "usefulness"];
const scope = (...changed) => ({ changed: new Set(changed), records: new Set() });

const tmps = [];
// A scratch copy of the fixture; every scorecard is generated from the real functions and the shipped standard.
function copyRoot() {
  const root = mkdtempSync(join(tmpdir(), "a4e-scorecard-"));
  tmps.push(root);
  cpSync(fixture, root, { recursive: true });
  return root;
}
test.after(() => tmps.forEach((t) => rmSync(t, { recursive: true, force: true })));

const dirOf = (root) => join(root, "contributions", ID);
const frontmatterOf = (root) => loadContent(root).contributions[0].frontmatter;
const answer = (id, pass) => ({
  id, interpretation: "How this check reads here", expects: "what it expects", shows: "what it shows", pass, evidence: ["index.md:1"],
  ...(pass ? {} : { what: `${id} what`, where: `${id} where`, fix: `${id} fix` })
});
const reviewerFor = (applicable, failing) => ({
  n: 1,
  checks: applicable.filter((c) => c.kind !== "script").map((c) => answer(c.id, !failing.includes(c.id))),
  dimensions: Object.fromEntries(DIMS.map((d) => [d, { score: 3, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
  summary: "summary"
});

// A consistent scorecard for the folder as it is now.
function scorecard(root, { round = 1, failing = [], previous, handle = "sam-w", role = "author", edit } = {}) {
  const dir = dirOf(root);
  const fm = frontmatterOf(root);
  const applicable = applicableChecks(standard, fm);
  const reviewers = [reviewerFor(applicable, failing)];
  const result = combine(standard.types[fm.type], applicable, reviewers);
  const card = {
    schema: "a4e/scorecard@1", contribution: ID, type: fm.type, round,
    fingerprint: fingerprint(dir), manifest: manifest(dir), standard_sha256: standard.sha256,
    criteria_version: standard.version.criteria_version,
    reviewer_version: { requested_model_id: standard.version.model_id, prompt_sha256: standard.promptSha256, claude_code_version: "2.1.0" },
    run_by: { handle, role }, session: "session-1", isolation: "read-only subagent in a temporary copy", created: "2026-12-03T10:00:00Z",
    ...(round >= 2 ? { previous_round: previous ?? { round: round - 1, failed: [], diff: "available" } } : {}),
    calibration: false, reviewers, combined: { checks: result.checks, dimensions: result.dimensions }, failed: result.failed, decision: result.decision
  };
  edit?.(card);
  return card;
}
const fileFor = (root, round, sub = "") => join(dirOf(root), "reviews", ...(sub ? [sub] : []), `round-${String(round).padStart(2, "0")}.json`);
function write(root, card, round = card.round) {
  const file = fileFor(root, round);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(card, null, 2)}\n`);
  return file;
}
const verify = (root, ids = [ID], baseRoot) =>
  check(loadContent(root), { standard, scope: ids === null ? null : scope(...ids), baseContent: baseRoot ? loadContent(baseRoot) : null });
const messages = (findings) => findings.map((f) => f.message).join(" | ");

test("the rule owns no configured check and is registered last", () => {
  assert.deepEqual(CHECKS, []);
  assert.equal(RULES[RULES.length - 1].check, check);
});

test("a passing Note with one author round passes", () => {
  const root = copyRoot();
  write(root, scorecard(root));
  assert.deepEqual(verify(root), []);
});

test("a changed contribution with no scorecard is a finding", () => {
  const root = copyRoot();
  const f = verify(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /no author scorecard/);
  assert.ok(f[0].fix);
});

test("earlier author pass followed by latest failure fails", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1 }));
  write(root, scorecard(root, { round: 2, failing: ["N2"], previous: { round: 1, failed: [], diff: "available" } }));
  const f = verify(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /round 2.*decision fail.*N2/);
  assert.ok(f[0].fix);
});

test("a scorecard naming a different contribution is rejected", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.contribution = "other-note"; } }));
  assert.match(messages(verify(root)), /"other-note", not for this contribution "scorecard-note"/);
});

test("a scorecard whose type differs from the frontmatter is rejected", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.type = "paper"; } }));
  assert.match(messages(verify(root)), /type paper but the contribution is note/);
});

test("file round 3, internal round 2 is rejected", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1 }));
  write(root, scorecard(root, { round: 2 }), 2);
  const card = scorecard(root, { round: 2 });
  write(root, card, 3);
  const msgs = messages(verify(root));
  assert.match(msgs, /file is round 3 but the scorecard says round 2/);
});

test("rounds 1 and 3 without 2 are rejected", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1 }));
  write(root, scorecard(root, { round: 3, previous: { round: 2, failed: [], diff: "available" } }));
  assert.match(messages(verify(root)), /round 2 is missing/);
});

test("round 2 whose previous_round.failed differs from round 1's failed ids is rejected", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1, failing: ["N2"] }));
  write(root, scorecard(root, { round: 2, previous: { round: 1, failed: [], diff: "available" } }));
  assert.match(messages(verify(root)), /previous_round\.failed lists nothing but round 1 failed N2/);
});

test("round 2 whose previous_round.round is not 1 is rejected", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1 }));
  write(root, scorecard(root, { round: 2, previous: { round: 5, failed: [], diff: "available" } }));
  assert.match(messages(verify(root)), /previous_round\.round is 5 but this is round 2/);
});

test("a hand-edited decision pass over failing answers is caught", () => {
  const root = copyRoot();
  write(root, scorecard(root, { failing: ["N2"], edit: (c) => { c.decision = "pass"; c.failed = []; } }));
  const msgs = messages(verify(root));
  assert.match(msgs, /does not match its own answers/);
  assert.match(msgs, /failed/);
  assert.match(msgs, /decision \(recorded pass, the answers give fail\)/);
});

test("a hand-edited combined result is caught", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.combined.dimensions.soundness = 4; } }));
  assert.match(messages(verify(root)), /does not match its own answers: combined/);
});

test("a latest round on an old fingerprint fails", () => {
  const root = copyRoot();
  write(root, scorecard(root));
  writeFileSync(join(dirOf(root), "index.md"), `${readFileSync(join(dirOf(root), "index.md"), "utf8")}\nOne more sentence.\n`);
  const f = verify(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /reviewed other content.*index\.md/);
  assert.match(f[0].fix, /Review skill again/);
});

test("a latest round whose manifest lists a file the folder lacks fails", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.manifest.push({ path: "evidence/gone.txt", sha256: "a".repeat(64) }); } }));
  const msgs = messages(verify(root));
  assert.match(msgs, /records a file list that does not match.*evidence\/gone\.txt/);
});

test("an earlier round's manifest is only schema-checked", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1, edit: (c) => { c.fingerprint = `v1:${"b".repeat(64)}`; c.manifest.push({ path: "gone.txt", sha256: "a".repeat(64) }); } }));
  write(root, scorecard(root, { round: 2 }));
  assert.deepEqual(verify(root), []);
});

test("a scorecard with an outdated criteria_version fails for a changed contribution", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.criteria_version = "2026.1.1"; } }));
  const f = verify(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /criteria version 2026\.1\.1/);
  assert.equal(f[0].fix, `update the a4e plugin to version ${standard.version.criteria_version} and review again`);
});

test("a scorecard with another reviewer model or prompt fails", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.reviewer_version.requested_model_id = "claude-old"; c.reviewer_version.prompt_sha256 = "c".repeat(64); } }));
  const f = verify(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /claude-old.*prompt/);
});

test("a scorecard with calibration true is rejected by the schema", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.calibration = true; } }));
  assert.match(messages(verify(root)), /not valid/);
});

test("a round run by someone who is not an author, or as independent, is rejected", () => {
  const root = copyRoot();
  write(root, scorecard(root, { handle: "someone-else" }));
  assert.match(messages(verify(root)), /who is not one of the contribution's authors/);
  const root2 = copyRoot();
  write(root2, scorecard(root2, { role: "independent" }));
  assert.match(messages(verify(root2)), /role is independent/);
});

test("an independent scorecard is not read as an author round", () => {
  const root = copyRoot();
  write(root, scorecard(root));
  const file = fileFor(root, 1, "independent");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(scorecard(root, { role: "independent", handle: "editor-e" })));
  assert.deepEqual(verify(root), []);
});

test("the same contribution outside scope.changed gives no finding", () => {
  const root = copyRoot();
  write(root, scorecard(root, { failing: ["N2"] }));
  assert.deepEqual(verify(root, ["another-id"]), []);
});

test("scope null reports nothing even with no scorecard", () => {
  assert.deepEqual(verify(copyRoot(), null), []);
});

function baseAndPr() {
  const base = copyRoot();
  write(base, scorecard(base));
  const pr = copyRoot();
  cpSync(join(base, "contributions"), join(pr, "contributions"), { recursive: true });
  return { base, pr };
}

test("a scorecard on main edited in the pull request is rejected even with scope null", () => {
  const { base, pr } = baseAndPr();
  writeFileSync(fileFor(pr, 1), readFileSync(fileFor(pr, 1), "utf8").replace("session-1", "session-2"));
  const f = verify(pr, null, base);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /reviews\/round-01\.json is on main and was modified/);
  assert.equal(f[0].fix, "restore the scorecard from main; add a new round instead");
  assert.equal(f[0].file, fileFor(pr, 1));
});

test("a scorecard on main rewritten with the same content but different bytes is rejected", () => {
  const { base, pr } = baseAndPr();
  writeFileSync(fileFor(pr, 1), JSON.stringify(JSON.parse(readFileSync(fileFor(pr, 1), "utf8"))));
  assert.equal(verify(pr, null, base).length, 1);
});

test("a scorecard on main deleted in the pull request is rejected", () => {
  const { base, pr } = baseAndPr();
  rmSync(fileFor(pr, 1));
  const f = verify(pr, null, base);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /was deleted/);
});

test("an independent scorecard on main is immutable too", () => {
  const base = copyRoot();
  const file = fileFor(base, 1, "independent");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(scorecard(base, { role: "independent", handle: "editor-e" })));
  const pr = copyRoot();
  cpSync(join(base, "contributions"), join(pr, "contributions"), { recursive: true });
  writeFileSync(fileFor(pr, 1, "independent"), "{}");
  assert.match(messages(verify(pr, null, base)), /independent\/round-01\.json is on main and was modified/);
});

test("a new round added beside unchanged earlier rounds passes the immutability check", () => {
  const { base, pr } = baseAndPr();
  write(pr, scorecard(pr, { round: 2 }));
  assert.deepEqual(verify(pr, [ID], base), []);
});

test("through runValidation with a base root, an edited round gives one finding with a fix", () => {
  const { base, pr } = baseAndPr();
  writeFileSync(fileFor(pr, 1), readFileSync(fileFor(pr, 1), "utf8").replace("session-1", "session-2"));
  assert.deepEqual(runValidation(base, { standardDir: STANDARD_DIR }).map((f) => f.message), []);
  const findings = runValidation(pr, { standardDir: STANDARD_DIR, baseRoot: base });
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule, "scorecard");
  assert.ok(findings[0].fix);
});

test("through runValidation, a changed contribution with a good scorecard is clean and a stale one is not", () => {
  const root = copyRoot();
  write(root, scorecard(root));
  const opts = { standardDir: STANDARD_DIR, scope: scope(ID) };
  assert.deepEqual(runValidation(root, opts), []);
  writeFileSync(join(dirOf(root), "index.md"), `${readFileSync(join(dirOf(root), "index.md"), "utf8")}\nMore.\n`);
  assert.deepEqual(runValidation(root, opts).map((f) => f.rule).filter((r) => r === "scorecard"), ["scorecard"]);
});

// ---- fix round 1 ----

test("a scope without a changed Set throws instead of passing silently", () => {
  const root = copyRoot();
  write(root, scorecard(root, { failing: ["N2"] }));
  const run = (s) => check(loadContent(root), { standard, scope: s, baseContent: null });
  assert.throws(() => run({ ids: [ID] }), /ctx\.scope/);
  assert.throws(() => run({ changed: [`content/contributions/${ID}/index.md`] }), /ctx\.scope/);
});

test("a scorecard for a type the standard lacks is a finding, never a pass", () => {
  const root = copyRoot();
  write(root, scorecard(root, { failing: ["N2"], edit: (c) => { c.type = "paper"; c.decision = "pass"; c.failed = []; } }));
  const index = join(dirOf(root), "index.md");
  writeFileSync(index, readFileSync(index, "utf8").replace("type: note", "type: paper"));
  assert.match(messages(verify(root)), /cannot be recomputed: type "paper" is not available/);
});

test("a huge round number gives one bounded gap finding quickly", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1 }));
  const big = scorecard(root, { round: 99999999, previous: { round: 99999998, failed: [], diff: "available" } });
  writeFileSync(join(dirOf(root), "reviews", "round-99999999.json"), JSON.stringify(big));
  const started = Date.now();
  const msgs = messages(verify(root));
  assert.ok(Date.now() - started < 2000);
  assert.match(msgs, /are missing/);
  assert.match(msgs, /and others/);
  assert.ok(msgs.length < 3000);
});

test("an earlier round written for another type does not fail once the type changed", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1, edit: (c) => { c.type = "paper"; } }));
  write(root, scorecard(root, { round: 2 }));
  assert.deepEqual(verify(root), []);
});

test("the latest round written for another type fails", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.type = "paper"; } }));
  assert.match(messages(verify(root)), /says type paper but the contribution is note/);
});

test("a scorecard replaced by a directory is an immutability finding, not a crash", () => {
  const { base, pr } = baseAndPr();
  rmSync(fileFor(pr, 1));
  mkdirSync(fileFor(pr, 1));
  const f = verify(pr, null, base);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /not a file/);
});

test("the gap message names the highest round and the duplicate case separately", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1 }));
  write(root, scorecard(root, { round: 4, previous: { round: 3, failed: [], diff: "available" } }));
  const msgs = messages(verify(root));
  assert.match(msgs, /rounds 2, 3 are missing/);
  assert.match(msgs, /highest round is 4/);
  assert.doesNotMatch(msgs, /1 to 2/);
  const root2 = copyRoot();
  write(root2, scorecard(root2, { round: 1 }));
  writeFileSync(join(dirOf(root2), "reviews", "round-1.json"), JSON.stringify(scorecard(root2, { round: 1 })));
  assert.match(messages(verify(root2)), /round 1 has more than one file/);
});

test("a latest round on another standard hash fails with the update message", () => {
  const root = copyRoot();
  write(root, scorecard(root, { edit: (c) => { c.standard_sha256 = "d".repeat(64); } }));
  const f = verify(root);
  assert.equal(f.length, 1);
  assert.equal(f[0].fix, `update the a4e plugin to version ${standard.version.criteria_version} and review again`);
});

test("a scorecard file not named round-NN.json with two digits is a finding", () => {
  for (const name of ["round-1.json", "round-001.json"]) {
    const root = copyRoot();
    mkdirSync(join(dirOf(root), "reviews"), { recursive: true });
    writeFileSync(join(dirOf(root), "reviews", name), JSON.stringify(scorecard(root, { round: 1 })));
    assert.match(messages(verify(root)), /is not the form round-NN\.json/, name);
  }
});

test("the gap message uses singular and plural wording and prints huge rounds in full digits", () => {
  const one = copyRoot();
  write(one, scorecard(one, { round: 1 }));
  write(one, scorecard(one, { round: 3, previous: { round: 2, failed: [], diff: "available" } }));
  assert.match(messages(verify(one)), /round 2 is missing/);

  const many = copyRoot();
  write(many, scorecard(many, { round: 1 }));
  writeFileSync(join(dirOf(many), "reviews", "round-99999999.json"), JSON.stringify(scorecard(many, { round: 99999999, previous: { round: 99999998, failed: [], diff: "available" } })));
  const msgs = messages(verify(many));
  assert.match(msgs, /rounds 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 and others are missing/);
  assert.match(msgs, /the highest round is 99999999\)/);

  const dup = copyRoot();
  write(dup, scorecard(dup, { round: 1 }));
  writeFileSync(join(dirOf(dup), "reviews", "round-1.json"), JSON.stringify(scorecard(dup, { round: 1 })));
  writeFileSync(join(dirOf(dup), "reviews", "round-001.json"), JSON.stringify(scorecard(dup, { round: 1 })));
  assert.match(messages(verify(dup)), /round 1 has more than one file/);
});

test("a round number too large for a float is printed in full digits, truncated past 12", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1 }));
  const huge = "1" + "0".repeat(22);
  writeFileSync(join(dirOf(root), "reviews", `round-${huge}.json`), JSON.stringify(scorecard(root, { round: 1 })));
  const msgs = messages(verify(root));
  assert.doesNotMatch(msgs, /e\+/);
  assert.match(msgs, /the highest round is 100000000000\.\.\./);
});
