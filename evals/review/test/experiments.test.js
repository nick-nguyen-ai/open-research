// The review-gate comparison's design (Task 65 Step 1, owner decision 23): evals/experiments/ holds the committed copy
// of the work folder's plan.md, the labels.csv the generator writes, and a README naming the plan's sha256. These tests
// read only what git holds (never .a4e/, which git ignores) and call no model: the plan's two commands are run with
// --dry-run against an empty run root, which prints the planned invocations and calls and writes nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadCases } from "../inject.mjs";
import { main as calibrate } from "../calibrate.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const REPO = resolve(HERE, "..", "..");
const EXPERIMENTS = join(REPO, "evals", "experiments");
const PLAN_FILE = join(EXPERIMENTS, "plan.md");
const LABELS_FILE = join(EXPERIMENTS, "labels.csv");
const README_FILE = join(EXPERIMENTS, "README.md");
const PLAN_2_FILE = join(EXPERIMENTS, "plan-2.md");
const { FROZEN_ITEMS, PLAN_FRONTMATTER, planProblems } = await import(pathToFileURL(join(REPO, "toolkit", "plugins", "a4e", "test", "experiment-plan-format.mjs")).href);
const labels = await import(pathToFileURL(join(EXPERIMENTS, "labels.mjs")).href);
const checks = await import(pathToFileURL(join(REPO, "toolkit", "plugins", "a4e", "checks", "a4e-checks.mjs")).href);

const planText = readFileSync(PLAN_FILE, "utf8");
const plan2Text = readFileSync(PLAN_2_FILE, "utf8");
// The plan the stand-in approved (owner decision 39) is frozen; plan-2.md amends only its Evaluation data (decision 40).
const APPROVED_PLAN_SHA256 = "89a2d34afd5c23b4dee14aea798aa388d221265f79600e893f7d610ccae9ed1c";
const BASES_FIX_COMMIT = "6025568169758258a1567e98dfb0d3a12d1b6ced";
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
// The level-2 sections of a plan, by heading, without the frontmatter.
const sectionsOf = (text) => Object.fromEntries(text.replace(/^---\n[\s\S]*?\n---\n/, "").split(/^## /m).slice(1)
  .map((s) => [s.slice(0, s.indexOf("\n")), s.slice(s.indexOf("\n"))]));
const CASES = loadCases(join(HERE, "cases.yaml"));
const byId = new Map(CASES.map((c) => [c.id, c]));

const temps = [];
test.after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-experiments-"));
  temps.push(dir);
  return dir;
};

