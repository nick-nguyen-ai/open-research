// `npm run calibrate` (Task 58). Every test replaces `claude` with a stub script written to a temp folder and run with
// node, so the real claude never starts and no model is called. The stub answers `--version`, logs every invocation
// (its arguments, folder and prompt), and replies as `claude -p --output-format json` does, with a cost the test sets.
// Cases come from a small cases.yaml in a temp folder whose bases are the real ones, so each case is still built
// through inject and checked with its own as_of date.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadCases } from "../inject.mjs";
import { main, MODEL, REVIEWER_AGENT } from "../calibrate.mjs";
import { main as scoreMain } from "../score.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const REPO = resolve(HERE, "..", "..");
const PLUGIN = join(REPO, "toolkit", "plugins", "a4e");
const STANDARD = join(PLUGIN, "standard");
const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
const ALL = loadCases(join(HERE, "cases.yaml"));

const temps = [];
test.after(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});
const temp = (prefix = "a4e-calibrate-") => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

const STUB = `
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
if (args[0] === "--version") { process.stdout.write("2.1.331 (Claude Code)\\n"); process.exit(0); }
const cfg = JSON.parse(readFileSync(process.env.STUB_CONFIG, "utf8"));
let input = "";
for await (const chunk of process.stdin) input += chunk;
appendFileSync(process.env.STUB_LOG, JSON.stringify({ args, cwd: process.cwd(), input }) + "\\n");
const sandbox = /^Sandbox: (.+)$/m.exec(input)[1].trim();
const list = JSON.parse(readFileSync(join(sandbox, "checks.json"), "utf8"));
const failing = cfg.failing ?? [];
const output = {
  checks: list.map((c) => ({
    id: c.id, interpretation: "How this check reads here", expects: "what it expects", shows: "what it shows",
    pass: !failing.includes(c.id), evidence: ["index.md"],
    ...(failing.includes(c.id) ? { what: c.id + " what", where: c.id + " where", fix: c.id + " fix" } : {})
  })),
  dimensions: Object.fromEntries(["soundness", "evidence", "clarity", "usefulness"].map((d) => [d, { score: 3, rationale: d + " rationale text", improvement: d + " improvement text" }])),
  summary: "A short summary of the review."
};
const reply = { type: "result", subtype: "success", is_error: false, duration_ms: 90000, result: cfg.mode === "invalid" ? "This is not JSON." : JSON.stringify(output), modelUsage: { "claude-opus-5-5": {} } };
if (cfg.mode !== "nocost") reply.total_cost_usd = cfg.cost ?? 1;
process.stdout.write(JSON.stringify(reply));
`;

// A fresh world: the stub, its config and log, a cases.yaml of the named cases, a run root, a reports folder, an empty
// gold folder and a sessions home, each in a temp folder.
function world(ids, cfg = {}) {
  const dir = temp();
  const stub = join(dir, "claude-stub.mjs");
  writeFileSync(stub, STUB);
  const config = join(dir, "stub.json");
  writeFileSync(config, JSON.stringify(cfg));
  const log = join(dir, "stub.log");
  writeFileSync(log, "");
  const casesFile = join(dir, "cases.yaml");
  const picked = ids.map((id) => {
    const c = ALL.find((x) => x.id === id);
    assert.ok(c, `cases.yaml has ${id}`);
    const { dir: _d, ...entry } = c;
    return entry;
  });
  writeFileSync(casesFile, checks.stringifyYaml(picked));
  const goldDir = join(dir, "gold");
  cpSync(join(HERE, "gold"), goldDir, { recursive: true });
  const out = [];
  const err = [];
  const deps = {
    claude: [process.execPath, stub], env: { ...process.env, STUB_CONFIG: config, STUB_LOG: log },
    casesFile, casesRoot: HERE, goldDir, repoDir: REPO, reportsDir: join(dir, "reports"), home: join(dir, "home"),
    now: () => new Date("2026-12-07T10:00:00Z"),
    stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) }
  };
  return {
    dir, deps, runRoot: join(dir, "runs"), config, out, err,
    calls: () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)),
    setConfig: (c) => writeFileSync(config, JSON.stringify(c))
  };
}

