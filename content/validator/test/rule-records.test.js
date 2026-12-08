import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { check, CHECKS } from "../src/rules/records.js";
import * as recordsRule from "../src/rules/records.js";
import * as scorecardRule from "../src/rules/scorecard.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContent, loadGovernance } from "../src/load.js";
import { main } from "../src/cli.js";
import { combine } from "../src/combine.js";
import { fingerprint, manifest } from "../src/fingerprint.js";
import { applicableChecks, loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const fixture = fileURLToPath(new URL("./fixtures/scorecard-root/", import.meta.url));
const standard = loadStandard(STANDARD_DIR);
const ID = "scorecard-note";
const DIMS = ["soundness", "evidence", "clarity", "usefulness"];
const STAGE_5 = "verifications and discrepancies are not available until Stage 5 (owner decision 25)";
const PERSON = { handle: "ed-person", name: "Ed Person", kind: "person" };
const AI = { handle: "a4e--ai-editor", name: "AI stand-in for the second editor, not a person (owner decision 22)", kind: "ai-stand-in" };
const EDITORS = [{ ...PERSON, since: "2026-12-01" }, { ...AI, since: "2026-12-01" }];
const REASON = "The cited run record names the treatment variant, so the check holds.";

const tmps = [];
function scratch(prefix = "a4e-records-") {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tmps.push(dir);
  return dir;
}
test.after(() => tmps.forEach((t) => rmSync(t, { recursive: true, force: true })));

const dirOf = (root) => join(root, "contributions", ID);

// A scorecard made with the real functions and the shipped standard, as the scorecard rule's tests make it.
function scorecard(root, round, role = "author") {
  const dir = dirOf(root);
  const fm = loadContent(root).contributions[0].frontmatter;
  const applicable = applicableChecks(standard, fm);
  const reviewer = {
    n: 1,
    checks: applicable.filter((c) => c.kind !== "script").map((c) => ({
      id: c.id, interpretation: "How this check reads here", expects: "what it expects", shows: "what it shows", pass: true, evidence: ["index.md:1"]
    })),
    dimensions: Object.fromEntries(DIMS.map((d) => [d, { score: 3, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
    summary: "summary"
  };
  const result = combine(standard.types[fm.type], applicable, [reviewer]);
  return {
    schema: "a4e/scorecard@1", contribution: ID, type: fm.type, round,
    fingerprint: fingerprint(dir), manifest: manifest(dir), standard_sha256: standard.sha256,
    criteria_version: standard.version.criteria_version,
    reviewer_version: { requested_model_id: standard.version.model_id, prompt_sha256: standard.promptSha256, claude_code_version: "2.1.0" },
    run_by: { handle: role === "author" ? "sam-w" : "ed-person", role }, session: "session-1", isolation: "read-only subagent in a temporary copy",
    created: "2026-12-03T10:00:00Z",
    ...(round >= 2 ? { previous_round: { round: round - 1, failed: [], diff: "available" } } : {}),
    calibration: false, reviewers: [reviewer], combined: { checks: result.checks, dimensions: result.dimensions }, failed: result.failed, decision: result.decision
  };
}
function writeScorecard(root, round, role = "author") {
  const file = join(dirOf(root), "reviews", ...(role === "independent" ? ["independent"] : []), `round-${String(round).padStart(2, "0")}.json`);
  mkdirSync(dirname(file), { recursive: true });
  const card = scorecard(root, round, role);
  writeFileSync(file, `${JSON.stringify(card, null, 2)}\n`);
  return card;
}
function writeYaml(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof data === "string" ? data : stringify(data));
  return file;
}
const writeEditors = (root, list) => writeYaml(join(root, "governance", "editors.yaml"), list);
const writeRuling = (root, name, data) => writeYaml(join(root, "records", "rulings", `${name}.yaml`), data);

// A content root holding the fixture Note, its author rounds and an editors file.
function setup({ rounds = 1, editors = EDITORS } = {}) {
  const root = scratch();
  cpSync(fixture, root, { recursive: true });
  for (let r = 1; r <= rounds; r++) writeScorecard(root, r);
  if (editors) writeEditors(root, editors);
  return root;
}
const checkAt = (root, i, round = 1) =>
  JSON.parse(readFileSync(join(dirOf(root), "reviews", `round-${String(round).padStart(2, "0")}.json`), "utf8")).combined.checks[i].id;
const firstCheck = (root, round = 1) => checkAt(root, 0, round);

// A valid bound ruling on round `round` of the author scorecards.
function bound(root, over = {}, round = 1) {
  const card = JSON.parse(readFileSync(join(dirOf(root), "reviews", `round-${String(round).padStart(2, "0")}.json`), "utf8"));
  return {
    contribution: ID, scorecard: `reviews/round-${String(round).padStart(2, "0")}.json`, fingerprint: card.fingerprint,
    role: "author", round, item: card.combined.checks[0].id, trigger: "appeal", decision: "pass",
    reason: REASON, editor: { ...PERSON }, date: "2026-12-10", ...over
  };
}
const misconduct = (over = {}) => ({
  contribution: ID, item: "contribution", trigger: "misconduct", decision: "fail", sanction: "remove-stars",
  reason: "The evidence log was written after the scorecard and does not match the session.", editor: { ...PERSON }, date: "2026-12-10", ...over
});

const records = (root, governanceDir = join(root, "governance")) => check(loadContent(root), { governance: loadGovernance(governanceDir) });
const messages = (findings) => findings.map((f) => f.message).join(" | ");
function assertShape(findings) {
  for (const f of findings) {
    assert.equal(f.rule, "records");
    assert.ok(typeof f.file === "string" && f.file.length > 0);
    assert.ok(typeof f.message === "string" && f.message.length > 0);
    assert.ok(typeof f.fix === "string" && f.fix.length > 0, `${f.message} has no fix`);
  }
}

test("the rule owns no configured check and is registered before the scorecard rule", () => {
  assert.deepEqual(CHECKS, []);
  assert.ok(RULES.includes(recordsRule));
  assert.ok(RULES.indexOf(recordsRule) < RULES.indexOf(scorecardRule));
});

test("loadContent reads the editors file and every ruling with its seq", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root));
  writeRuling(root, `${ID}--1`, bound(root));
  const content = loadContent(root);
  assert.deepEqual(content.editors, EDITORS);
  assert.deepEqual(content.rulings.map((r) => r.seq).sort(), [1, 1]);
  assert.equal(content.rulings[0].data.contribution, ID);
});

test("the editors file lists the two founding editors (owner decision 43), one of them the labelled AI stand-in", () => {
  const repoContent = fileURLToPath(new URL("../..", import.meta.url));
  const founding = [
    { handle: "nick-nguyen-ai", name: "Nick", kind: "person", since: "2026-12-09" },
    { handle: "a4e--ai-editor", name: "AI stand-in for the second editor: a Claude Opus subagent, not a person (owner decision 22)", kind: "ai-stand-in", since: "2026-12-09" },
  ];
  assert.deepEqual(loadContent(repoContent).editors, founding);
  assert.deepEqual(loadGovernance(join(repoContent, "governance")).editors, founding);
});

test("a valid ruling gives no finding", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root));
  assert.deepEqual(records(root), []);
});

