import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { check, CHECKS } from "../src/rules/scorecard.js";
import * as scorecardRule from "../src/rules/scorecard.js";
import * as immutableRule from "../src/rules/scorecard-immutable.js";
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
const reviewerFor = (applicable, failing, n = 1) => ({
  n,
  checks: applicable.filter((c) => c.kind !== "script").map((c) => answer(c.id, !failing.includes(c.id))),
  dimensions: Object.fromEntries(DIMS.map((d) => [d, { score: 3, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
  summary: "summary"
});

// A consistent scorecard for the folder as it is now.
// `failing` lists the checks reviewer 1 fails; `second`, when given, the checks a second reviewer fails (a Technical report).
function scorecard(root, { round = 1, failing = [], second, previous, handle = "sam-w", role = "author", edit } = {}) {
  const dir = dirOf(root);
  const fm = frontmatterOf(root);
  const applicable = applicableChecks(standard, fm);
  const reviewers = [reviewerFor(applicable, failing), ...(second ? [reviewerFor(applicable, second, 2)] : [])];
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
// The two scorecard modules as the runner calls them: the immutability invariant, then verification.
function verify(root, ids = [ID], baseRoot) {
  const ctx = { standard, scope: ids === null ? null : scope(...ids), baseContent: baseRoot ? loadContent(baseRoot) : null, notices: [] };
  const content = loadContent(root);
  return [...immutableRule.check(content, ctx), ...check(content, ctx)];
}
const messages = (findings) => findings.map((f) => f.message).join(" | ");

test("the rule owns no configured check and is registered last", () => {
  assert.deepEqual(CHECKS, []);
  assert.equal(RULES[RULES.length - 1].check, check);
});

test("immutability is its own invariant module, registered just before verification, which is a publication rule", () => {
  assert.equal(immutableRule.KIND, "invariant");
  assert.equal(scorecardRule.KIND, "publication");
  assert.deepEqual(immutableRule.CHECKS, []);
  assert.equal(RULES.indexOf(immutableRule), RULES.indexOf(scorecardRule) - 1);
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
  // Immutability is an invariant: a scope that does not name the contribution still reports the edit.
  const scoped = runValidation(pr, { standardDir: STANDARD_DIR, baseRoot: base, scope: scope("another-id") });
  assert.deepEqual(scoped.map((f) => f.rule), ["scorecard"]);
  assert.match(scoped[0].message, /is on main and was modified/);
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

// ---- Task 51: the effective decision, the record-only path (spec 5.5, 6.2, 6.5, 6.6; B03, B10, B14, N31) ----

const TODAY = "2026-12-10";
const EDITOR = { handle: "ed-person", name: "Ed Person", kind: "person" };
const REASON = "The editor read the evidence for this item and explains the ruling here.";
const records = (...ids) => ({ changed: new Set(), records: new Set(ids) });
const pad = (n) => String(n).padStart(2, "0");
const read = (root, round, sub) => JSON.parse(readFileSync(fileFor(root, round, sub), "utf8"));

function writeYaml(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, stringify(data));
  return file;
}
const writeEditors = (root) => writeYaml(join(root, "governance", "editors.yaml"), [{ ...EDITOR, since: "2026-12-01" }]);
// A valid bound ruling on an author round, as an editor writes it: fingerprint, role and round copied from the scorecard.
function ruling(root, seq, { round = 1, ...over } = {}) {
  const card = read(root, round);
  const data = {
    contribution: ID, scorecard: `reviews/round-${pad(round)}.json`, fingerprint: card.fingerprint, role: "author", round,
    trigger: "appeal", decision: "pass", reason: REASON, editor: { ...EDITOR }, date: TODAY, ...over
  };
  return writeYaml(join(root, "records", "rulings", `${ID}--${String(seq).padStart(3, "0")}.yaml`), data);
}
// Every rule, as CI runs them, with a scope; the notices the rules push are returned beside the findings.
function gate(root, s, extra = {}) {
  const notices = [];
  const findings = runValidation(root, { standardDir: STANDARD_DIR, today: TODAY, scope: s, notices, ...extra });
  return { findings, notices };
}
const ofRule = (findings, rule = "scorecard") => findings.filter((f) => f.rule === rule);
function assertShape(findings) {
  for (const f of findings) {
    assert.ok(typeof f.message === "string" && f.message.length > 0);
    assert.ok(typeof f.fix === "string" && f.fix.length > 0, `${f.message} has no fix`);
  }
}

test("a later editor ruling that accepts every failed item: the scorecard stays valid and unchanged, the effective decision passes", () => {
  const root = copyRoot();
  writeEditors(root);
  const file = write(root, scorecard(root, { failing: ["N2", "N4"] }));
  const bytes = readFileSync(file);
  assert.match(messages(ofRule(gate(root, scope(ID)).findings)), /round 1\) has effective decision fail.*N2, N4/);
  ruling(root, 1, { item: "N2" });
  ruling(root, 2, { item: "N4" });
  assert.deepEqual(gate(root, scope(ID)).findings, []);
  assert.ok(readFileSync(file).equals(bytes), "the scorecard file is not touched");
  assert.equal(read(root, 1).decision, "fail", "the original decision stays as recorded");
});

test("a ruling on an older fingerprint has no effect on current content", () => {
  const root = copyRoot();
  writeEditors(root);
  write(root, scorecard(root, { round: 1, failing: ["N2"] }));
  ruling(root, 1, { item: "N2" });
  assert.deepEqual(gate(root, scope(ID)).findings, [], "the ruling makes round 1 pass");
  const index = join(dirOf(root), "index.md");
  writeFileSync(index, `${readFileSync(index, "utf8")}\nOne more sentence.\n`);
  write(root, scorecard(root, { round: 2, failing: ["N2"], previous: { round: 1, failed: ["N2"], diff: "available" } }));
  assert.notEqual(read(root, 2).fingerprint, read(root, 1).fingerprint);
  const f = gate(root, scope(ID)).findings;
  assert.deepEqual(f.map((x) => x.rule), ["scorecard"]);
  assert.match(f[0].message, /round 2\) has effective decision fail.*N2/);
});

test("a ruling arriving after a scorecard does not invalidate it", () => {
  const base = copyRoot();
  writeEditors(base);
  write(base, scorecard(base, { failing: ["N2"] }));
  const pr = copyRoot();
  cpSync(base, pr, { recursive: true });
  ruling(pr, 1, { item: "N2" });
  const recordOnly = gate(pr, records(ID), { baseRoot: base });
  assert.deepEqual(recordOnly.findings, []);
  assert.deepEqual(recordOnly.notices, [`${ID}: effective decision pass after rulings`]);
  assert.deepEqual(gate(pr, { changed: new Set([ID]), records: new Set([ID]) }, { baseRoot: base }).findings, []);
});

test("an earlier passing round, even with a pass ruling, does not rescue a later failure", () => {
  const root = copyRoot();
  writeEditors(root);
  write(root, scorecard(root, { round: 1 }));
  ruling(root, 1, { item: "N2" });
  write(root, scorecard(root, { round: 2, failing: ["N2"] }));
  const f = gate(root, scope(ID)).findings;
  assert.deepEqual(f.map((x) => x.rule), ["scorecard"]);
  assert.match(f[0].message, /round 2\) has effective decision fail.*N2.*an earlier pass does not count/);
});

test("a record-only pull request on an old contribution with an outdated criteria_version gives no finding", () => {
  const root = copyRoot();
  writeEditors(root);
  write(root, scorecard(root, { failing: ["N2"], edit: (c) => { c.criteria_version = "2026.1.1"; c.standard_sha256 = "d".repeat(64); c.reviewer_version.requested_model_id = "claude-old"; } }));
  ruling(root, 1, { item: "N2" });
  const { findings, notices } = gate(root, records(ID));
  assert.deepEqual(findings, []);
  assert.deepEqual(notices, [`${ID}: effective decision pass after rulings`]);
  // The same contribution changed is measured against the current standard (the test has teeth).
  assert.match(messages(gate(root, scope(ID)).findings), /criteria version 2026\.1\.1/);
});

test("the record-only path reads the scorecard as recorded, not the current content or type", () => {
  const root = copyRoot();
  writeEditors(root);
  write(root, scorecard(root, { failing: ["N2"] }));
  const index = join(dirOf(root), "index.md");
  writeFileSync(index, `${readFileSync(index, "utf8")}\nOne more sentence.\n`);
  const { findings, notices } = gate(root, records(ID));
  assert.deepEqual(ofRule(findings), []);
  assert.deepEqual(notices, [`${ID}: effective decision fail after rulings`]);

  // A Technical report scorecard with a failed dimension, on a contribution whose frontmatter now says note. Read
  // with the current type, the dimension would not block and effective would refuse the scorecard; read as recorded,
  // the dimension blocks until an editor rules on it.
  const tr = technicalReport();
  const dimension = { id: "soundness", kind: "dimension", what: "soundness scored 2, below the minimum of 3", where: "the contribution as a whole (dimension soundness)", fix: "say why the method fits" };
  write(tr, scorecard(tr, { second: [], edit: (c) => { c.failed = [dimension]; c.decision = "fail"; } }));
  const trIndex = join(dirOf(tr), "index.md");
  writeFileSync(trIndex, `${readFileSync(trIndex, "utf8").replace("type: technical-report", "type: note")}\nOne more sentence.\n`);
  assert.deepEqual(gate(tr, records(ID)).notices, [`${ID}: effective decision fail after rulings`]);
  ruling(tr, 1, { item: "soundness" });
  const after = gate(tr, records(ID));
  assert.deepEqual(after.findings, []);
  assert.deepEqual(after.notices, [`${ID}: effective decision pass after rulings`]);
});

test("a historical round on an old legitimate version is preserved while the authoritative new round uses the current standard", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1, failing: ["N2"], edit: (c) => { c.criteria_version = "2026.12.12"; c.standard_sha256 = "e".repeat(64); c.reviewer_version.prompt_sha256 = "f".repeat(64); } }));
  write(root, scorecard(root, { round: 2, previous: { round: 1, failed: ["N2"], diff: "available" } }));
  assert.deepEqual(verify(root), []);
  assert.deepEqual(gate(root, scope(ID)).findings, []);
});