const NOTE_CLEAN = "note-clean-1-clean";
const NOTE_OVERCLAIM = "note-clean-1-overclaim";
const TR_CLEAN = "tr-clean-1-clean";
const NOTE_SECRET = "note-clean-1-secret";
const hash12 = (dir) => checks.loadStandard(dir).sha256.slice(0, 12);

// Every run folder under <runRoot>/<hash12>/<session>/<case>/, with its run.json.
function runFolders(runRoot, hash) {
  const base = join(runRoot, hash);
  if (!existsSync(base)) return [];
  return readdirSync(base).filter((s) => /^\d{8}T\d{6}Z-[0-9a-f]{6}$/.test(s)).flatMap((s) =>
    readdirSync(join(base, s)).filter((c) => c !== "standard").map((c) => ({ dir: join(base, s, c), record: JSON.parse(readFileSync(join(base, s, c, "run.json"), "utf8")) })));
}

test("--dry-run lists cases x runs x reviewers, needs no --max-cost, and calls and writes nothing", async () => {
  const w = world([NOTE_CLEAN, NOTE_OVERCLAIM, TR_CLEAN, NOTE_SECRET]);
  const code = await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "3", "--dry-run"], w.deps);
  assert.equal(code, 0, w.err.join(""));
  const text = w.out.join("");
  // A Note asks for one reviewer and a Technical report for two: (1 + 1 + 2) x 3 runs.
  assert.match(text, /planned invocations: 12 \(3 reviewer cases x 3 runs, 4 reviewers a run\)/);
  assert.match(text, /script cases checked by the validator only: 1/);
  assert.match(text, new RegExp(`claude -p --plugin-dir \\S+ --agent ${REVIEWER_AGENT} --model ${MODEL}`));
  assert.equal(w.calls().length, 0);
  assert.ok(!existsSync(w.runRoot), "no run root is created");
  assert.ok(!existsSync(w.deps.reportsDir));
});

