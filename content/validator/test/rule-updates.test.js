import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { check, CHECKS, KIND } from "../src/rules/updates.js";
import * as updatesRule from "../src/rules/updates.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContent } from "../src/load.js";
import { combine } from "../src/combine.js";
import { fingerprint, manifest } from "../src/fingerprint.js";
import { applicableChecks, loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

// Updates (spec 5.6, 6.6, 6.8; O4, M31, M38, N59). Every scorecard and ruling here is generated from the real
// functions and the shipped standard, from a copy of the scorecard fixture: one Note, "scorecard-note", by sam-w.
const fixture = fileURLToPath(new URL("./fixtures/scorecard-root/", import.meta.url));
const standard = loadStandard(STANDARD_DIR);
const ID = "scorecard-note";
const OTHER = "other-note";
const DIMS = ["soundness", "evidence", "clarity", "usefulness"];
const TODAY = "2026-12-10";
const EDITOR = { handle: "ed-person", name: "Ed Person", kind: "person" };
const REASON = "The editor checked the new version and explains the update ruling here.";
const scope = (...changed) => ({ changed: new Set(changed), records: new Set() });

const tmps = [];
function copyRoot() {
  const root = mkdtempSync(join(tmpdir(), "a4e-updates-"));
  tmps.push(root);
  cpSync(fixture, root, { recursive: true });
  return root;
}
test.after(() => tmps.forEach((t) => rmSync(t, { recursive: true, force: true })));

const dirOf = (root, id = ID) => join(root, "contributions", id);
const indexOf = (root, id = ID) => join(dirOf(root, id), "index.md");
// Edits the contribution's index.md with a string replacement that must apply.
function edit(root, from, to, id = ID) {
  const text = readFileSync(indexOf(root, id), "utf8");
  assert.ok(text.includes(from), `index.md of ${id} has ${from}`);
  writeFileSync(indexOf(root, id), text.replace(from, to));
}
const AUTHOR = "  - name: Sam\n    handle: sam-w\n    team: Model Validation\n";
const SECOND = "  - name: Jo\n    handle: jo-k\n";

const answer = (id) => ({ id, interpretation: "How this check reads here", expects: "what it expects", shows: "what it shows", pass: true, evidence: ["index.md:1"] });
// A passing author scorecard for the folder as it is now.
function writeScorecard(root, round = 1) {
  const dir = dirOf(root);
  const fm = loadContent(root).contributions.find((c) => c.dirName === ID).frontmatter;
  const applicable = applicableChecks(standard, fm);
  const reviewers = [{
    n: 1,
    checks: applicable.filter((c) => c.kind !== "script").map((c) => answer(c.id)),
    dimensions: Object.fromEntries(DIMS.map((d) => [d, { score: 3, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
    summary: "summary"
  }];
  const result = combine(standard.types[fm.type], applicable, reviewers);
  const card = {
    schema: "a4e/scorecard@1", contribution: ID, type: fm.type, round,
    fingerprint: fingerprint(dir), manifest: manifest(dir), standard_sha256: standard.sha256,
    criteria_version: standard.version.criteria_version,
    reviewer_version: { requested_model_id: standard.version.model_id, prompt_sha256: standard.promptSha256, claude_code_version: "2.1.0" },
    run_by: { handle: "sam-w", role: "author" }, session: `session-${round}`, isolation: "read-only subagent in a temporary copy", created: "2026-12-03T10:00:00Z",
    ...(round >= 2 ? { previous_round: { round: round - 1, failed: [], diff: "available" } } : {}),
    calibration: false, reviewers, combined: { checks: result.checks, dimensions: result.dimensions }, failed: result.failed, decision: result.decision
  };
  const file = join(dir, "reviews", `round-${String(round).padStart(2, "0")}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(card, null, 2)}\n`);
  return card;
}
function writeYaml(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, stringify(data));
  return file;
}
const EDITOR_TWO = { handle: "ed-two", name: "Ed Two", kind: "person" };
const writeEditors = (root) => writeYaml(join(root, "governance", "editors.yaml"), [{ ...EDITOR, since: "2026-12-01" }, { ...EDITOR_TWO, since: "2026-12-01" }]);
// A valid bound update ruling on an author round, as an editor writes it: fingerprint, role and round copied from the scorecard.
function ruling(root, seq, { round = 1, ...over } = {}) {
  const card = JSON.parse(readFileSync(join(dirOf(root), "reviews", `round-${String(round).padStart(2, "0")}.json`), "utf8"));
  const data = {
    contribution: ID, scorecard: `reviews/round-${String(round).padStart(2, "0")}.json`, fingerprint: card.fingerprint, role: "author", round,
    item: "type", trigger: "update", decision: "pass", reason: REASON, editor: { ...EDITOR }, date: TODAY, ...over
  };
  return writeYaml(join(root, "records", "rulings", `${ID}--${String(seq).padStart(3, "0")}.yaml`), data);
}

// main and a pull request: `pr` holds a passing round 1 for its content; `base` is a copy of `pr` made before
// `changeBase` edits it, with main's editors. Changing the base, not the pull request, keeps every other rule quiet.
function baseAndPr(changeBase = () => {}) {
  const pr = copyRoot();
  writeScorecard(pr);
  const base = mkdtempSync(join(tmpdir(), "a4e-updates-base-"));
  tmps.push(base);
  cpSync(pr, base, { recursive: true });
  writeEditors(base);
  changeBase(base);
  return { base, pr };
}
// Every rule, as CI runs them: a scope naming the contribution, main as the base, main's editors.
const gate = (pr, base, extra = {}) => runValidation(pr, { standardDir: STANDARD_DIR, today: TODAY, scope: scope(ID), baseRoot: base, ...extra });
// The updates rule alone, as the runner calls it with a scope: only the changed contributions, and all of them in ctx.
function rule(pr, base, s = scope(ID)) {
  const content = loadContent(pr);
  const ctx = { standard, scope: s, today: TODAY, baseContent: loadContent(base), allContributions: content.contributions, contributionDir: null };
  return check({ ...content, contributions: content.contributions.filter((c) => s.changed.has(c.dirName)) }, ctx);
}
const messages = (findings) => findings.map((f) => f.message).join(" | ");
function assertShape(findings) {
  for (const f of findings) {
    assert.equal(f.rule, "updates");
    assert.ok(typeof f.message === "string" && f.message.length > 0);
    assert.ok(typeof f.fix === "string" && f.fix.length > 0, `${f.message} has no fix`);
    assert.ok(!f.message.includes("\u2014") && !f.fix.includes("\u2014"));
  }
}

test("the updates rule is a registered publication rule that owns no check id", () => {
  assert.ok(RULES.includes(updatesRule));
  assert.equal(KIND, "publication");
  assert.deepEqual(CHECKS, []);
});

test("a type change without an update ruling fails", () => {
  const { base, pr } = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  const findings = rule(pr, base);
  assertShape(findings);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /type.*tutorial.*note.*no.*update ruling/);
  assert.match(findings[0].fix, /trigger: update/);
  assert.match(findings[0].fix, /item: type/);
  assert.match(findings[0].fix, /content\/records\/rulings\//);
  assert.match(findings[0].fix, /not an author/);
  assert.match(findings[0].fix, /revert/);
});

test("through runValidation with a scope, a type change without an update ruling gives one finding with a fix", () => {
  const { base, pr } = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  const findings = gate(pr, base);
  assert.deepEqual(findings.map((f) => f.rule), ["updates"]);
  assertShape(findings);
  assert.equal(findings[0].file, indexOf(pr));
  // Without the change, the same gate is clean.
  const same = baseAndPr();
  assert.deepEqual(gate(same.pr, same.base), []);
});

test("a type change with a bound passing update ruling passes", () => {
  const { base, pr } = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  ruling(pr, 1);
  assert.deepEqual(gate(pr, base), []);
});

test("a type change with a bound fail update ruling fails", () => {
  const { base, pr } = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  ruling(pr, 1, { decision: "fail" });
  const findings = gate(pr, base);
  assert.deepEqual(findings.map((f) => f.rule), ["updates"]);
  assertShape(findings);
  assert.match(findings[0].message, /scorecard-note--001.*fail/);
  assert.match(findings[0].fix, /supersedes/);
});

test("a pass update ruling superseded by a fail one does not authorise the change", () => {
  const { base, pr } = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  ruling(pr, 1);
  ruling(pr, 2, { decision: "fail", supersedes: `${ID}--001` });
  const findings = gate(pr, base);
  assert.deepEqual(findings.map((f) => f.rule), ["updates"]);
  assert.match(findings[0].message, /scorecard-note--002.*fail/);
  // The other way round: a pass superseding a fail authorises it.
  const again = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  ruling(again.pr, 1, { decision: "fail" });
  ruling(again.pr, 2, { supersedes: `${ID}--001` });
  assert.deepEqual(gate(again.pr, again.base), []);
});

test("an update ruling for another item, trigger or fingerprint does not authorise a type change", () => {
  const authors = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  ruling(authors.pr, 1, { item: "authors" });
  assert.match(messages(rule(authors.pr, authors.base)), /no.*update ruling/);
  // A passing appeal on a check is not an update ruling.
  const appeal = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  ruling(appeal.pr, 1, { item: "N2", trigger: "appeal" });
  assert.match(messages(rule(appeal.pr, appeal.base)), /no.*update ruling/);
  // A ruling on round 1, after the content changed and round 2 was added, is for an older version.
  const older = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  ruling(older.pr, 1);
  edit(older.pr, "## Context\n", "## Context\n\nA sentence added for the new version.\n");
  writeScorecard(older.pr, 2);
  const findings = rule(older.pr, older.base);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /scorecard-note--001.*another version/);
  ruling(older.pr, 2, { round: 2 });
  assert.deepEqual(rule(older.pr, older.base), []);
});

test("an authorship change without a ruling fails", () => {
  const { base, pr } = baseAndPr((b) => edit(b, AUTHOR, AUTHOR + SECOND));
  const findings = gate(pr, base);
  assert.deepEqual(findings.map((f) => f.rule), ["updates"]);
  assertShape(findings);
  assert.match(findings[0].message, /author.*jo-k.*no.*update ruling/);
  assert.match(findings[0].fix, /item: authors/);
  ruling(pr, 1, { item: "authors" });
  assert.deepEqual(gate(pr, base), []);
});

test("an added author is an authorship change; reordering, renaming or a handle's case is not", () => {
  // The base has one author; the pull request adds a second one and is reviewed again.
  const added = baseAndPr();
  edit(added.pr, AUTHOR, AUTHOR + SECOND);
  rmSync(join(dirOf(added.pr), "reviews"), { recursive: true });
  writeScorecard(added.pr);
  assert.match(messages(rule(added.pr, added.base)), /author.*jo-k/);

  // The base lists jo-k first and sam-w as SAM-W under another name; the pull request lists sam-w first.
  const same = baseAndPr((b) => edit(b, AUTHOR, `${SECOND}  - name: Samuel\n    handle: SAM-W\n`));
  edit(same.pr, AUTHOR, AUTHOR + SECOND);
  rmSync(join(dirOf(same.pr), "reviews"), { recursive: true });
  writeScorecard(same.pr);
  assert.deepEqual(rule(same.pr, same.base), []);
});

test("a type change and an authorship change need one ruling each", () => {
  const { base, pr } = baseAndPr((b) => {
    edit(b, "type: note", "type: tutorial");
    edit(b, AUTHOR, AUTHOR + SECOND);
  });
  assert.equal(rule(pr, base).length, 2);
  ruling(pr, 1);
  const left = rule(pr, base);
  assert.equal(left.length, 1);
  assert.match(left[0].message, /author/);
});

test("adding evidence and a new passing round passes", () => {
  const { base, pr } = baseAndPr();
  writeFileSync(join(dirOf(pr), "evidence", "session-log-2.txt"), "A second saved session log.\n");
  edit(pr, "## Context\n", "## Context\n\nA second session log was saved as well.\n");
  writeScorecard(pr, 2);
  assert.deepEqual(gate(pr, base), []);
});

test("superseded_by naming a missing id fails", () => {
  const { base, pr } = baseAndPr();
  edit(pr, "lifecycle: published", "lifecycle: superseded\nsuperseded_by: missing-note");
  const findings = rule(pr, base);
  assertShape(findings);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /superseded_by.*missing-note.*no contribution/);
  assert.match(findings[0].fix, /existing contribution/);
});

test("superseded_by naming the contribution itself fails", () => {
  const { base, pr } = baseAndPr();
  edit(pr, "lifecycle: published", `lifecycle: superseded\nsuperseded_by: ${ID}`);
  assert.match(messages(rule(pr, base)), /superseded_by.*itself/);
});

test("through runValidation, superseded_by naming an unchanged contribution outside the scope passes", () => {
  // main has both contributions; the pull request marks scorecard-note superseded by other-note, which it does not touch.
  const { base, pr } = baseAndPr((b) => {
    cpSync(dirOf(b), dirOf(b, OTHER), { recursive: true });
    rmSync(join(dirOf(b, OTHER), "reviews"), { recursive: true });
    edit(b, `id: ${ID}`, `id: ${OTHER}`, OTHER);
  });
  cpSync(dirOf(base, OTHER), dirOf(pr, OTHER), { recursive: true });
  edit(pr, "lifecycle: published", `lifecycle: superseded\nsuperseded_by: ${OTHER}`);
  writeScorecard(pr, 2);
  assert.deepEqual(gate(pr, base), []);
});

test("a superseded contribution cannot return to published", () => {
  const { base, pr } = baseAndPr((b) => edit(b, "lifecycle: published", `lifecycle: superseded\nsuperseded_by: ${OTHER}`));
  const findings = gate(pr, base);
  assert.deepEqual(findings.map((f) => f.rule), ["updates"]);
  assertShape(findings);
  assert.match(findings[0].message, /superseded on main.*published/);
  assert.match(findings[0].fix, /not allowed/);
});

test("a new contribution (absent from base) is not an update", () => {
  const { base, pr } = baseAndPr((b) => rmSync(dirOf(b), { recursive: true }));
  assert.deepEqual(rule(pr, base), []);
  assert.deepEqual(gate(pr, base), []);
});

test("a new contribution marked superseded with superseded_by naming a missing id fails", () => {
  const { base, pr } = baseAndPr((b) => rmSync(dirOf(b), { recursive: true }));
  edit(pr, "lifecycle: published", "lifecycle: superseded\nsuperseded_by: missing-note");
  const findings = rule(pr, base);
  assertShape(findings);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /superseded_by.*missing-note.*no contribution/);
});

test("a new contribution marked superseded with superseded_by naming an existing contribution passes", () => {
  // main has only other-note; the pull request adds scorecard-note, born superseded by other-note.
  const { base, pr } = baseAndPr((b) => {
    cpSync(dirOf(b), dirOf(b, OTHER), { recursive: true });
    rmSync(join(dirOf(b, OTHER), "reviews"), { recursive: true });
    edit(b, `id: ${ID}`, `id: ${OTHER}`, OTHER);
    rmSync(dirOf(b), { recursive: true });
  });
  cpSync(dirOf(base, OTHER), dirOf(pr, OTHER), { recursive: true });
  edit(pr, "lifecycle: published", `lifecycle: superseded\nsuperseded_by: ${OTHER}`);
  rmSync(join(dirOf(pr), "reviews"), { recursive: true });
  writeScorecard(pr);
  assert.deepEqual(rule(pr, base), []);
  assert.deepEqual(gate(pr, base), []);
});

test("an update whose fingerprint cannot be computed is a finding that names the file to remove", () => {
  const { base, pr } = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  writeFileSync(join(dirOf(pr), "evidence", "tool.exe"), "not allowed\n");
  const findings = rule(pr, base);
  assertShape(findings);
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /update.*type changed.*fingerprint.*cannot be computed.*tool\.exe/);
  assert.equal(findings[0].fix, "remove the file the message names, then review again and ask an editor for the update ruling");
});