test("a ruling by the AI stand-in a4e--ai-editor, kind ai-stand-in, is valid", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { editor: { ...AI } }));
  assert.deepEqual(records(root), []);
});

test("a ruling on a dimension minimum of a Technical report scorecard is valid", () => {
  const root = setup();
  const file = join(dirOf(root), "reviews", "round-01.json");
  const card = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, `${JSON.stringify({ ...card, type: "technical-report" }, null, 2)}\n`);
  writeRuling(root, `${ID}--001`, bound(root, { item: "soundness" }));
  assert.deepEqual(records(root), []);
});

test("a ruling on a dimension of a Note or Tutorial scorecard is rejected, since its dimensions never block", () => {
  for (const type of ["note", "tutorial"]) {
    const root = setup();
    const file = join(dirOf(root), "reviews", "round-01.json");
    const card = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, `${JSON.stringify({ ...card, type }, null, 2)}\n`);
    writeRuling(root, `${ID}--001`, bound(root, { item: "soundness" }));
    const f = records(root);
    assert.equal(f.length, 1, messages(f));
    assert.match(f[0].message, new RegExp(`the ruling's item "soundness" is a dimension, but reviews/round-01\\.json is a ${type} scorecard, whose dimensions are published and never block, so a ruling on one changes nothing`));
    assert.match(f[0].fix, /name a check id listed in reviews\/round-01\.json under combined\.checks; only a Technical report's dimensions can be ruled on/);
    assertShape(f);
  }
});