test("a run without --dry-run needs --max-cost, and refuses unknown cases and bad flags", async () => {
  const w = world([NOTE_CLEAN]);
  const usage = async (argv, pattern) => {
    w.err.length = 0;
    assert.equal(await main(argv, w.deps), 2);
    assert.match(w.err.join(""), pattern);
  };
  await usage(["--standard-dir", STANDARD, "--run-root", w.runRoot], /--max-cost is required/);
  await usage(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--max-cost", "0"], /--max-cost must be a positive amount/);
  await usage(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--max-cost", "5", "--cases", "nope"], /no case nope/);
  await usage(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--max-cost", "5", "--runs", "0"], /--runs must be a whole number from 1 to 20/);
  await usage(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--max-cost", "5", "--arm", "reviewers"], /--arm must be scripts or scripts-and-reviewers/);
  await usage(["--run-root", w.runRoot, "--max-cost", "5"], /--standard-dir is required/);
  assert.equal(w.calls().length, 0);
});

test("a run starts each reviewer through claude -p with the plugin, the pinned model and JSON output, records each cost and writes a pilot report", async () => {
  const w = world([NOTE_CLEAN, NOTE_OVERCLAIM, TR_CLEAN, NOTE_SECRET], { cost: 0.25 });
  const code = await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "2", "--max-cost", "10"], w.deps);
  assert.equal(code, 0, w.err.join(""));
  const calls = w.calls();
  assert.equal(calls.length, 8, "(1 + 1 + 2) reviewers x 2 runs");
  for (const call of calls) {
    const at = (flag) => call.args[call.args.indexOf(flag) + 1];
    assert.equal(call.args[0], "-p");
    assert.equal(resolve(at("--plugin-dir")), resolve(PLUGIN));
    assert.equal(at("--agent"), "a4e:reviewer");
    assert.equal(at("--model"), "claude-opus-5-5");
    assert.equal(at("--output-format"), "json");
    assert.equal(at("--permission-mode"), "dontAsk");
    assert.ok(call.args.includes("--no-session-persistence"));
    assert.ok(Number(at("--max-budget-usd")) > 0);
    // The skill's own prompt, with the sandbox as the working folder: nothing from the repository is in reach.
    const sandbox = /^Sandbox: (.+)$/m.exec(call.input)[1];
    assert.equal(resolve(call.cwd), resolve(sandbox));
    assert.match(call.input, /^Sandbox: .+\nInstructions: .+reviewer-prompt\.md\nRead the instructions file first and follow it\. Reply with the one JSON object it describes and nothing else\.\n?$/);
  }
  const hash = hash12(STANDARD);
  const folders = runFolders(w.runRoot, hash);
  assert.equal(folders.length, 6, "3 reviewer cases x 2 runs");
  for (const { dir, record } of folders) {
    assert.equal(record.status, "scored");
    assert.ok(existsSync(join(dir, "scorecard.json")));
    assert.equal(record.model, "claude-opus-5-5");
    for (const inv of record.invocations) {
      assert.equal(inv.cost_usd, 0.25);
      assert.ok(existsSync(join(dir, inv.output)), "the reviewer's reply is kept in the run folder");
    }
  }
  // The script case was checked by the validator and never prepared.
  assert.ok(!folders.some((f) => f.record.case.id === NOTE_SECRET));
  const scriptRecord = JSON.parse(readFileSync(join(w.runRoot, hash, "scripts", `${NOTE_SECRET}.json`), "utf8"));
  assert.deepEqual(scriptRecord.failed, ["C-S7"]);
  const report = readFileSync(join(w.deps.reportsDir, `${hash}.md`), "utf8");
  assert.match(report, /^# Calibration report \(pilot\)/);
  assert.match(report, new RegExp(checks.loadStandard(STANDARD).sha256));
  assert.match(report, new RegExp(checks.loadStandard(STANDARD).version.criteria_version.replaceAll(".", "\\.")));
  assert.match(report, /Total reported cost: \$2\.00 over 8 reviewer invocations/);
  // The temporary sessions home and every sandbox are gone.
  assert.ok(!existsSync(w.deps.home) || readdirSync(join(w.deps.home, ".a4e", "sessions")).length === 0);
  // The score command re-scores the stored runs in the other arm without a new run.
  const out = [];
  assert.equal(await scoreMain(["--run-root", w.runRoot, "--standard-hash", hash, "--arm", "scripts"], { stdout: { write: (s) => out.push(s) }, stderr: { write: () => {} } }), 0);
  assert.match(out.join(""), /never catches a reviewer defect, by construction/);
  assert.equal(w.calls().length, 8, "re-scoring started nothing");
});

test("--max-cost stops before an invocation once the running total reaches the limit, and the stopped run stays in the report", async () => {
  const w = world([NOTE_CLEAN, TR_CLEAN], { cost: 1 });
  const code = await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "1.5"], w.deps);
  assert.equal(code, 1, "stopped at the limit");
  assert.equal(w.calls().length, 2, "the Note's reviewer and the report's first reviewer; the second would start at $2.00");
  assert.equal(Number(w.calls()[1].args[w.calls()[1].args.indexOf("--max-budget-usd") + 1]), 0.5, "each invocation gets only what is left");
  const folders = runFolders(w.runRoot, hash12(STANDARD));
  const byCase = Object.fromEntries(folders.map((f) => [f.record.case.id, f.record]));
  assert.equal(byCase[NOTE_CLEAN].status, "scored");
  assert.equal(byCase[TR_CLEAN].status, "stopped");
  assert.equal(byCase[TR_CLEAN].invocations.length, 1);
  assert.match(w.out.join(""), /stopped: the running total \$2\.00 reached --max-cost \$1\.50/);
  // A stopped calibration's report goes under the run root, never to the complete report's path.
  assert.ok(!existsSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`)));
  assert.deepEqual(readdirSync(join(w.runRoot, hash12(STANDARD), "reports")), ["20261207T100000Z-scripts-and-reviewers-stopped.md"]);
  const report = readFileSync(join(w.runRoot, hash12(STANDARD), "reports", "20261207T100000Z-scripts-and-reviewers-stopped.md"), "utf8");
  assert.match(report, /stopped at the cost limit: 1/i);
});

test("a reply that is not usable is kept as an invalid run and counted in the invalid-output rate", async () => {
  const w = world([NOTE_CLEAN], { mode: "invalid", cost: 0.1 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "invalid");
  assert.match(record.reason, /not valid JSON/);
  assert.ok(!existsSync(join(dir, "scorecard.json")));
  assert.equal(readFileSync(join(dir, "reviewer-1.json"), "utf8"), "This is not JSON.", "kept exactly as returned");
  assert.match(readFileSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`), "utf8"), /Invalid output: 1 of 1 \(100%\)/);
});