// A Technical report: the fixture's frontmatter with another type, and two reviewers.
function technicalReport() {
  const root = copyRoot();
  writeEditors(root);
  const index = join(dirOf(root), "index.md");
  writeFileSync(index, readFileSync(index, "utf8").replace("type: note", "type: technical-report"));
  return root;
}

test("a Technical report with a split and no ruling fails, and the finding names the split check and how to resolve it", () => {
  const root = technicalReport();
  write(root, scorecard(root, { second: ["T5"] }));
  assert.equal(read(root, 1).decision, "needs-editor");
  const f = ofRule(gate(root, scope(ID)).findings);
  assertShape(f);
  assert.equal(f.length, 1, messages(f));
  assert.match(f[0].message, /round 1\) has effective decision needs-editor: the reviewers split on the must-pass check T5 and no editor has ruled on it/);
  assert.match(f[0].fix, /editor ruling.*trigger: reviewer-split/);
  assert.match(f[0].fix, /revise the contribution and run the Review skill again/);
});

test("a Technical report with a split and a pass ruling passes", () => {
  const root = technicalReport();
  write(root, scorecard(root, { second: ["T5"] }));
  ruling(root, 1, { item: "T5", trigger: "reviewer-split" });
  const { findings } = gate(root, scope(ID));
  assert.deepEqual(ofRule(findings), []);
  assert.deepEqual(ofRule(findings, "records"), []);
  assert.equal(read(root, 1).decision, "needs-editor", "the original decision stays as recorded");
});