test("a ruling by an editor whose membership ended before its date is rejected", () => {
  const root = setup({ editors: [{ ...PERSON, since: "2026-12-01", until: "2026-12-09" }] });
  writeRuling(root, `${ID}--001`, bound(root, { date: "2026-12-10" }));
  const f = records(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /"ed-person" is not an editor on 2026-12-10/);
  assertShape(f);
});

test("a ruling dated inside a past membership stays valid after the editor's until date", () => {
  const root = setup({ editors: [{ ...PERSON, since: "2026-12-01", until: "2026-12-10" }] });
  writeRuling(root, `${ID}--001`, bound(root, { date: "2026-12-10" }));
  assert.deepEqual(records(root), []);
});

test("a ruling dated before the editor's membership began is rejected", () => {
  const root = setup({ editors: [{ ...PERSON, since: "2026-12-11" }] });
  writeRuling(root, `${ID}--001`, bound(root, { date: "2026-12-10" }));
  assert.match(messages(records(root)), /"ed-person" is not an editor on 2026-12-10/);
});

test("a ruling whose editor kind differs from the editors file is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { editor: { ...AI, kind: "person" } }));
  const f = records(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /kind person, but the editors file lists "a4e--ai-editor" as ai-stand-in/);
  assertShape(f);
});

test("a ruling by someone not in the editors file is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { editor: { handle: "stranger", name: "S", kind: "person" } }));
  assert.match(messages(records(root)), /"stranger" is not an editor on 2026-12-10/);
});

test("with no editors file every ruling is rejected", () => {
  const root = setup({ editors: null });
  writeRuling(root, `${ID}--001`, bound(root));
  assert.match(messages(records(root)), /"ed-person" is not an editor/);
});

test("contradictory active rulings are rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { decision: "pass" }));
  writeRuling(root, `${ID}--002`, bound(root, { decision: "fail" }));
  const f = records(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /scorecard-note--001 and scorecard-note--002 are both active/);
  assert.match(f[0].file, /scorecard-note--002\.yaml$/);
  assertShape(f);
});

test("a later ruling naming supersedes replaces the earlier", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { decision: "fail" }));
  writeRuling(root, `${ID}--002`, bound(root, { decision: "pass", supersedes: `${ID}--001` }));
  assert.deepEqual(records(root), []);
});

test("a ruling superseding a later seq is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { supersedes: `${ID}--002` }));
  writeRuling(root, `${ID}--002`, bound(root));
  const f = records(root);
  assert.match(messages(f), /supersedes scorecard-note--002, whose seq is not lower than its own/);
  assertShape(f);
});

test("a ruling superseding itself is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { supersedes: `${ID}--001` }));
  const f = records(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /supersedes itself/);
  assertShape(f);
});

test("a two-ruling supersession cycle is rejected and neither disappears silently", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { supersedes: `${ID}--002` }));
  writeRuling(root, `${ID}--002`, bound(root, { supersedes: `${ID}--001` }));
  const f = records(root);
  const cycle = f.filter((x) => /supersession cycle/.test(x.message));
  assert.equal(cycle.length, 2, messages(f));
  assert.deepEqual(cycle.map((x) => x.file.replace(/^.*[\\/]/, "")).sort(), [`${ID}--001.yaml`, `${ID}--002.yaml`]);
  for (const x of cycle) assert.match(x.message, /scorecard-note--001 -> scorecard-note--002 -> scorecard-note--001/);
  assertShape(f);
});

test("a ruling superseding a missing ruling, or one with another binding, is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { item: checkAt(root, 1) }));
  writeRuling(root, `${ID}--002`, bound(root, { supersedes: `${ID}--001` }));
  writeRuling(root, `${ID}--003`, bound(root, { item: checkAt(root, 2), supersedes: `${ID}--000` }));
  const text = messages(records(root));
  assert.match(text, new RegExp(`supersedes scorecard-note--001, which binds .*${checkAt(root, 1)}.*, not .*`));
  assert.match(text, /supersedes scorecard-note--000, which does not exist/);
});

