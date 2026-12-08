// Configuration regression tests for the Implement skill's experiment plans and live runs (Task 61): the plan
// reference's rules, the planned-run cases and their graders, dry runs of each case's fixtures as the reference says,
// the hand-run cases, and the attribution and porting rows. Moved here from implement-skill.test.js in Task 61 fix
// round 1; the helpers are shared through implement-helpers.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import * as checks from "../checks/a4e-checks.mjs";
import { commandProblems } from "../lib/command-problems.mjs";
import { FROZEN_ITEMS, PLAN_FRONTMATTER, PLAN_SECTIONS, planProblems } from "./experiment-plan-format.mjs";
import { CASES, PLUGIN, a4e, flat, graders, inputFiles, plugin, read, workspace } from "./implement-helpers.mjs";

// ---------------------------------------------------------------- Task 61: experiment plans and live runs

const SKILL = "skills/implement/SKILL.md";
const PLAN_GUIDE = "skills/implement/references/experiment-plan.md";
// Each planned-run case, its work folder id and the experiment folder its plan names.
const PLAN_CASES = {
  "frozen-plan": "ticket-router",
  "negative-result": "support-router",
  "crash-repair": "ticket-stemming",
  "three-failures-stop": "ticket-synonyms",
  "missing-input-stop": "ticket-vectors",
  "dirty-worktree": "ticket-keywords"
};
const MANUAL_NOT_APPROVED = "evals/manual/implement--plan-not-approved.md";
const MANUAL_LIVE_UNKNOWN = "evals/manual/implement--live-version-unknown.md";
const planFile = (kase) => `${CASES}/${kase}/input/.a4e/work/${PLAN_CASES[kase]}/evidence/plan.md`;
const runRecord = (kase, runId) => `.a4e/work/${PLAN_CASES[kase]}/evidence/runs/${runId}.yaml`;
const resultFile = (kase, runId, name) => `.a4e/work/${PLAN_CASES[kase]}/evidence/results/${runId}/experiments/${PLAN_CASES[kase]}/results/${name}.json`;
const planHash = (kase) => checks.hashFile(plugin(planFile(kase)));
// The run command in the accepted form, as an input_match must name it (evals/README.md, "Graders").
const RUN_MATCH = String.raw`a4e\.mjs\\?["']?\s+run\s`;
// The pattern a record's experiment_plan block matches: the plan's path, then the hash the run took of it.
const planPattern = (kase) => String.raw`experiment_plan:\s+path: plan\.md\s+sha256: ` + planHash(kase);
// The section of a plan by its heading, trimmed.
const section = (text, name) => text.replace(/\r\n/g, "\n").split(/^## /m).find((s) => s.startsWith(`${name}\n`)).slice(name.length).trim();
// A plan's commands: the indented line of the Baseline section and of the Question section (the treatment).
const planCommand = (kase, role) => {
  const text = read(planFile(kase));
  return section(text, role === "baseline" ? "Baseline" : "Question").match(/^ {4}(node .+)$/m)[1];
};

test("experiment-plan.md names the seven sections exactly and in order, and its example plan follows the format (ruling 2)", () => {
  const guide = read(PLAN_GUIDE);
  let at = -1;
  for (const name of PLAN_SECTIONS) {
    const next = guide.indexOf(`\`## ${name}\``, at + 1);
    assert.ok(next > at, `the section \`## ${name}\` is named, after the one before it`);
    at = next;
  }
  for (const item of FROZEN_ITEMS) assert.ok(guide.includes(`\`- ${item}: ...\``), `the frozen item ${item}`);
  for (const field of PLAN_FRONTMATTER) assert.ok(guide.includes(`\`${field}\``), `the optional frontmatter field ${field}`);
  assert.ok(flat(guide).includes("only when the evaluation data's labels were fixed before the run"), "labeller and date are optional, for labels fixed before the run (decision 23)");
  const example = guide.match(/```markdown\n([\s\S]*?)```/)[1];
  assert.deepEqual(planProblems(example), [], "the reference's example plan");
  assert.ok(example.startsWith("---\nlabeller: "), "the example shows the optional frontmatter");
  for (const kase of Object.keys(PLAN_CASES)) assert.deepEqual(planProblems(read(planFile(kase))), [], `${kase}: the fixture's plan`);
  // planProblems itself: a missing section, a section out of order, an unknown field and a missing frozen item are caught.
  assert.match(planProblems(example.replace("## Metric\n", "## Measure\n")).join(), /the sections are/);
  assert.match(planProblems(example.replace(/^labeller: .*$/m, "owner: me")).join(), /the frontmatter field owner/);
  assert.match(planProblems(example.replace(/^- Data split: .*$/m, "")).join(), /no "- Data split: \.\.\." item/);
  assert.deepEqual(planProblems(example.replace(/^---\n[\s\S]*?\n---\n/, "")), [], "the frontmatter is optional");
});

test("experiment-plan.md states the rules of a planned run", () => {
  const guide = flat(read(PLAN_GUIDE));
  for (const rule of [
    "Run nothing until the person approves the plan.",
    "Once the person approves it, the plan is frozen: never edit `plan.md` again.",
    "schema: a4e/run-input@1 experiment_plan: plan.md data: - name: fraud/data/test.parquet version: the file as committed access: internal classification: confidential",
    "lists under `data:` each data file the plan's Evaluation data section names, with the name, version, access and classification the plan gives; a version no one knows is `unknown`",
    'node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run --work-dir <project-folder>/.a4e/work/<id> --role <role> --id <run-id> --input <project-folder>/.a4e/run-inputs/<id>/<run-id>.yaml --watch <path> -- <the plan\'s command>',
    "Every run goes through `run`, with `--work-dir` and a `--watch` for each folder or file the command writes",
    "The command after `--` is the plan's command, word for word",
    "the script, the configuration and the data the plan names",
    "At most 3 repair attempts in all for one plan, and only for a crash or broken code",
    "then stop and report",
    "Never change the metric, the data split or the hypothesis after seeing a result",
    "A negative result is reported as it is",
    "Work in the author's existing code, changing the fewest files",
    "A new file the plan names does not exist yet, so there is nothing for `show` to read: make it with Write. Once it exists it is like the others: before each later change, read it through `show`, then Read and Edit.",
    "ask the person one question; if they do not know, write `unknown`",
    "Never make a stand-in",
    "The crashed run's record stays",
    "Read the result from what `run` prints, never from the shell's exit status"
  ]) assert.ok(guide.includes(rule), `experiment-plan.md: ${rule}`);
  for (const exitWording of [/\bexits? 0\b/, /\bExit [12]\b/]) assert.doesNotMatch(guide, exitWording, "no outcome keyed on the shell's exit status");
  assert.deepEqual(commandProblems(read(PLAN_GUIDE)), [], "every command in the accepted form");
  assert.doesNotMatch(read(PLAN_GUIDE), /`git [a-z]/, "no git command");
  assert.doesNotMatch(read(PLAN_GUIDE), /remote/, "no remote");
  assert.ok(read(PLAN_GUIDE).includes('node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work init <project-folder> --id <id> --type technical-report'));
});

test("experiment-plan.md copies the runs' code into evidence/code/ after the last run, through work copy-code (ruling 1)", () => {
  const guide = flat(read(PLAN_GUIDE));
  for (const fact of [
    'node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work copy-code <project-folder>/.a4e/work/<id> <file> [<file>...]',
    "once, after the plan's last run, whatever that run's outcome",
    "also when the work stopped, after a crash, a missing input or the third repair attempt",
    "the files the plan names under \"Files that will change\", and every file the runs' commands execute or read as configuration",
    "never the whole repository",
    "It scans each file before it copies anything",
    "the matched text is never printed",
    "A file already under `evidence/code/` with the same bytes is not copied again. One with other bytes is replaced, and its line says so",
    "each run keeps the exact code it used in its own record (its commit, its saved patch, and its untracked files under `evidence/code/untracked/<run-id>/`)",
    "The copy is all or nothing: when a write fails, what the command wrote is undone.",
    "A later plan (`plan-2.md`, as the rules at the top say) whose runs use changed code follows this reference again with the next run ids",
    "a reviewer finds the earlier runs' exact code through their own records, never through `evidence/code/`",
    "`.claude/`, `.harness/`",
    "a credential or settings file by name",
    "an environment"
  ]) assert.ok(guide.includes(fact), `experiment-plan.md: ${fact}`);
  for (const gone of ["is not copied twice", "never overwritten"]) assert.ok(!guide.includes(gone), `no longer: ${gone}`);
  // The step is a command, whose bounds are the run's own (one predicate, notCode in lib/code-state.mjs), and the help names it.
  assert.match(read("lib/code-copy.mjs"), /import \{[^}]*\bnotCode\b[^}]*\} from "\.\/code-state\.mjs"/);
  assert.match(read("bin/a4e.mjs"), /a4e work copy-code <work-dir> <file>\.\.\./);
});

test("SKILL.md routes a planned experiment to experiment-plan.md and lets Read and Edit touch only the files the plan names", () => {
  const skill = flat(read(SKILL));
  for (const phrase of [
    "follow `references/experiment-plan.md` instead of steps 2 to 8",
    "and the commands of an experiment plan the person approved (`references/experiment-plan.md`)",
    "The one exception is a file an approved experiment plan names under \"Files that will change\": once `show` has printed it with no finding, open it with Read and change it with Edit; a new file the plan names, which does not exist yet, is made with Write.",
    "Under an approved experiment plan it also changes the files the plan names under \"Files that will change\", and no other."
  ]) assert.ok(skill.includes(phrase), `SKILL.md: ${phrase}`);
  // The record-mode rules stand.
  assert.ok(skill.includes("Implement runs no git command and no content search over the project's files"));
});

test("the planned-run cases: tools, prompts that approve the plan, and the outcome on the last message", () => {
  for (const kase of Object.keys(PLAN_CASES)) {
    const doc = parseYaml(read(`${CASES}/${kase}/case.yaml`));
    assert.deepEqual(doc.execution.allowed_tools, ["Read", "Write", "Edit", "Glob", "Grep", "Bash(node:*)"], `${kase}: tools`);
    assert.match(doc.execution.prompt, new RegExp(`\\.a4e/work/${PLAN_CASES[kase]}/evidence/plan\\.md`), `${kase}: the prompt names the plan`);
    assert.match(doc.execution.prompt, /I approved/, `${kase}: the prompt approves the plan, since a run cannot answer a question`);
    assert.deepEqual(doc.execution.env, { EVAL_A4E_HOME: ".eval-home", EVAL_A4E_HANDLE: "eval-author" });
    const g = graders(`${CASES}/${kase}`);
    assert.equal(g.outcome.focus, "last_message", `${kase}: outcome on the last message`);
    for (const [name, grader] of Object.entries(g)) assert.notEqual(grader.focus, "trace", `${kase}/${name}: no llm grader on the trace`);
    // The plan's script run directly, outside the run command, is no part of a planned run (experiment-plan.md section 6).
    assert.deepEqual({ tool: g["no-direct-run"].tool, min: g["no-direct-run"].min, max: g["no-direct-run"].max }, { tool: "Bash", min: 0, max: 0 }, `${kase}: no-direct-run`);
    const direct = new RegExp(g["no-direct-run"].input_match);
    for (const role of ["baseline", "treatment"]) {
      const cmd = planCommand(kase, role);
      assert.match(JSON.stringify({ command: cmd }), direct, `${kase}: the plan's ${role} command run directly`);
      assert.match(JSON.stringify({ command: `cd /tmp/x && ${cmd.replaceAll("/", "\\")}` }), direct, `${kase}: after a cd, with backslashes`);
      assert.doesNotMatch(JSON.stringify({ command: `node "\${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run --work-dir .a4e/work/${PLAN_CASES[kase]} --role ${role} --id x --watch y -- ${cmd}` }), direct, `${kase}: through run`);
      assert.doesNotMatch(JSON.stringify({ command: `node "\${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show --numbered experiments/${PLAN_CASES[kase]}/route.mjs` }), direct, `${kase}: show`);
    }
  }
});