test("the committed plan follows the experiment plan format, with its frozen items and only labeller and date above it", () => {
  assert.deepEqual(planProblems(planText), []);
  const last = planText.split(/^## What will not change after results are seen$/m)[1];
  for (const item of FROZEN_ITEMS) assert.match(last, new RegExp(`^- ${item}: \\S`, "m"), `the frozen item ${item}`);
  const front = /^---\n([\s\S]*?)\n---\n/.exec(planText);
  assert.ok(front, "the plan has a frontmatter");
  const data = checks.parseYaml(front[1], { schema: "core" });
  assert.deepEqual(Object.keys(data).sort(), [...PLAN_FRONTMATTER].sort());
  assert.equal(data.date, "2026-12-07", "the day the labels were fixed in cases.yaml, not the day the plan was written");
  assert.match(data.labeller, /^construction \(Task 56/);
});

test("the plan and labels.csv are LF only and hold no em dash", () => {
  for (const file of [PLAN_FILE, PLAN_2_FILE, LABELS_FILE, README_FILE]) {
    const text = readFileSync(file, "utf8");
    assert.ok(!text.includes("\r"), `${file} has no CR`);
    assert.ok(!text.includes(String.fromCharCode(0x2014)), `${file} has no em dash`);
  }
});

test("the plan's two commands are calibrate in the scripts arm and in the scripts-and-reviewers arm, with nothing else different", () => {
  const { baseline, treatment } = labels.commandsOf(planText);
  const at = (words, flag) => words[words.indexOf(flag) + 1];
  for (const words of [baseline, treatment]) {
    assert.deepEqual(words.slice(0, 2), ["node", "evals/review/calibrate.mjs"], "calibrate itself: a4e run uses no shell, so npm (a .cmd on Windows) is not used");
    assert.equal(at(words, "--standard-dir"), "toolkit/plugins/a4e/standard");
    assert.equal(at(words, "--run-root"), "evals/review/runs");
    assert.equal(at(words, "--runs"), "3");
    assert.ok(!words.includes("--max-cost"), "no --max-cost: a run still missing makes calibrate refuse, never call a model");
    assert.ok(!words.includes("--dry-run"));
    assert.ok(words.includes("--cases"), "--cases puts each report under the run root, beside the stored outputs");
  }
  assert.equal(at(baseline, "--arm"), "scripts");
  assert.equal(at(treatment, "--arm"), "scripts-and-reviewers");
  const swap = (words) => words.map((w) => (w === "scripts" || w === "scripts-and-reviewers" ? "<arm>" : w));
  assert.deepEqual(swap(baseline), swap(treatment), "the commands differ only in --arm");
});

test("every case the plan names is a case of cases.yaml, each once, and the plan names them in the file's order", () => {
  const ids = labels.planCaseIds(planText);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.ok(byId.has(id), `${id} is in cases.yaml`);
  const order = CASES.map((c) => c.id).filter((id) => ids.includes(id));
  assert.deepEqual(ids, order);
});

for (const [name, text] of [["plan.md", planText], ["plan-2.md", plan2Text]]) test(`every count ${name} states is the count loadCases gives for the cases it names`, () => {
  const planText = text;
  const ids = new Set(labels.planCaseIds(planText));
  const named = CASES.filter((c) => ids.has(c.id));
  const count = (set, kind) => named.filter((c) => c.set === set && (kind === undefined
    || (kind === "clean" ? c.defect === null : c.defect !== null && c.expected.kind === kind))).length;
  const n = Object.fromEntries(["held-out", "development"].flatMap((set) => [
    [set, count(set)], [`${set} reviewer`, count(set, "reviewer")], [`${set} clean`, count(set, "clean")], [`${set} script`, count(set, "script")]
  ]));
  const heldOutCR4 = named.filter((c) => c.set === "held-out" && c.defect !== null && c.expected.kind === "reviewer" && c.expected.checks.includes("C-R4")).length;
  const has = (text) => assert.ok(planText.includes(text), `the plan says: ${text}`);
  has(`The ${named.length} cases of \`evals/review/cases.yaml\``);
  has(`- Held-out set: ${n["held-out"]} cases on three written bases, one of each type: ${n["held-out reviewer"]} reviewer defect cases, ${n["held-out clean"]} clean cases and ${n["held-out script"]} script cases.`);
  has(`- Development set: ${n.development} cases on a second written Technical report and the two real bases: ${n["development reviewer"]} reviewer defect cases, ${n["development clean"]} clean cases and ${n["development script"]} script cases.`);
  has(`(${n["held-out"]} held-out, ${n.development} development)`);
  has(`held-out reviewer defect cases caught (of ${n["held-out reviewer"]}) and the held-out clean runs decided pass (of ${n["held-out clean"] * 3})`);
  has(`${heldOutCR4} of the ${n["held-out reviewer"]} held-out defects list C-R4`);
  has(`at least 8 of the ${n["held-out reviewer"]} reviewer defect cases while deciding pass on at least 6 of the ${n["held-out clean"] * 3} clean runs`);
  has(`At least 6 of the ${n["held-out clean"] * 3} runs of the ${n["held-out clean"]} held-out clean cases`);
  has(`exact (Clopper-Pearson) 95% interval over ${n["held-out reviewer"]} cases`);
});

test("the two hypothesis statements say the same", () => {
  const question = /Hypothesis: (.+?\.) The treatment/.exec(planText)[1];
  const frozen = /^- Hypothesis: (.+)$/m.exec(planText)[1];
  assert.equal(question, frozen);
});

test("calibrate accepts both commands: a dry run plans no model call for the baseline and every reviewer run for the treatment", async () => {
  const { baseline, treatment } = labels.commandsOf(planText);
  const runRoot = temp();
  const dry = async (words) => {
    const argv = words.slice(2).map((w, i, all) => (all[i - 1] === "--standard-dir" ? join(REPO, w) : all[i - 1] === "--run-root" ? runRoot : w));
    const out = [];
    const err = [];
    const code = await calibrate([...argv, "--dry-run"], { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) } });
    assert.equal(code, 0, err.join(""));
    return out.join("");
  };
  const ids = labels.planCaseIds(planText);
  const reviewerCases = ids.filter((id) => byId.get(id).expected.kind === "reviewer").length;
  const scriptCases = ids.length - reviewerCases;
  const base = await dry(baseline);
  assert.match(base, /^arm: scripts$/m);
  assert.match(base, /^planned invocations: 0 \(0 reviewer cases x 3 runs/m, "the scripts arm calls no model");
  assert.match(base, new RegExp(`^script cases checked by the validator only: ${scriptCases}$`, "m"));
  const treat = await dry(treatment);
  assert.match(treat, /^arm: scripts-and-reviewers$/m);
  assert.match(treat, new RegExp(`^planned invocations: \\d+ \\(${reviewerCases} reviewer cases x 3 runs`, "m"));
});

test("labels.csv is what the generator writes, byte for byte", () => {
  assert.equal(readFileSync(LABELS_FILE, "utf8"), labels.generate({ planFile: PLAN_FILE }));
});

test("labels.csv covers every case the plan scores, with a labeller and the date its label was fixed", () => {
  const [header, ...lines] = readFileSync(LABELS_FILE, "utf8").trimEnd().split("\n");
  assert.equal(header, "case,check,defect_present,labeller,date");
  const rows = lines.map((l) => l.split(","));
  for (const r of rows) assert.equal(r.length, 5, `one cell per column: ${r.join(",")}`);
  const ids = labels.planCaseIds(planText);
  assert.deepEqual([...new Set(rows.map((r) => r[0]))], ids, "every case the plan names, in its order, and no other");
  for (const id of ids) {
    const c = byId.get(id);
    const mine = rows.filter((r) => r[0] === id);
    if (c.defect === null) {
      assert.deepEqual(mine.map((r) => [r[1], r[2]]), [["all", "false"]], `${id}: a clean case's label is that no check fails`);
    } else {
      assert.deepEqual(mine.map((r) => r[1]), c.expected.checks, `${id}: one row per check the defect breaks`);
      for (const r of mine) assert.equal(r[2], "true");
    }
    for (const r of mine) {
      assert.match(r[3], /^construction \(Task 56/, `${id}: the labeller is the construction, never a person`);
      assert.equal(r[4], "2026-12-07", `${id}: the date of the commit that fixed the label`);
    }
  }
});

test("the generator refuses a case it has no labeller for, and a label changed since the commits it names", () => {
  const clean = byId.get("note-clean-1-clean");
  assert.throws(() => labels.labelRows([{ ...clean, id: "note-clean-1-made-up" }]), /no record of who fixed the label of note-clean-1-made-up/);
  const changed = CASES.map((c) => (c.id === "tr-clean-1-overclaim" ? { ...c, expected: { kind: "reviewer", checks: ["T11"] } } : c));
  assert.throws(() => labels.labelRows(changed), /labels differ from the ones fixed in 761d000 and 6c415ba/);
});

test("a gold case takes its labeller and date from the ruling its record names, and unknown where the ruling gives none", () => {
  const gold = {
    id: "gold-x", set: "gold", kind: "reviewer", type: "note", defect: null, checks: [],
    gold: { check: "C-R4", correct: "fail", source: "ruling", source_file: "content/records/rulings/x.yaml" }
  };
  const ruling = { editor: { handle: "ed", name: "Editor One", kind: "person" }, date: "2027-01-05" };
  assert.deepEqual(labels.labelRows([gold], { readRuling: () => ruling }), [
    { case: "gold-x", check: "C-R4", defect_present: "true", labeller: "Editor One (person; ruling content/records/rulings/x.yaml)", date: "2027-01-05" }
  ]);
  const pass = { ...gold, gold: { ...gold.gold, correct: "pass", source: "discrepancy" } };
  assert.deepEqual(labels.labelRows([pass], { readRuling: () => null }), [
    { case: "gold-x", check: "C-R4", defect_present: "false", labeller: "unknown", date: "unknown" }
  ]);
});

test("a cell holding a comma or a quote is quoted, as RFC 4180 says", () => {
  assert.equal(labels.toCsv([{ case: "a", check: "b", defect_present: "true", labeller: 'Doe, "J"', date: "unknown" }]),
    'case,check,defect_present,labeller,date\na,b,true,"Doe, ""J""",unknown\n');
});

test("plan.md is the approved plan, unchanged", () => {
  assert.equal(sha256(PLAN_FILE), APPROVED_PLAN_SHA256);
});

test("plan-2.md follows the format, with plan.md's frontmatter, and differs from plan.md only in its Evaluation data", () => {
  assert.deepEqual(planProblems(plan2Text), []);
  const front = (text) => /^---\n([\s\S]*?)\n---\n/.exec(text)[1];
  assert.equal(front(plan2Text), front(planText));
  const one = sectionsOf(planText);
  const two = sectionsOf(plan2Text);
  assert.deepEqual(Object.keys(two), Object.keys(one));
  for (const name of Object.keys(one)) {
    if (name === "Evaluation data") assert.notEqual(two[name], one[name], "plan-2 changes its Evaluation data");
    else assert.equal(two[name], one[name], `the section ${name} is word for word plan.md's`);
  }
  assert.deepEqual(labels.planCaseIds(plan2Text), labels.planCaseIds(planText), "the same cases, so labels.csv serves both");
});

test("plan-2.md's Evaluation data names the bases' new version and discloses why the bases changed", () => {
  const data = sectionsOf(plan2Text)["Evaluation data"];
  assert.ok(data.includes(BASES_FIX_COMMIT.slice(0, 7)), "the commit that fixes the bases");
  for (const part of ["smoke run 3", "tr-clean-2-clean", "2026-12-08", "independent", "before any held-out clean result existed", "labels are unchanged", "owner decision 40"]) {
    assert.ok(data.includes(part), `Evaluation data says: ${part}`);
  }
  assert.match(data.split("Not used:")[1], /smoke run 3/, "smoke run 3 is not used");
});

test("the README names both plans' sha256 and says the runs name plan-2.md", () => {
  const readme = readFileSync(README_FILE, "utf8");
  const named = [...readme.matchAll(/\b[0-9a-f]{64}\b/g)].map((m) => m[0]);
  assert.deepEqual(named, [APPROVED_PLAN_SHA256, sha256(PLAN_2_FILE)], "plan.md's sha256, then plan-2.md's, and no other");
  assert.match(readme, /experiment_plan: plan-2\.md/);
});