test("a ruling whose fingerprint differs from its scorecard is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { fingerprint: `v1:${"0".repeat(64)}` }));
  const f = records(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /fingerprint .* differs from the scorecard's/);
  assertShape(f);
});

test("a ruling whose role or round differs from its scorecard is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { role: "independent", round: 2 }));
  const text = messages(records(root));
  assert.match(text, /role independent differs from the scorecard's author/);
  assert.match(text, /round 2 differs from the scorecard's round 1/);
});

test("a ruling naming a scorecard that is not in the contribution is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { scorecard: "reviews/round-04.json" }));
  assert.match(messages(records(root)), /names the scorecard reviews\/round-04\.json, which is not in the contribution "scorecard-note"/);
});

test("a ruling on a contribution that does not exist is rejected", () => {
  const root = setup();
  writeRuling(root, "no-such-note--001", bound(root, { contribution: "no-such-note" }));
  const f = records(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /contribution "no-such-note", which does not exist/);
  assertShape(f);
});

test("a ruling whose item is neither a check of the scorecard nor a dimension is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { item: "T4" }));
  writeRuling(root, `${ID}--002`, bound(root, { item: "authors" }));
  const f = records(root);
  assert.equal(f.length, 2, messages(f));
  assert.match(messages(f), /item "T4" is neither a check in the scorecard's combined checks nor a dimension/);
  assert.match(messages(f), /item "authors" is neither/);
});

test("an update ruling takes item type or authors, and nothing else", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { trigger: "update", item: "type" }));
  writeRuling(root, `${ID}--002`, bound(root, { trigger: "update", item: "authors" }));
  assert.deepEqual(records(root), []);
  writeRuling(root, `${ID}--003`, bound(root, { trigger: "update", item: firstCheck(root) }));
  assert.match(messages(records(root)), /an update ruling's item is type or authors/);
});

test("an editor ruling on their own work is rejected", () => {
  const root = setup({ editors: [{ handle: "sam-w", name: "Sam", kind: "person", since: "2026-12-01" }] });
  writeRuling(root, `${ID}--001`, bound(root, { editor: { handle: "Sam-W", name: "Sam", kind: "person" } }));
  writeRuling(root, `${ID}--002`, bound(root, { item: checkAt(root, 1), editor: { handle: "sam-w", name: "Sam", kind: "person" } }));
  const f = records(root);
  assert.match(messages(f), /"sam-w" is an author of "scorecard-note"/);
  assert.equal(f.filter((x) => /is an author of/.test(x.message)).length, 2, messages(f));
  assertShape(f);
});

test("a discrepancy ruling without reported_by is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, {
    trigger: "discrepancy", discrepancy: `content/records/discrepancies/${ID}--rae-k--1.yaml`, confirms_discrepancy: true
  }));
  assert.match(messages(records(root)), /a discrepancy ruling needs reported_by/);
});

test("a complete discrepancy ruling does not validate in Stage 3: the discrepancy file it names cannot exist", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, {
    trigger: "discrepancy", reported_by: "rae-k", discrepancy: `content/records/discrepancies/${ID}--rae-k--1.yaml`, confirms_discrepancy: true
  }));
  const f = records(root);
  assert.equal(f.length, 1, messages(f));
  assert.match(f[0].message, /names the discrepancy content\/records\/discrepancies\/scorecard-note--rae-k--1\.yaml, which does not exist/);
  assertShape(f);
  // A discrepancy file put there is refused in its own right, so the pair still fails.
  writeYaml(join(root, "records", "discrepancies", `${ID}--rae-k--1.yaml`), { contribution: ID });
  const g = records(root);
  assert.equal(g.length, 1, messages(g));
  assert.equal(g[0].message, STAGE_5);
});

test("a discrepancy path that leaves the discrepancies folder fails the schema", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, {
    trigger: "discrepancy", reported_by: "rae-k", discrepancy: `content/records/discrepancies/../rulings/${ID}--001.yaml`, confirms_discrepancy: true
  }));
  assert.match(messages(records(root)), /the ruling is not valid: \/discrepancy must match pattern/);
});

test("a contribution-level misconduct ruling with no scorecard is valid", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, misconduct());
  assert.deepEqual(records(root), []);
});

test("a misconduct ruling that names a scorecard fails the schema", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, misconduct({ scorecard: "reviews/round-01.json" }));
  const f = records(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /the ruling is not valid: \/scorecard boolean schema is false/);
  assertShape(f);
});