test("a fail ruling on a split fails the Technical report, and the finding also names a split left without a ruling", () => {
  const root = technicalReport();
  write(root, scorecard(root, { second: ["T5", "T9"] }));
  ruling(root, 1, { item: "T5", trigger: "reviewer-split", decision: "fail" });
  const f = ofRule(gate(root, scope(ID)).findings);
  assert.equal(f.length, 1, messages(f));
  assert.match(f[0].message, /effective decision fail.*failed: T5.*split without a ruling: T9/);
});

test("only active rulings bound to the scorecard's file and fingerprint are passed to effective", () => {
  const run = (root) => verify(root);
  const base = () => {
    const root = copyRoot();
    write(root, scorecard(root, { round: 1, failing: ["N2"] }));
    write(root, scorecard(root, { round: 2, failing: ["N2"], previous: { round: 1, failed: ["N2"], diff: "available" } }));
    return root;
  };
  // Bound to round 2's file and fingerprint: it applies.
  const bound = base();
  ruling(bound, 1, { round: 2, item: "N2" });
  assert.deepEqual(run(bound), []);
  // Bound to the earlier round's file: no effect on the latest round.
  const earlier = base();
  ruling(earlier, 1, { round: 1, item: "N2" });
  assert.match(messages(run(earlier)), /effective decision fail/);
  // Naming round 2's file with another fingerprint (the records rule reports it): no effect.
  const otherPrint = base();
  ruling(otherPrint, 1, { round: 2, item: "N2", fingerprint: `v1:${"0".repeat(64)}` });
  assert.match(messages(run(otherPrint)), /effective decision fail/);
  // On another contribution: no effect.
  const otherId = base();
  ruling(otherId, 1, { round: 2, item: "N2", contribution: "another-note" });
  assert.match(messages(run(otherId)), /effective decision fail/);
  // A fail ruling superseded by a later pass ruling on the same binding: only the active one counts. Were the
  // superseded ruling passed too, effective would keep its fail.
  const superseded = base();
  ruling(superseded, 1, { round: 2, item: "N2", decision: "fail" });
  assert.match(messages(run(superseded)), /effective decision fail/, "the fail ruling alone");
  ruling(superseded, 2, { round: 2, item: "N2", supersedes: `${ID}--001` });
  assert.deepEqual(run(superseded), []);
  // The right file and fingerprint but another role or round: not bound, so not applied.
  const otherRole = base();
  ruling(otherRole, 1, { round: 2, item: "N2", role: "independent" });
  assert.match(messages(run(otherRole)), /effective decision fail/);
  const otherRound = base();
  const roundFile = ruling(otherRound, 1, { round: 2, item: "N2" });
  writeFileSync(roundFile, readFileSync(roundFile, "utf8").replace(/^round: 2$/m, "round: 1"));
  assert.match(readFileSync(roundFile, "utf8"), /^scorecard: reviews\/round-02\.json$/m);
  assert.match(messages(run(otherRound)), /effective decision fail/);
  // A ruling that fails the ruling schema is the records rule's finding; here it is left out, never a crash.
  const malformed = base();
  ruling(malformed, 1, { round: 2, item: "N2", decision: "maybe" });
  assert.match(messages(run(malformed)), /effective decision fail/);
});