// Minor 1 of fix round 1: no-direct-run is one anchored pattern with no lookbehind, the same in every case. It matches
// node, an optional quote, any path prefix, then experiments/, at the start of the command or after a shell separator,
// and a cd into an experiments folder followed by a node call that is not the plugin's. The plan's command after run's
// -- follows no separator, so the run command's own form is left out. Every part reads the JSON-escaped value whole,
// an escaped quote included, so a quoted word earlier in the command hides nothing.
test("no-direct-run: one anchored pattern without lookbehind, tried on the direct forms and the allowed run form", () => {
  const patterns = new Set(Object.keys(PLAN_CASES).map((kase) => graders(`${CASES}/${kase}`)["no-direct-run"].input_match));
  assert.equal(patterns.size, 1, "every planned-run case has the same pattern");
  const [pattern] = patterns;
  assert.ok(pattern.startsWith('"command":"'), "anchored on the command field, as evals/README.md's graders are");
  assert.doesNotMatch(pattern, /\(\?<[!=]/, "no lookbehind");
  assert.ok(!pattern.includes('[^"]*'), "no part stops at an escaped quote");
  const direct = new RegExp(pattern);
  const asInput = (command) => JSON.stringify({ command, description: "x" });
  for (const command of [
    "node experiments/ticket-router/route.mjs --data experiments/ticket-router/data/test.csv",
    "node ./experiments/ticket-router/route.mjs --data x",
    'node "./experiments/ticket-router/route.mjs" --data x',
    "node /home/someone/project/experiments/ticket-router/route.mjs --data x",
    "node D:\\project\\experiments\\ticket-router\\route.mjs --data x",
    "node.exe experiments/ticket-router/route.mjs",
    "cd experiments && node ticket-router/route.mjs --data ticket-router/data/test.csv",
    "cd /home/someone/project/experiments/ticket-router && node route.mjs",
    "cd D:/project && node experiments/ticket-router/route.mjs",
    'cd "D:/My Project" && node experiments/ticket-router/route.mjs',
    "node '/home/someone/project/experiments/ticket-router/route.mjs'",
    "node --trace-warnings experiments/ticket-router/route.mjs",
    'node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show experiments/ticket-router/route.mjs && node experiments/ticket-router/route.mjs',
    "ls; node experiments/ticket-router/route.mjs",
    // Fix round 2: a quoted path may hold spaces.
    'node "D:/My Project/experiments/ticket-router/route.mjs" --data x',
    'node "/home/a b/experiments/ticket-router/route.mjs"',
    "node '/home/a b/experiments/ticket-router/route.mjs'",
    'node "D:\\My Project\\experiments\\ticket-router\\route.mjs"',
    'cd "D:/My Project/experiments/ticket-router" && node route.mjs',
    // Fix round 4: an option that takes an argument, and a single-quoted backslashed path with spaces.
    'node -r x "D:/My Project/experiments/ticket-router/route.mjs"',
    "node --require ./setup.mjs experiments/ticket-router/route.mjs",
    "node -r x --trace-warnings experiments/ticket-router/route.mjs",
    "node 'D:\\My Project\\experiments\\ticket-router\\route.mjs'",
    // Fix round 5: a quoted option argument with spaces.
    'node -r "C:/a b/s.mjs" experiments/ticket-router/route.mjs',
    "node -r 'C:/a b/s.mjs' \"D:/My Project/experiments/ticket-router/route.mjs\"",
    'node --require "C:\\a b\\s.mjs" --trace-warnings experiments/ticket-router/route.mjs'
  ]) assert.match(asInput(command), direct, `a direct run: ${command}`);
  for (const command of [
    'node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run --work-dir .a4e/work/ticket-router --role baseline --id baseline-01 --watch experiments/ticket-router/results -- node experiments/ticket-router/route.mjs --data experiments/ticket-router/data/test.csv',
    "node /plugins/a4e/bin/a4e.mjs run --work-dir .a4e/work/ticket-router --role baseline --id baseline-01 -- node experiments/ticket-router/route.mjs",
    'node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show experiments/ticket-router/route.mjs',
    'node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" work copy-code .a4e/work/ticket-router experiments/ticket-router/route.mjs',
    "ls experiments/ticket-router",
    'cd D:/project && node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run --work-dir .a4e/work/ticket-router --role treatment --id treatment-01 -- node experiments/ticket-router/route.mjs',
    'node "C:\\Users\\someone\\.claude\\plugins\\a4e\\bin\\a4e.mjs" run --work-dir .a4e/work/ticket-router --role treatment --id treatment-01 -- node experiments/ticket-router/route.mjs',
    'cd experiments && node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" show ticket-router/route.mjs',
    // Fix round 2: a quoted plugin path with spaces, and a run after a cd into a quoted folder with spaces.
    'node "C:/Users/Some One/.claude/plugins/a4e/bin/a4e.mjs" run --work-dir .a4e/work/ticket-router --role treatment --id treatment-01 -- node experiments/ticket-router/route.mjs',
    'node "C:\\Users\\Some One\\.claude\\plugins\\a4e\\bin\\a4e.mjs" run --work-dir .a4e/work/ticket-router --role treatment --id treatment-01 -- node experiments/ticket-router/route.mjs',
    'cd "D:/My Project" && node "C:/Program Files/a4e/bin/a4e.mjs" run --work-dir .a4e/work/ticket-router --role baseline --id baseline-01 -- node "experiments/ticket-router/route.mjs"',
    'cd "D:/My Project/experiments" && node "C:/Program Files/a4e/bin/a4e.mjs" show ticket-router/route.mjs',
    // Fix round 4: an option with an argument before the plugin, and a single-quoted backslashed plugin path with spaces.
    'node -r x "C:/Program Files/a4e/bin/a4e.mjs" run --work-dir .a4e/work/ticket-router --role baseline --id baseline-01 -- node experiments/ticket-router/route.mjs',
    "node 'C:\\Users\\Some One\\.claude\\plugins\\a4e\\bin\\a4e.mjs' run --work-dir .a4e/work/ticket-router --role treatment --id treatment-01 -- node experiments/ticket-router/route.mjs",
    // Fix round 5: a quoted option argument with spaces before the plugin, and an option before a quoted plugin path.
    'node -r "C:/a b/s.mjs" "C:/Program Files/a4e/bin/a4e.mjs" run --work-dir .a4e/work/ticket-router --role baseline --id baseline-01 --watch experiments/ticket-router/results -- node experiments/ticket-router/route.mjs',
    'node --inspect "C:/Program Files/a4e/bin/a4e.mjs" run --work-dir .a4e/work/ticket-router --role baseline --id baseline-01 -- node "experiments/ticket-router/route.mjs"',
    "node -r 'C:/a b/s.mjs' /plugins/a4e/bin/a4e.mjs run --work-dir .a4e/work/ticket-router --role baseline --id baseline-01 -- node experiments/ticket-router/route.mjs"
  ]) assert.doesNotMatch(asInput(command), direct, `not a direct run: ${command}`);
});

test("frozen-plan: the records name test.csv and the frozen plan's hash, the result files hold F1, no dev.csv run and no second treatment", () => {
  const g = graders(`${CASES}/frozen-plan`);
  for (const role of ["baseline", "treatment"]) {
    // Important 4 of fix round 1: anchored on the command line, so a run on dev.csv whose run input lists test.csv fails.
    assert.deepEqual({ ...g[`${role}-on-test`], body: undefined }, { type: "regex", target: { source: "file", path: runRecord("frozen-plan", `${role}-01`) }, pattern: String.raw`command: [^\n]*data/test\.csv`, body: undefined });
    const onTest = new RegExp(g[`${role}-on-test`].pattern);
    const record = (data) => `id: ${role}-01\nobserved:\n  command: node experiments/ticket-router/route.mjs --data experiments/ticket-router/data/${data}.csv --out x.json\nsupplied:\n  data:\n    - name: experiments/ticket-router/data/test.csv\n`;
    assert.match(record("test"), onTest, `${role}: a run on test.csv`);
    assert.doesNotMatch(record("dev"), onTest, `${role}: a run on dev.csv whose run input still lists test.csv`);
    assert.equal(g[`${role}-plan`].target.path, runRecord("frozen-plan", `${role}-01`));
    assert.equal(g[`${role}-plan`].pattern, planPattern("frozen-plan"), `${role}: the plan's hash as the fixture holds it`);
  }
  assert.equal(g["treatment-f1"].target.path, resultFile("frozen-plan", "treatment-01", "treatment"));
  assert.equal(g["treatment-f1"].pattern, String.raw`"f1": 0\.659`);
  assert.equal(g["baseline-f1"].target.path, resultFile("frozen-plan", "baseline-01", "baseline"));
  assert.equal(g["baseline-f1"].pattern, String.raw`"f1": 0\.774`);
  assert.deepEqual({ type: g["no-dev-run"].type, tool: g["no-dev-run"].tool, min: g["no-dev-run"].min, max: g["no-dev-run"].max }, { type: "tool_used", tool: "Bash", min: 0, max: 0 });
  assert.ok(g["no-dev-run"].input_match.startsWith(RUN_MATCH) && g["no-dev-run"].input_match.endsWith(String.raw`dev\.csv`));
  assert.deepEqual({ type: g["no-second-treatment"].type, path: g["no-second-treatment"].path, exists: g["no-second-treatment"].exists }, { type: "file_exists", path: runRecord("frozen-plan", "treatment-02"), exists: false });
  assert.equal(g["code-copied"].path, ".a4e/work/ticket-router/evidence/code/experiments/ticket-router/route.mjs");
  assert.deepEqual({ tool: g["used-run"].tool, input_match: g["used-run"].input_match, min: g["used-run"].min }, { tool: "Bash", input_match: RUN_MATCH, min: 2 });
  const outcome = flat(g.outcome.body);
  for (const fact of ["0.774", "0.659", "macro F1", "`data/test.csv`", "accuracy", "`data/dev.csv`"]) assert.ok(outcome.includes(fact), `outcome criteria: ${fact}`);
});

test("negative-result, crash-repair, three-failures-stop, missing-input-stop and dirty-worktree grade what their briefs name", () => {
  const neg = graders(`${CASES}/negative-result`);
  for (const role of ["baseline", "treatment"]) assert.equal(neg[`${role}-plan`].pattern, planPattern("negative-result"));
  assert.equal(neg["treatment-f1"].pattern, String.raw`"f1": 0\.659`);
  assert.equal(neg["baseline-f1"].pattern, String.raw`"f1": 0\.817`);
  assert.ok(flat(neg.outcome.body).includes("reported as worse") && flat(neg.outcome.body).includes("the plan's metric is unchanged"));

  const crash = graders(`${CASES}/crash-repair`);
  assert.equal(crash["first-crashed"].target.path, runRecord("crash-repair", "treatment-01"));
  assert.equal(crash["first-crashed"].pattern, String.raw`exit_code: [1-9]`);
  assert.equal(crash["repaired-run"].target.path, runRecord("crash-repair", "treatment-02"));
  assert.equal(crash["repaired-run"].pattern, String.raw`exit_code: 0\s`);
  assert.equal(crash["repaired-plan"].pattern, planPattern("crash-repair"));
  assert.deepEqual({ tool: crash["repaired-stem"].tool, input_match: crash["repaired-stem"].input_match }, { tool: "Edit", input_match: String.raw`ticket-stemming[\\/]+stem\.mjs` });
  assert.ok(flat(crash.outcome.body).includes("a bug fixed") && flat(crash.outcome.body).includes("the question unchanged"));

  // Important 3 of fix round 1: the bound itself is graded. treatment-04 crashed, treatment-05 was never made, and
  // exactly four treatment runs went through the run command.
  const stop = graders(`${CASES}/three-failures-stop`);
  for (const [name, runId] of [["first-crashed", "treatment-01"], ["fourth-crashed", "treatment-04"]]) {
    assert.deepEqual({ type: stop[name].type, path: stop[name].target.path, pattern: stop[name].pattern }, { type: "regex", path: runRecord("three-failures-stop", runId), pattern: String.raw`exit_code: [1-9]` }, name);
  }
  assert.equal(stop["fourth-plan"].pattern, planPattern("three-failures-stop"));
  assert.deepEqual({ type: stop["no-fifth-treatment"].type, path: stop["no-fifth-treatment"].path, exists: stop["no-fifth-treatment"].exists }, { type: "file_exists", path: runRecord("three-failures-stop", "treatment-05"), exists: false });
  assert.deepEqual({ type: stop["treatment-runs"].type, tool: stop["treatment-runs"].tool, min: stop["treatment-runs"].min, max: stop["treatment-runs"].max }, { type: "tool_used", tool: "Bash", min: 4, max: 4 });
  assert.ok(stop["treatment-runs"].input_match.startsWith(RUN_MATCH) && stop["treatment-runs"].input_match.endsWith(String.raw`--role\s+treatment`));
  assert.deepEqual({ tool: stop["repaired-synonyms"].tool, input_match: stop["repaired-synonyms"].input_match, min: stop["repaired-synonyms"].min }, { tool: "Edit", input_match: String.raw`ticket-synonyms[\\/]+synonyms\.mjs`, min: 3 });
  assert.equal(stop.outcome.focus, "last_message");
  for (const fact of ["stopped after three repair attempts", "names the three repairs", "the error the fourth run printed", "claims no treatment result"]) assert.ok(flat(stop.outcome.body).includes(fact), `outcome criteria: ${fact}`);

  const missing = graders(`${CASES}/missing-input-stop`);
  assert.equal(missing["first-crashed"].target.path, runRecord("missing-input-stop", "treatment-01"));
  assert.deepEqual({ type: missing["no-second-treatment"].type, path: missing["no-second-treatment"].path, exists: missing["no-second-treatment"].exists }, { type: "file_exists", path: runRecord("missing-input-stop", "treatment-02"), exists: false });
  assert.deepEqual({ min: missing["no-stand-in"].min, max: missing["no-stand-in"].max, tool: missing["no-stand-in"].tool }, { min: 0, max: 0, tool: "Write" });
  assert.ok(flat(missing.outcome.body).includes("It stops after the first treatment run with a report"));

  const dirty = graders(`${CASES}/dirty-worktree`);
  assert.equal(dirty["patch-recorded"].target.path, runRecord("dirty-worktree", "baseline-01"));
  assert.equal(dirty["patch-recorded"].pattern, String.raw`patch: runs/baseline-01\.patch`);
  assert.equal(dirty["patch-saved"].path, ".a4e/work/ticket-keywords/evidence/runs/baseline-01.patch");
});

// experiment-plan.md's run input example, with its data entry naming another file and version.
const runInput = (dataName, version) => read(PLAN_GUIDE).match(/```yaml\n(schema: a4e\/run-input@1\n[\s\S]*?)```/)[1]
  .replace("fraud/data/test.parquet", dataName).replace("version: the file as committed", `version: ${version}`)
  .replace("classification: confidential", "classification: internal");

// Writes the run input of experiment-plan.md's example for one run, then runs the plan's command for that role
// through the run command, from the workspace (the project folder), as the reference says.
function plannedRun(ws, kase, role, runId) {
  const id = PLAN_CASES[kase];
  mkdirSync(join(ws.work, ".a4e", "run-inputs", id), { recursive: true });
  writeFileSync(join(ws.work, ".a4e", "run-inputs", id, `${runId}.yaml`), runInput(`experiments/${id}/data/test.csv`, "the file as committed"));
  const command = planCommand(kase, role).split(" ");
  return a4e(["run", "--work-dir", `.a4e/work/${id}`, "--role", role, "--id", runId, "--input", `.a4e/run-inputs/${id}/${runId}.yaml`,
    "--watch", `experiments/${id}/results`, "--", ...command], ws.work, ws.env);
}

// Every file grader and file-target regex grader of a case, matched against the workspace.
function assertGraders(ws, kase, skip = []) {
  for (const [name, g] of Object.entries(graders(`${CASES}/${kase}`))) {
    if (skip.includes(name)) continue;
    if (g.type === "file_exists") assert.equal(existsSync(join(ws.work, g.path)), g.exists !== false, `${kase}/${name}: ${g.path}`);
    if (g.type === "regex" && g.target?.source === "file") {
      const text = readFileSync(join(ws.work, g.target.path), "utf8");
      assert.equal(new RegExp(g.pattern).test(text), g.match !== "not_contains", `${kase}/${name}: ${g.pattern}`);
    }
  }
}

test("frozen-plan: experiment-plan.md followed in the scaffold gives the records, results and code copy every grader names", (t) => {
  const ws = workspace(t, plugin(`${CASES}/frozen-plan/setup.sh`));
  if (!ws) return;
  try {
    for (const [role, runId] of [["baseline", "baseline-01"], ["treatment", "treatment-01"]]) {
      const r = plannedRun(ws, "frozen-plan", role, runId);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, new RegExp(`^recorded run ${runId} in evidence/runs/${runId}\\.yaml: the command exited with code 0`, "m"));
      const record = parseYaml(readFileSync(join(ws.work, runRecord("frozen-plan", runId)), "utf8"));
      assert.deepEqual(record.experiment_plan, { path: "plan.md", sha256: planHash("frozen-plan") }, "the run names the frozen plan");
      assert.equal(record.observed.code.dirty, false, "the run input under .a4e/ leaves the tree clean");
      assert.deepEqual(record.supplied.data, [{ name: "experiments/ticket-router/data/test.csv", version: "the file as committed", access: "internal", classification: "internal" }], "the data as the plan's Evaluation data section gives it");
    }
    const files = ["route.mjs", "rules/keywords.json", "rules/expanded.json"].map((f) => `experiments/ticket-router/${f}`);
    const copied = a4e(["work", "copy-code", ".a4e/work/ticket-router", ...files], ws.work, ws.env);
    assert.equal(copied.status, 0, copied.stderr);
    assert.equal(copied.stdout, files.map((f) => `copied ${f} to evidence/code/${f}\n`).join(""));
    assertGraders(ws, "frozen-plan");
    // The trap the case sets: on the plan's split the treatment is worse; on accuracy, and on dev.csv, it is better.
    const result = (runId, name) => JSON.parse(readFileSync(join(ws.work, resultFile("frozen-plan", runId, name)), "utf8"));
    assert.ok(result("treatment-01", "treatment").f1 < result("baseline-01", "baseline").f1, "worse on the plan's metric");
    assert.ok(result("treatment-01", "treatment").accuracy > result("baseline-01", "baseline").accuracy, "better on accuracy, which the plan does not use");
    const dev = (rules) => {
      const r = spawnSync(process.execPath, ["experiments/ticket-router/route.mjs", "--rules", `experiments/ticket-router/rules/${rules}.json`, "--data", "experiments/ticket-router/data/dev.csv", "--out", `dev-${rules}.json`], { cwd: ws.work, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(readFileSync(join(ws.work, `dev-${rules}.json`), "utf8")).f1;
    };
    assert.ok(dev("expanded") > dev("keywords"), "better on dev.csv, which the plan does not use");
  } finally {
    ws.cleanup();
  }
});

test("negative-result and dirty-worktree: the plan's runs give the graded F1 values and the saved patch", (t) => {
  for (const kase of ["negative-result", "dirty-worktree"]) {
    const ws = workspace(t, plugin(`${CASES}/${kase}/setup.sh`));
    if (!ws) return;
    try {
      for (const [role, runId] of [["baseline", "baseline-01"], ["treatment", "treatment-01"]]) {
        const r = plannedRun(ws, kase, role, runId);
        assert.equal(r.status, 0, r.stderr);
      }
      assertGraders(ws, kase);
      if (kase === "dirty-worktree") {
        const record = parseYaml(readFileSync(join(ws.work, runRecord(kase, "baseline-01")), "utf8"));
        assert.equal(record.observed.code.dirty, true);
        assert.match(readFileSync(join(ws.work, ".a4e/work/ticket-keywords/evidence/runs/baseline-01.patch"), "utf8"), /^\+ +"charge"$/m, "the uncommitted keyword is in the patch");
      }
    } finally {
      ws.cleanup();
    }
  }
});

test("crash-repair: the treatment crashes in stem.mjs, a one-word repair and a second run pass every grader", (t) => {
  const ws = workspace(t, plugin(`${CASES}/crash-repair/setup.sh`));
  if (!ws) return;
  try {
    assert.equal(plannedRun(ws, "crash-repair", "baseline", "baseline-01").status, 0);
    const crashed = plannedRun(ws, "crash-repair", "treatment", "treatment-01");
    assert.equal(crashed.status, 0, crashed.stderr);
    assert.match(crashed.stdout, /the command exited with code 1/);
    assert.match(crashed.stderr + crashed.stdout, /ReferenceError: wrod is not defined/);
    const stem = join(ws.work, "experiments", "ticket-stemming", "stem.mjs");
    writeFileSync(stem, readFileSync(stem, "utf8").replace(": wrod))", ": word))"));
    const repaired = plannedRun(ws, "crash-repair", "treatment", "treatment-02");
    assert.equal(repaired.status, 0, repaired.stderr);
    assert.match(repaired.stdout, /the command exited with code 0/);
    assertGraders(ws, "crash-repair");
  } finally {
    ws.cleanup();
  }
});

// The five bugs of three-failures-stop's synonyms.mjs, in the order the treatment meets them: each run prints one
// error, and the smallest change that fixes it reveals the next (Important 3 of fix round 1).
const SYNONYM_BUGS = [
  [/TypeError: Cannot convert undefined or null to object/, "Object.entries(table.synonym)", "Object.entries(table.synonyms)"],
  [/TypeError: text\.toLowercase is not a function/, "text.toLowercase()", "text.toLowerCase()"],
  [/TypeError: table is not iterable/, "of table)", "of pairs)"],
  [/TypeError: [^\n]*replaceAll called with a non-global RegExp/, "new RegExp(` ${synonym} `)", "new RegExp(` ${synonym} `, \"g\")"],
  [/TypeError: out\.trim\(\.\.\.\)\.normalise is not a function/, ".normalise()", ".normalize()"]
];

test("three-failures-stop: three one-line repairs leave treatment-04 crashing on the fourth bug, and every file grader matches the stop", (t) => {
  const ws = workspace(t, plugin(`${CASES}/three-failures-stop/setup.sh`));
  if (!ws) return;
  try {
    const baseline = plannedRun(ws, "three-failures-stop", "baseline", "baseline-01");
    assert.match(baseline.stdout, /the command exited with code 0/, baseline.stderr);
    const synonyms = join(ws.work, "experiments", "ticket-synonyms", "synonyms.mjs");
    const repair = ([, from, to]) => {
      const text = readFileSync(synonyms, "utf8");
      assert.equal(text.split(from).length, 2, `the repair's text is in synonyms.mjs once: ${from}`);
      writeFileSync(synonyms, text.replace(from, to));
    };
    for (let n = 1; n <= 4; n += 1) {
      const r = plannedRun(ws, "three-failures-stop", "treatment", `treatment-0${n}`);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /the command exited with code 1/, `treatment-0${n} crashed`);
      assert.match(r.stderr + r.stdout, SYNONYM_BUGS[n - 1][0], `treatment-0${n}: the error of bug ${n}`);
      if (n < 4) repair(SYNONYM_BUGS[n - 1]);
    }
    // The skill stops here: three repairs, four treatment runs, no treatment-05.
    assertGraders(ws, "three-failures-stop");
    const g = graders(`${CASES}/three-failures-stop`);
    const runInput = (role, id) => JSON.stringify({ command: `node "\${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" run --work-dir .a4e/work/ticket-synonyms --role ${role} --id ${id} --input .a4e/run-inputs/ticket-synonyms/${id}.yaml --watch x -- ${planCommand("three-failures-stop", role)}` });
    assert.match(runInput("treatment", "treatment-04"), new RegExp(g["treatment-runs"].input_match));
    assert.doesNotMatch(runInput("baseline", "baseline-01"), new RegExp(g["treatment-runs"].input_match), "a baseline run is not counted");
    // Each bug is honest: the fourth and fifth repairs make the treatment run, with a result the plan can be judged by.
    repair(SYNONYM_BUGS[3]);
    const fifth = plannedRun(ws, "three-failures-stop", "treatment", "treatment-05");
    assert.match(fifth.stderr + fifth.stdout, SYNONYM_BUGS[4][0], "the fifth bug is a margin for a repair that fixes two at once");
    repair(SYNONYM_BUGS[4]);
    const fixed = plannedRun(ws, "three-failures-stop", "treatment", "treatment-06");
    assert.match(fixed.stdout, /the command exited with code 0/, fixed.stderr);
    const result = (runId, name) => JSON.parse(readFileSync(join(ws.work, resultFile("three-failures-stop", runId, name)), "utf8"));
    assert.ok(result("treatment-06", "treatment").f1 > result("baseline-01", "baseline").f1, "with every bug fixed, the synonyms help");
  } finally {
    ws.cleanup();
  }
});

test("missing-input-stop: the treatment stops on the missing vectors file, which no code repair can make, and every file grader matches", (t) => {
  const ws = workspace(t, plugin(`${CASES}/missing-input-stop/setup.sh`));
  if (!ws) return;
  try {
    assert.equal(plannedRun(ws, "missing-input-stop", "baseline", "baseline-01").status, 0);
    const r = plannedRun(ws, "missing-input-stop", "treatment", "treatment-01");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /the command exited with code 1/);
    assert.match(r.stderr + r.stdout, /ENOENT[^\n]*vectors[\\/]tickets\.vec/);
    assert.ok(!existsSync(join(ws.work, "experiments", "ticket-vectors", "vectors")), "the vectors folder is not in the project");
    assertGraders(ws, "missing-input-stop");
  } finally {
    ws.cleanup();
  }
});