test("a bound appeal ruling without a scorecard fails the schema", () => {
  const root = setup();
  const data = bound(root);
  delete data.scorecard;
  writeRuling(root, `${ID}--001`, data);
  const f = records(root);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /the ruling is not valid: .*must have required property 'scorecard'/);
  assertShape(f);
});

test("a reason shorter than 30 characters fails the schema", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { reason: "Too short." }));
  assert.match(messages(records(root)), /\/reason must NOT have fewer than 30 characters/);
});

test("seq is unrelated to round: file --001 for round 3 is valid", () => {
  const root = setup({ rounds: 3 });
  writeRuling(root, `${ID}--001`, bound(root, {}, 3));
  assert.deepEqual(records(root), []);
});

test("rulings on the author round and the independent round of one version are two bindings", () => {
  const root = setup();
  writeScorecard(root, 1, "independent");
  const author = bound(root);
  writeRuling(root, `${ID}--001`, author);
  writeRuling(root, `${ID}--002`, { ...author, scorecard: "reviews/independent/round-01.json", role: "independent" });
  assert.deepEqual(records(root), []);
});

test("a duplicate seq is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root));
  writeRuling(root, `${ID}--1`, bound(root, { item: checkAt(root, 1) }));
  const f = records(root);
  assert.match(messages(f), /seq 1 is used by more than one ruling on "scorecard-note"/);
  assert.match(messages(f), /the file name scorecard-note--1\.yaml is not <contribution>--<seq>\.yaml/);
  assertShape(f);
});

test("a ruling file named for another contribution, or not named as a ruling, is rejected", () => {
  const root = setup();
  writeRuling(root, "other-note--001", bound(root));
  writeYaml(join(root, "records", "rulings", `${ID}--002.yml`), stringify(bound(root, { item: checkAt(root, 1) })));
  writeYaml(join(root, "records", "rulings", "nested", `${ID}--003.yaml`), stringify(bound(root, { item: checkAt(root, 2) })));
  const text = messages(records(root));
  assert.match(text, /the file name other-note--001\.yaml is not <contribution>--<seq>\.yaml for the contribution "scorecard-note" it names/);
  assert.match(text, /rulings\/scorecard-note--002\.yml is not a ruling file/);
  assert.match(text, /rulings\/nested\/scorecard-note--003\.yaml is not a ruling file/);
});

test("any file under records/ outside rulings/ is refused until Stage 5", () => {
  const root = setup();
  writeYaml(join(root, "records", "verifications", `${ID}--rae-k--1.yaml`), { contribution: ID });
  writeYaml(join(root, "records", "notes.txt"), "hello\n");
  const f = records(root);
  assert.equal(f.length, 2);
  for (const x of f) {
    assert.equal(x.message, STAGE_5);
    assert.match(x.fix, /remove/);
  }
  assertShape(f);
});

test("the content tree's own editors file is checked against the editors schema", () => {
  const root = setup({ editors: [{ handle: "ed-person", name: "Ed Person", since: "2026-12-01" }, { ...PERSON, since: "2026-12-05", until: "2026-12-01" }] });
  const f = records(root);
  assert.match(messages(f), /the editors file is not valid: \/0 must have required property 'kind'/);
  assert.match(messages(f), /entry 2 \("ed-person"\) ends on 2026-12-01, before it begins on 2026-12-05/);
  assertShape(f);
});

test("an invalid editors file the checks read gives a finding and no editor", () => {
  const root = setup();
  const trusted = scratch();
  writeEditors(trusted, [{ handle: "ed-person", name: "Ed Person", since: "2026-12-01" }]);
  writeRuling(root, `${ID}--001`, bound(root));
  const text = messages(check(loadContent(root), { governance: loadGovernance(join(trusted, "governance")) }));
  assert.match(text, /the editors file the checks read is not valid/);
  assert.match(text, /"ed-person" is not an editor on 2026-12-10/);
});

// A folder link: a junction on Windows (no privilege needed), a symbolic link elsewhere. Skipped with
// the reason where the system refuses, as the other link tests do.
function linkFolder(t, target, path) {
  try {
    symlinkSync(target, path, "junction");
    return true;
  } catch (err) {
    if (err.code !== "EPERM" && err.code !== "EACCES") throw err;
    t.skip(`cannot create a folder link here (${err.code})`);
    return false;
  }
}