test("a ruling naming a scorecard the contribution lacks gives one finding, from the records rule", () => {
  const root = copyRoot();
  writeEditors(root);
  write(root, scorecard(root));
  const file = ruling(root, 1, { item: "N2" });
  writeFileSync(file, readFileSync(file, "utf8").replace("reviews/round-01.json", "reviews/round-05.json"));
  const { findings, notices } = gate(root, records(ID));
  assert.deepEqual(findings.map((f) => f.rule), ["records"]);
  assert.match(findings[0].message, /reviews\/round-05\.json, which is not in the contribution/);
  assert.deepEqual(notices, [`${ID}: effective decision pass after rulings`]);
});

test("the record-only path gives a notice per role's latest round and never fails on a broken scorecard", () => {
  const root = copyRoot();
  write(root, scorecard(root, { round: 1 }));
  write(root, scorecard(root, { round: 2, failing: ["N2"] }));
  const independent = fileFor(root, 1, "independent");
  mkdirSync(dirname(independent), { recursive: true });
  writeFileSync(independent, JSON.stringify(scorecard(root, { role: "independent", handle: "ed-person" })));
  const notices = [];
  assert.deepEqual(check(loadContent(root), { standard, scope: records(ID), notices }), []);
  assert.deepEqual(notices, [`${ID}: effective decision fail after rulings`, `${ID}: independent round: effective decision pass after rulings`]);

  writeFileSync(fileFor(root, 2), JSON.stringify({ schema: "a4e/scorecard@1" }));
  const after = [];
  assert.deepEqual(check(loadContent(root), { standard, scope: records(ID), notices: after }), []);
  assert.match(after[0], /^scorecard-note: the effective decision of author round 2 cannot be computed: /);
  // An id in scope.records with no such contribution is the records rule's matter.
  assert.deepEqual(check(loadContent(root), { standard, scope: records("no-such-note"), notices: [] }), []);
});

test("a scorecard that lists a dimension its type does not block on is a finding, never a crash", () => {
  const root = copyRoot();
  const dimension = { id: "soundness", kind: "dimension", what: "soundness scored 1", where: "the contribution as a whole (dimension soundness)", fix: "do better" };
  write(root, scorecard(root, { edit: (c) => { c.failed = [dimension]; c.decision = "fail"; } }));
  const f = verify(root);
  assertShape(f);
  assert.match(messages(f), /does not match its own answers: failed, decision/);
  assert.match(messages(f), /the effective decision of the latest scorecard \(round 1\) cannot be computed: .*soundness/);
  const notices = [];
  assert.deepEqual(check(loadContent(root), { standard, scope: records(ID), notices }), []);
  assert.match(notices[0], /cannot be computed/);
});