// ---- an editor who is an author on main (records rule, fix round 1) ----

const ED_AUTHOR = "  - name: Ed Person\n    handle: ed-person\n";

test("through runValidation, an editor who is an author on main cannot sign the update ruling removing them", () => {
  // main lists sam-w and ed-person; the pull request removes ed-person, who signs the authors ruling.
  const { base, pr } = baseAndPr((b) => edit(b, AUTHOR, AUTHOR + ED_AUTHOR));
  ruling(pr, 1, { item: "authors" });
  const findings = gate(pr, base);
  assert.deepEqual(findings.map((f) => f.rule), ["records"]);
  assert.match(findings[0].message, /editor "ed-person" is an author of "scorecard-note" on main/);
  assert.match(findings[0].fix, /not an author of the contribution, in the pull request or on main/);
  // Signed by another editor, the same removal passes.
  const other = baseAndPr((b) => edit(b, AUTHOR, AUTHOR + ED_AUTHOR));
  ruling(other.pr, 1, { item: "authors", editor: { ...EDITOR_TWO } });
  assert.deepEqual(gate(other.pr, other.base), []);
});

test("through runValidation, an author removed in the same pull request cannot sign an appeal ruling either", () => {
  // Another editor approves the removal of ed-person; ed-person signs an appeal on the same contribution.
  const { base, pr } = baseAndPr((b) => edit(b, AUTHOR, AUTHOR + ED_AUTHOR));
  ruling(pr, 1, { item: "authors", editor: { ...EDITOR_TWO } });
  ruling(pr, 2, { item: "N2", trigger: "appeal" });
  const findings = gate(pr, base);
  assert.deepEqual(findings.map((f) => f.rule), ["records"]);
  assert.match(findings[0].file, /scorecard-note--002\.yaml$/);
  assert.match(findings[0].message, /editor "ed-person" is an author of "scorecard-note" on main/);
});