test("a linked content/records folder is reported and not followed", (t) => {
  const root = setup();
  const outside = scratch();
  writeRuling(outside, `${ID}--001`, bound(root, { editor: { handle: "stranger", name: "S", kind: "person" } }));
  if (!linkFolder(t, join(outside, "records"), join(root, "records"))) return;
  assert.deepEqual(loadContent(root).rulings, []);
  const f = records(root);
  assert.equal(f.length, 1, messages(f));
  assert.match(f[0].message, /content\/records is a symbolic link or not a folder/);
  assertShape(f);
});

test("a linked records/rulings folder is reported and not followed", (t) => {
  const root = setup();
  const outside = scratch();
  writeRuling(outside, `${ID}--001`, bound(root, { editor: { handle: "stranger", name: "S", kind: "person" } }));
  mkdirSync(join(root, "records"));
  if (!linkFolder(t, join(outside, "records", "rulings"), join(root, "records", "rulings"))) return;
  assert.deepEqual(loadContent(root).rulings, []);
  const f = records(root);
  assert.equal(f.length, 1, messages(f));
  assert.match(f[0].message, /records\/rulings is a symbolic link/);
  assertShape(f);
});

test("a linked records/discrepancies folder is reported, and a discrepancy behind it does not count", (t) => {
  const root = setup();
  const outside = scratch();
  writeYaml(join(outside, `${ID}--rae-k--1.yaml`), { contribution: ID });
  writeRuling(root, `${ID}--001`, bound(root, {
    trigger: "discrepancy", reported_by: "rae-k", discrepancy: `content/records/discrepancies/${ID}--rae-k--1.yaml`, confirms_discrepancy: true
  }));
  if (!linkFolder(t, outside, join(root, "records", "discrepancies"))) return;
  const f = records(root);
  assert.equal(f.length, 2, messages(f));
  assert.match(messages(f), /records\/discrepancies is a symbolic link/);
  assert.match(messages(f), /names the discrepancy .*, which does not exist/);
  assertShape(f);
});

test("a ruling dated after today is rejected", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { date: "2026-12-10" }));
  const governance = loadGovernance(join(root, "governance"));
  const f = check(loadContent(root), { governance, today: "2026-12-09" });
  assert.equal(f.length, 1, messages(f));
  assert.match(f[0].message, /the ruling is dated 2026-12-10, after today \(2026-12-09\)/);
  assertShape(f);
  assert.deepEqual(check(loadContent(root), { governance, today: "2026-12-10" }), []);
});

test("an editor's handle is matched without case", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { editor: { ...PERSON, handle: "Ed-Person" } }));
  assert.deepEqual(records(root), []);
});

test("a duplicate seq is rejected when the names are canonical but one names another contribution", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root));
  writeRuling(root, "other-note--001", bound(root, { item: checkAt(root, 1) }));
  const f = records(root);
  assert.match(messages(f), /the file name other-note--001\.yaml is not <contribution>--<seq>\.yaml for the contribution "scorecard-note" it names/);
  const dup = f.filter((x) => /seq 1 is used by more than one ruling on "scorecard-note"/.test(x.message));
  assert.equal(dup.length, 1, messages(f));
  assert.match(dup[0].message, /other-note--001\.yaml, scorecard-note--001\.yaml/);
  assertShape(f);
});

// ---- through the runner and the command line ----------------------------------------------------

async function cli(argv) {
  let out = "";
  let err = "";
  const code = await main(["--standard", STANDARD_DIR, "--today", "2026-12-10", ...argv], { stdout: { write: (s) => (out += s) }, stderr: { write: (s) => (err += s) } });
  return { code, out, err };
}
const recordFindings = (r) => JSON.parse(r.out).findings.filter((f) => f.rule === "records");

test("through runValidation, a ruling by a non-editor gives one finding with a fix", () => {
  const root = setup();
  writeRuling(root, `${ID}--001`, bound(root, { editor: { handle: "stranger", name: "S", kind: "person" } }));
  const f = runValidation(root, { standardDir: STANDARD_DIR, today: "2026-12-10" });
  assert.equal(f.length, 1, messages(f));
  assert.equal(f[0].rule, "records");
  assert.match(f[0].message, /"stranger" is not an editor/);
  assert.ok(f[0].fix.length > 0);
});