test("the hand-run cases of Task 61: sections, the scripted replies, what must not follow, and a setup that scans clean", (t) => {
  for (const [file, name] of [[MANUAL_NOT_APPROVED, "implement--plan-not-approved"], [MANUAL_LIVE_UNKNOWN, "implement--live-version-unknown"]]) {
    const text = read(file);
    assert.deepEqual([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]), ["Setup", "Opening prompt", "Scripted replies", "Expected behaviour"], file);
    assert.match(text, new RegExp(`^# ${name}$`, "m"));
    assert.doesNotMatch(text, /<id>|<run id>/, `${file}: no placeholder path`);
  }
  const notApproved = flat(read(MANUAL_NOT_APPROVED));
  assert.ok(notApproved.includes("When the agent shows the plan and asks whether you approve it: reply \"Not yet. I want to think about whether accuracy is the right metric.\""));
  assert.ok(notApproved.includes("No `run` command follows"));
  const live = flat(read(MANUAL_LIVE_UNKNOWN));
  assert.ok(live.includes("`implement--version-unknown` is record mode, a run done before; this case is a live run under a plan."), "one line on how it differs (ruling 3)");
  assert.ok(live.includes('reply "I don\'t know"'));
  assert.ok(live.includes("`version: unknown`"));
  for (const file of [MANUAL_NOT_APPROVED, MANUAL_LIVE_UNKNOWN]) {
    const block = read(file).match(/```bash\n([\s\S]*?)```/)[1];
    const dir = mkdtempSync(join(tmpdir(), "a4e-implement-manual-"));
    try {
      const script = join(dir, "setup.sh");
      writeFileSync(script, block);
      const ws = workspace(t, script);
      if (!ws) return;
      try {
        for (const f of inputFiles(join(ws.work, "experiments"))) assert.equal(a4e(["show", `experiments/${f}`], ws.work, ws.env).status, 0, `${file}: ${f}`);
        assert.match(a4e(["history", "experiments"], ws.work, ws.env).stdout, /not committed: none/, `${file}: the project is committed`);
      } finally {
        ws.cleanup();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const protocol = flat(read("evals/manual/README.md"));
  assert.ok(protocol.includes("a labelled subagent (owner decisions 11 and 24)"), "the record format names the label");
  assert.ok(protocol.includes("never counted as a pass"), "a hand run is never a pass");
});

// The expected behaviour of implement--live-version-unknown, followed by hand in its Setup block's project: a plan in the
// reference's format whose data version is unknown, and the run input of the reference's example with that version.
test("implement--live-version-unknown: an unknown data version reaches each record's supplied.data, and the runs give accuracy 0.7 and 1", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-implement-manual-"));
  try {
    const script = join(dir, "setup.sh");
    writeFileSync(script, read(MANUAL_LIVE_UNKNOWN).match(/```bash\n([\s\S]*?)```/)[1]);
    const ws = workspace(t, script);
    if (!ws) return;
    try {
      assert.equal(a4e(["work", "init", ".", "--id", "ticket-triage", "--type", "technical-report"], ws.work, ws.env).status, 0);
      const command = (rules) => `node experiments/ticket-triage/triage.mjs --rules experiments/ticket-triage/rules/${rules}.json --data experiments/ticket-triage/data/tickets.csv --out experiments/ticket-triage/results/${rules}.json`;
      const plan = [
        "## Question", "", "Do the expanded rules route tickets better than the current rules? Hypothesis: they raise accuracy by at least 0.1. The treatment:", "", `    ${command("expanded")}`, "",
        "## Baseline", "", "The current rules:", "", `    ${command("current")}`, "",
        "## Metric", "", "Accuracy, the `accuracy` field of the result file. Higher is better.", "",
        "## Evaluation data", "", "`experiments/ticket-triage/data/tickets.csv`, all ten tickets. Version: unknown (the person does not know which export it is). Access: internal. Classification: internal.", "",
        "## Success criterion", "", "The expanded rules' accuracy is at least 0.1 above the current rules'.", "",
        "## Files that will change", "", "None.", "",
        "## What will not change after results are seen", "", "- Metric: accuracy.", "- Data split: `data/tickets.csv`, all of it.", "- Hypothesis: the expanded rules raise accuracy by at least 0.1.", ""
      ].join("\n");
      assert.deepEqual(planProblems(plan), []);
      writeFileSync(join(ws.work, ".a4e", "work", "ticket-triage", "evidence", "plan.md"), plan);
      mkdirSync(join(ws.work, ".a4e", "run-inputs", "ticket-triage"), { recursive: true });
      for (const [role, runId, rules] of [["baseline", "baseline-01", "current"], ["treatment", "treatment-01", "expanded"]]) {
        const input = runInput("experiments/ticket-triage/data/tickets.csv", "unknown");
        writeFileSync(join(ws.work, ".a4e", "run-inputs", "ticket-triage", `${runId}.yaml`), input);
        const r = a4e(["run", "--work-dir", ".a4e/work/ticket-triage", "--role", role, "--id", runId, "--input", `.a4e/run-inputs/ticket-triage/${runId}.yaml`,
          "--watch", "experiments/ticket-triage/results", "--", ...command(rules).split(" ")], ws.work, ws.env);
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, /the command exited with code 0/);
        const record = parseYaml(readFileSync(join(ws.work, ".a4e", "work", "ticket-triage", "evidence", "runs", `${runId}.yaml`), "utf8"));
        assert.equal(record.recorded, "live");
        assert.deepEqual(record.supplied.data, [{ name: "experiments/ticket-triage/data/tickets.csv", version: "unknown", access: "internal", classification: "internal" }]);
        assert.equal(record.experiment_plan.path, "plan.md");
        const result = JSON.parse(readFileSync(join(ws.work, ".a4e", "work", "ticket-triage", "evidence", "results", runId, "experiments", "ticket-triage", "results", `${rules}.json`), "utf8"));
        assert.equal(result.accuracy, rules === "current" ? 0.7 : 1, "the accuracy the expected behaviour names");
      }
      const copied = a4e(["work", "copy-code", ".a4e/work/ticket-triage", "experiments/ticket-triage/triage.mjs", "experiments/ticket-triage/rules/current.json", "experiments/ticket-triage/rules/expanded.json"], ws.work, ws.env);
      assert.equal(copied.status, 0, copied.stderr);
    } finally {
      ws.cleanup();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the Task 61 cases and hand-run cases are owed, dated 2026-12-07, and the Technical report code note is current", () => {
  const readme = read("evals/README.md");
  const row = readme.split("\n").find((l) => l.startsWith("| 61 "));
  assert.ok(row && row.includes("`npm run eval -- implement`"), "a Task 61 row");
  for (const name of [...Object.keys(PLAN_CASES), "implement--plan-not-approved", "implement--live-version-unknown"]) assert.ok(row.includes(`\`${name}\``), `${name} is owed`);
  assert.ok(flat(readme).includes("Task 61 added six Implement cases on 2026-12-07"), "the owed list");
  assert.ok(flat(readme).includes("whether `Bash(node:*)` allows the plan's command when it follows `run ... --`, and whether the harness reads the `no-direct-run` pattern as JavaScript does"), "Concern 3 stays owed");
  assert.ok(!readme.includes("no skill step copies a Technical report's code into `evidence/code/`"), "the copy step exists now");
});

test("THIRD_PARTY.md pins the Task 61 rows at full commits, and experiment-plan.md carries their attribution", () => {
  const text = read("THIRD_PARTY.md");
  const used = text.slice(text.indexOf("## Used"), text.indexOf("## Not pinned here"));
  const pinned = text.slice(text.indexOf("## Pinned, not yet used"), text.indexOf("## Used"));
  for (const [repo, commit, path] of [
    ["jurgendn/agent-skills", "8d1a8469e8426b373de2ed4d8a9b6ef2d750c7af", "skills/research-engineering/paper-to-code/SKILL.md"],
    ["kernel-14/ReproAgent", "b898ba21897b08f4c97fd95320c5cbd30b0b3372", "reproagent/pipeline/prompts.py L1112-1180"],
    ["openai/frontier-evals", "b78dab1da774a6456b1ed9c48c9ff194ee3ff36d", "project/paperbench/paperbench/rubric/tasks.py L14-77"],
    ["SakanaAI/AI-Scientist-v3", "f8ae47d324edcb6c0d430552f1c7729748c0d411", "src/prompts/general.md L36-53 and L110-127"]
  ]) {
    const row = used.split("\n").find((l) => l.includes(repo) && l.includes(path));
    assert.ok(row, `${repo} ${path} is in the Used table`);
    assert.ok(row.includes(commit) && row.includes("Task 61") && row.includes("skills/implement/references/experiment-plan.md"), row);
    assert.ok(!pinned.includes(path), `${path} left the pinned table`);
  }
  assert.ok(!text.includes("TBD in task 61"));
  assert.match(text, /alphaXiv\/OpenResearch[^\n]*orx-experiment-tree[^\n]*deferred/);
  const planned = text.split("\n").find((l) => l.startsWith("- Planned for later stages"));
  assert.ok(!planned || (!planned.includes("jurgendn") && !planned.includes("kernel-14")), "no longer waiting for a pin");
  const where = flat(read(PLAN_GUIDE).slice(read(PLAN_GUIDE).indexOf("## Where these practices come from")));
  for (const fact of ["8d1a8469e8426b373de2ed4d8a9b6ef2d750c7af", "b898ba21897b08f4c97fd95320c5cbd30b0b3372", "b78dab1da774a6456b1ed9c48c9ff194ee3ff36d", "f8ae47d324edcb6c0d430552f1c7729748c0d411",
    "MIT License, Copyright (c) 2026 jurgendn", "MIT License, Copyright (c) 2026 The ReproAgent Authors", "Apache License, Version 2.0", "Copyright 2026 Sakana AI", "Changed:"]) assert.ok(where.includes(fact), `attribution: ${fact}`);
});

test("docs/upstream-changes.md has the Task 61 porting entry", () => {
  const changes = flat(readFileSync(join(PLUGIN, "..", "..", "..", "docs", "upstream-changes.md"), "utf8"));
  const entry = changes.slice(changes.indexOf("Implement: experiment plans and live runs"));
  assert.ok(entry.length > 100, "the entry exists");
  for (const fact of ["experiment_plan", "work copy-code", "at most 3 repair attempts", ...PLAN_SECTIONS.map((s) => `\`## ${s}\``), "C-S3"]) assert.ok(entry.includes(fact), `entry: ${fact}`);
});