test("a reply without a readable cost stops the calibration, as --max-cost cannot be kept without it", async () => {
  const w = world([NOTE_CLEAN, NOTE_OVERCLAIM], { mode: "nocost" });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 1);
  assert.equal(w.calls().length, 1);
  assert.match(w.out.join(""), /stopped: invocation 1 reported no cost/);
  const [{ record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "invalid");
  assert.equal(record.invocations[0].cost_usd, null);
});

test("a report is never overwritten: the same candidate is refused before any invocation, and another candidate gets its own report", async () => {
  const w = world([NOTE_CLEAN], { cost: 0.5 });
  const argv = (std) => ["--standard-dir", std, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"];
  assert.equal(await main(argv(STANDARD), w.deps), 0, w.err.join(""));
  const first = join(w.deps.reportsDir, `${hash12(STANDARD)}.md`);
  const before = readFileSync(first, "utf8");
  assert.equal(await main(argv(STANDARD), w.deps), 2);
  assert.match(w.err.join(""), /already exists; a report is never overwritten/);
  assert.equal(w.calls().length, 1, "nothing ran the second time");
  // A candidate with a reworded prompt has a new hash and a new report beside the first.
  const candidate = join(temp(), "standard");
  cpSync(STANDARD, candidate, { recursive: true });
  appendFileSync(join(candidate, "reviewer-prompt.md"), "\nA reworded closing line for the candidate.\n");
  assert.notEqual(hash12(candidate), hash12(STANDARD));
  assert.equal(await main(argv(candidate), w.deps), 0, w.err.join(""));
  assert.ok(existsSync(join(w.deps.reportsDir, `${hash12(candidate)}.md`)));
  assert.equal(readFileSync(first, "utf8"), before, "the first report is unchanged");
});

test("a subset of cases writes its report under the run root, never into the reports folder", async () => {
  const w = world([NOTE_CLEAN, NOTE_OVERCLAIM], { cost: 0.5 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5", "--cases", NOTE_CLEAN], w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 1);
  assert.ok(!existsSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`)));
  const reports = readdirSync(join(w.runRoot, hash12(STANDARD), "reports"));
  assert.deepEqual(reports, ["20261207T100000Z-scripts-and-reviewers.md"]);
});

test("--arm scripts runs the validator only: no model, no --max-cost, and its own report", async () => {
  const w = world([NOTE_CLEAN, NOTE_SECRET]);
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--arm", "scripts"], w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 0);
  const report = readFileSync(join(w.deps.reportsDir, `${hash12(STANDARD)}-scripts.md`), "utf8");
  assert.match(report, /never catches a reviewer defect, by construction/);
});

test("a candidate whose model is not the pinned reviewer model is refused", async () => {
  const w = world([NOTE_CLEAN]);
  const candidate = join(temp(), "standard");
  cpSync(STANDARD, candidate, { recursive: true });
  const version = JSON.parse(readFileSync(join(candidate, "version.json"), "utf8"));
  writeFileSync(join(candidate, "version.json"), JSON.stringify({ ...version, model_id: "claude-sonnet-5" }, null, 2));
  assert.equal(await main(["--standard-dir", candidate, "--run-root", w.runRoot, "--max-cost", "5"], w.deps), 2);
  assert.match(w.err.join(""), /model_id claude-sonnet-5, not claude-opus-5-5/);
  assert.equal(w.calls().length, 0);
});