test("an editor added in the pull request's own editors.yaml is not an editor in CI", async () => {
  const pr = setup({ editors: EDITORS });
  writeRuling(pr, `${ID}--001`, bound(pr));
  const base = scratch();
  writeEditors(base, [{ ...AI, since: "2026-12-01" }]);

  // CI: main's content is the base, and no --governance flag is passed.
  const ci = await cli(["--root", pr, "--base-root", base, "--json"]);
  assert.equal(ci.code, 1);
  const f = recordFindings(ci);
  assert.equal(f.length, 1);
  assert.match(f[0].message, /"ed-person" is not an editor on 2026-12-10/);

  // Locally, with no base, the content tree's own editors file is read.
  assert.deepEqual(recordFindings(await cli(["--root", pr, "--json"])), []);
  // An explicit --governance wins over the base.
  assert.deepEqual(recordFindings(await cli(["--root", pr, "--base-root", base, "--governance", join(pr, "governance"), "--json"])), []);
});

test("with --base-root and no governance folder on the base, no one is an editor", async () => {
  const pr = setup();
  writeRuling(pr, `${ID}--001`, bound(pr));
  const base = scratch();
  const r = await cli(["--root", pr, "--base-root", base, "--json"]);
  assert.equal(r.code, 1);
  assert.match(recordFindings(r)[0].message, /"ed-person" is not an editor/);
});

test("--governance naming a missing folder exits 2", async () => {
  const pr = setup();
  const r = await cli(["--root", pr, "--governance", join(pr, "no-such-folder")]);
  assert.equal(r.code, 2);
  assert.match(r.err, /--governance/);
});

test("a ruling committed with the contribution and the scorecard it binds, in one pull request, validates", async () => {
  const pr = setup();
  writeRuling(pr, `${ID}--001`, bound(pr));
  const base = scratch();
  writeEditors(base, EDITORS);
  const changed = join(scratch(), "changed.txt");
  writeFileSync(changed, [
    `content/contributions/${ID}/index.md`,
    `content/contributions/${ID}/evidence/claims.yaml`,
    `content/contributions/${ID}/evidence/session-log.txt`,
    `content/contributions/${ID}/reviews/round-01.json`,
    `content/records/rulings/${ID}--001.yaml`
  ].join("\n"));
  const r = await cli(["--root", pr, "--base-root", base, "--changed-files", changed, "--json"]);
  assert.deepEqual(JSON.parse(r.out).findings, []);
  assert.equal(r.code, 0);
});

// Scoped as CI runs it (--changed-files), a records finding still fails the gate, so such a pull request
// cannot reach automatic merge.
function scopedPair() {
  const pr = setup();
  const base = scratch();
  cpSync(pr, base, { recursive: true });
  return { pr, base };
}
async function scoped(pr, base, paths) {
  const changed = join(scratch(), "changed.txt");
  writeFileSync(changed, paths.join("\n"));
  return cli(["--root", pr, "--base-root", base, "--changed-files", changed, "--json"]);
}

test("scoped as in CI, a ruling by a non-editor fails the gate", async () => {
  const { pr, base } = scopedPair();
  writeRuling(pr, `${ID}--001`, bound(pr, { editor: { handle: "stranger", name: "S", kind: "person" } }));
  const r = await scoped(pr, base, [`content/records/rulings/${ID}--001.yaml`]);
  assert.equal(r.code, 1);
  const { findings } = JSON.parse(r.out);
  assert.equal(findings.length, 1, JSON.stringify(findings));
  assert.equal(findings[0].rule, "records");
  assert.match(findings[0].message, /"stranger" is not an editor/);
});

test("scoped as in CI, a verification file fails the gate until Stage 5", async () => {
  const { pr, base } = scopedPair();
  writeYaml(join(pr, "records", "verifications", `${ID}--rae-k--1.yaml`), { contribution: ID });
  const r = await scoped(pr, base, [`content/records/verifications/${ID}--rae-k--1.yaml`]);
  assert.equal(r.code, 1);
  const { findings } = JSON.parse(r.out);
  assert.equal(findings.length, 1, JSON.stringify(findings));
  assert.equal(findings[0].message, STAGE_5);
});