test("with scope null, with --contribution, or without a base, the rule reports nothing", () => {
  const { base, pr } = baseAndPr((b) => {
    edit(b, "type: note", "type: tutorial");
    edit(b, "lifecycle: published", `lifecycle: superseded\nsuperseded_by: ${OTHER}`);
  });
  assert.equal(rule(pr, base).length, 2, "the same pull request scoped as in CI");
  const content = loadContent(pr);
  const ctx = { standard, today: TODAY, baseContent: loadContent(base), allContributions: content.contributions, contributionDir: null };
  assert.deepEqual(check(content, { ...ctx, scope: null }), []);
  assert.deepEqual(check(content, { ...ctx, scope: scope(ID), contributionDir: dirOf(pr) }), []);
  assert.deepEqual(check(content, { ...ctx, scope: scope(ID), baseContent: null }), []);
  const ofRule = (findings) => findings.filter((f) => f.rule === "updates");
  assert.deepEqual(ofRule(runValidation(pr, { standardDir: STANDARD_DIR, today: TODAY, baseRoot: base })), []);
  assert.deepEqual(ofRule(runValidation(null, { standardDir: STANDARD_DIR, today: TODAY, scope: scope(ID), baseRoot: base, contributionDir: dirOf(pr) })), []);
});

test("an unchanged contribution outside the scope is not compared", () => {
  const { base, pr } = baseAndPr((b) => edit(b, "type: note", "type: tutorial"));
  assert.deepEqual(rule(pr, base, scope("another-id")), []);
});
