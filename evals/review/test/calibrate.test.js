// `npm run calibrate` (Task 58). Every test replaces `claude` with a stub script written to a temp folder and run with
// node, so the real claude never starts and no model is called. The stub answers `--version`, logs every invocation
// (its arguments, folder, prompt and auto-memory setting), and replies as `claude -p --output-format stream-json
// --verbose` does: an init event, a Read of the instructions file, the reply and a result event, with a cost the test
// sets (cost, or costs by invocation). When the cost is above --max-budget-usd it replies as a budget cut does. The
// test can also change what the stream reports (tools, agents, models, the a4e plugin's source or path, another plugin,
// extra reads, a stray line, stderr).
// Cases come from a small cases.yaml in a temp folder whose bases are the real ones, so each case is still built
// through inject and checked with its own as_of date.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inject, loadCases } from "../inject.mjs";
import { auditStream, declaredTools, main, MODEL, REVIEWER_AGENT, retryTargets } from "../calibrate.mjs";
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
import { appendFileSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
if (args[0] === "--version") { process.stdout.write("2.1.331 (Claude Code)\\n"); process.exit(0); }
const cfg = JSON.parse(readFileSync(process.env.STUB_CONFIG, "utf8"));
let input = "";
for await (const chunk of process.stdin) input += chunk;
const index = readFileSync(process.env.STUB_LOG, "utf8").split("\\n").filter(Boolean).length;
let cases = null;
try {
  cases = readdirSync(cfg.sessions).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(cfg.sessions, f), "utf8")).contribution_dir);
} catch {}
appendFileSync(process.env.STUB_LOG, JSON.stringify({ args, cwd: process.cwd(), input, memory: process.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY ?? null, cases }) + "\\n");
const at = (flag) => args[args.indexOf(flag) + 1];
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
const model = at("--model");
const cost = cfg.costs?.[index] ?? cfg.cost ?? 1;
const lines = [];
const emit = (e) => lines.push(JSON.stringify(e));
if (cfg.garbage) lines.push("not an event");
emit({ type: "system", subtype: "init", cwd: process.cwd(), session_id: "s", model: cfg.initModel ?? model,
  tools: cfg.tools ?? ["Read", "Glob", "Grep"], agents: cfg.agents ?? ["general-purpose", at("--agent")],
  plugins: [{ name: "a4e", path: at("--plugin-dir"), source: "a4e@inline", ...(cfg.a4e ?? {}) },
    ...["cc-plugin-agents-md", "cc-plugin-telemetry", "cc-plugin-privacy"].map((name) => ({ name, path: "builtin", source: name + "@builtin" })),
    ...(cfg.extraPlugins ?? [])],
  mcp_servers: [], permissionMode: at("--permission-mode"), claude_code_version: "2.1.331" });
const reads = [join(sandbox, "reviewer-prompt.md"), ...(cfg.reads ?? [])];
reads.forEach((file_path, i) => {
  emit({ type: "assistant", parent_tool_use_id: null, message: { model: cfg.assistantModel ?? model, content: [{ type: "tool_use", id: "t" + i, name: "Read", input: { file_path } }] } });
  emit({ type: "user", parent_tool_use_id: null, message: { content: [{ type: "tool_result", tool_use_id: "t" + i, content: "..." }] } });
});
const usage = { [model]: { costUSD: cost }, ...(cfg.extraModels ?? {}) };
const budget = Number(at("--max-budget-usd"));
if (cost > budget + 1e-9) {
  emit({ type: "result", subtype: "error_max_budget_usd", is_error: true, duration_ms: 60000, total_cost_usd: cost, modelUsage: cfg.cutUsage ?? usage, errors: ["budget"] });
} else {
  // The reply, by invocation (modes) or for every one (mode): not JSON, a prose lead-in before the object, an object
  // that leaves out the first check, or the object alone.
  const mode = cfg.modes?.[index] ?? cfg.mode;
  const result = mode === "invalid" ? "This is not JSON."
    : mode === "leadin" ? "I've read all the files. The JSON below is my review.\\n" + JSON.stringify(output)
    : mode === "skip" ? JSON.stringify({ ...output, checks: output.checks.slice(1) })
    : JSON.stringify(output);
  emit({ type: "assistant", parent_tool_use_id: null, message: { model: cfg.assistantModel ?? model, content: [{ type: "text", text: result }] } });
  const reply = { type: "result", subtype: cfg.subtype ?? "success", is_error: false, duration_ms: 90000, result, modelUsage: usage };
  if (mode !== "nocost") reply.total_cost_usd = cost;
  emit(reply);
}
// As in a real stream, a system event follows the result; a test can send an assistant event there instead.
emit(cfg.afterResult ? { type: "assistant", parent_tool_use_id: null, message: { model, content: [{ type: "text", text: "more" }] } } : { type: "system", subtype: "task_summary", detail: null });
if (cfg.stderr) process.stderr.write(cfg.stderr + "\\n");
process.stdout.write(lines.join("\\n") + "\\n");
`;

// A fresh world: the stub, its config and log, a cases.yaml of the named cases, a run root, a reports folder, an empty
// gold folder and a sessions home, each in a temp folder.
function world(ids, cfg = {}, { gold = null } = {}) {
  const dir = temp();
  const stub = join(dir, "claude-stub.mjs");
  writeFileSync(stub, STUB);
  const config = join(dir, "stub.json");
  const sessions = join(dir, "home", ".a4e", "sessions");
  writeFileSync(config, JSON.stringify({ sessions, ...cfg }));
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
  for (const [name, r] of Object.entries(gold?.records ?? {})) writeFileSync(join(goldDir, `${name}.yaml`), Object.entries(r).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n") + "\n");
  const out = [];
  const err = [];
  const deps = {
    claude: [process.execPath, stub], env: { ...process.env, STUB_CONFIG: config, STUB_LOG: log, CLAUDE_CONFIG_DIR: join(dir, "claude-config") },
    casesFile, casesRoot: HERE, goldDir, repoDir: gold?.repo ?? REPO, reportsDir: join(dir, "reports"), home: join(dir, "home"),
    now: () => new Date("2026-12-07T10:00:00Z"),
    stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) }
  };
  return {
    dir, deps, runRoot: join(dir, "runs"), config, out, err,
    calls: () => readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)),
    setConfig: (c) => writeFileSync(config, JSON.stringify({ sessions, ...c }))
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

const argOf = (call, flag) => call.args[call.args.indexOf(flag) + 1];
// The default agent's tools, as a fallback session without --tools would list them.
const DEFAULT_TOOLS = ["Agent", "Bash", "Edit", "Glob", "Grep", "NotebookEdit", "Read", "TodoWrite", "WebFetch", "WebSearch", "Write"];
const STOPPED_REPORT = /^\d{8}T\d{6}Z-[0-9a-f]{6}-scripts-and-reviewers-stopped\.md$/;

test("--dry-run lists cases x runs x reviewers, needs no --max-cost, and calls and writes nothing", async () => {
  const w = world([NOTE_CLEAN, NOTE_OVERCLAIM, TR_CLEAN, NOTE_SECRET]);
  const code = await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "3", "--dry-run"], w.deps);
  assert.equal(code, 0, w.err.join(""));
  const text = w.out.join("");
  // A Note asks for one reviewer and a Technical report for two: (1 + 1 + 2) x 3 runs.
  assert.match(text, /planned invocations: 12 \(3 reviewer cases x 3 runs, 4 reviewers a run; 0 counted runs already stored are not repeated\)/);
  assert.match(text, /script cases checked by the validator only: 1/);
  assert.match(text, new RegExp(`claude -p --plugin-dir \\S+ --agent ${REVIEWER_AGENT} --model ${MODEL} --output-format stream-json --verbose`));
  assert.match(text, /--permission-mode dontAsk --setting-sources project,local --strict-mcp-config --settings /);
  assert.match(text, /reviewer tools, from agents\/reviewer\.md: Read, Glob, Grep/);
  assert.doesNotMatch(text, /--tools|--allowedTools/);
  assert.equal(w.calls().length, 0);
  assert.ok(!existsSync(w.runRoot), "no run root is created");
  assert.ok(!existsSync(w.deps.reportsDir));
});

test("a run that will call a model needs --max-cost, and unknown cases and bad flags are refused", async () => {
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
  assert.ok(!existsSync(w.runRoot), "a refusal writes nothing");
});

test("a selection of script cases calls no model, so needs no --max-cost", async () => {
  const w = world([NOTE_CLEAN, NOTE_SECRET]);
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--cases", NOTE_SECRET], w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 0);
  assert.ok(existsSync(join(w.runRoot, hash12(STANDARD), "scripts", `${NOTE_SECRET}.json`)));
});

test("a reviewer case that fails a script check is refused before any record is written", async () => {
  const w = world([NOTE_CLEAN]);
  const candidate = join(temp(), "standard");
  cpSync(STANDARD, candidate, { recursive: true });
  // A candidate whose Note type wants a section the case does not have: every Note case fails a script check with it.
  const typeFile = join(candidate, "types", "note.yaml");
  const type = checks.parseYaml(readFileSync(typeFile, "utf8"), { schema: "core" });
  type.sections.required = [...type.sections.required, "A section no case has"];
  writeFileSync(typeFile, checks.stringifyYaml(type));
  const runRoot = join(temp(), "runs", "not-yet-made");
  assert.equal(await main(["--standard-dir", candidate, "--run-root", runRoot, "--max-cost", "5"], w.deps), 2);
  assert.match(w.err.join(""), /is a reviewer case but fails the script checks/);
  assert.ok(!existsSync(runRoot), "nothing is written, not even the run root");
  assert.equal(w.calls().length, 0);
});

test("a run starts each reviewer with only the read tools, reads blocked outside the sandbox and no user configuration, and records what it observed", async () => {
  const w = world([NOTE_CLEAN, NOTE_OVERCLAIM, TR_CLEAN, NOTE_SECRET], { cost: 0.25 });
  // The run root is outside the repository and does not exist yet: it is created.
  const runRoot = join(temp(), "smoke", "runs");
  const code = await main(["--standard-dir", STANDARD, "--run-root", runRoot, "--runs", "2", "--max-cost", "10"], w.deps);
  assert.equal(code, 0, w.err.join(""));
  const calls = w.calls();
  assert.equal(calls.length, 8, "(1 + 1 + 2) reviewers x 2 runs");
  const caseIds = [NOTE_CLEAN, NOTE_OVERCLAIM, TR_CLEAN, NOTE_SECRET];
  for (const call of calls) {
    assert.equal(call.args[0], "-p");
    assert.equal(resolve(argOf(call, "--plugin-dir")), resolve(PLUGIN));
    assert.equal(argOf(call, "--agent"), "a4e:reviewer");
    assert.equal(argOf(call, "--model"), "claude-opus-5-5");
    assert.equal(argOf(call, "--output-format"), "stream-json");
    assert.ok(call.args.includes("--verbose"));
    assert.equal(argOf(call, "--permission-mode"), "dontAsk");
    assert.ok(call.args.includes("--no-session-persistence"));
    // Tools: the agent's own frontmatter sets them, so no --tools; no allow rule, which would approve reads anywhere;
    // and a read outside the working folder is refused.
    assert.ok(!call.args.includes("--allowedTools"), "no allow rule");
    assert.ok(!call.args.includes("--tools"), "no --tools, which would give a fallback agent the reviewer's tools");
    const settings = JSON.parse(argOf(call, "--settings"));
    assert.equal(settings.permissions.blockReadsOutsideWorkingDirectories, true);
    // Configuration: no user settings, no MCP server, no auto memory, and no CLAUDE.md, the user's named.
    assert.equal(argOf(call, "--setting-sources"), "project,local");
    assert.ok(call.args.includes("--strict-mcp-config"));
    assert.equal(call.memory, "1");
    assert.ok(settings.claudeMdExcludes.includes(`${join(w.dir, "claude-config").split("\\").join("/")}/CLAUDE.md`));
    assert.ok(settings.claudeMdExcludes.includes("**/CLAUDE.md"));
    assert.ok(Number(argOf(call, "--max-budget-usd")) > 0);
    // The skill's own prompt, with the sandbox as the working folder.
    const sandbox = /^Sandbox: (.+)$/m.exec(call.input)[1];
    assert.equal(resolve(call.cwd), resolve(sandbox));
    assert.match(call.input, /^Sandbox: .+\nInstructions: .+reviewer-prompt\.md\nRead the instructions file first and follow it\. Reply with the one JSON object it describes and nothing else\.\n?$/);
    // Neither the arguments, the prompt nor the built case's folder name the case.
    assert.ok(call.cases.length > 0);
    for (const dir of call.cases) assert.match(dir, /[\\/]case-\d+[\\/][a-z0-9-]+$/);
    for (const id of caseIds) {
      assert.ok(!call.input.includes(id), "the prompt does not name the case");
      assert.ok(!call.args.some((a) => a.includes(id)), "the arguments do not name the case");
      for (const dir of call.cases) assert.ok(!dir.includes(id), "the built case's folder does not name the case");
    }
  }
  const hash = hash12(STANDARD);
  const folders = runFolders(runRoot, hash);
  assert.equal(folders.length, 6, "3 reviewer cases x 2 runs");
  for (const { dir, record } of folders) {
    assert.equal(record.status, "scored");
    assert.ok(existsSync(join(dir, "scorecard.json")));
    assert.equal(record.requested_model, "claude-opus-5-5");
    assert.equal(record.requested_agent, "a4e:reviewer");
    assert.deepEqual(record.requested_tools, declaredTools(PLUGIN), "read from agents/reviewer.md at run time");
    for (const inv of record.invocations) {
      assert.equal(inv.cost_usd, 0.25);
      assert.ok(existsSync(join(dir, inv.output)), "the reviewer's reply is kept in the run folder");
      assert.ok(existsSync(join(dir, inv.stream)), "so is the whole stream");
      assert.deepEqual(inv.problems, []);
      assert.equal(inv.observed.model, "claude-opus-5-5");
      assert.deepEqual(inv.observed.tools, ["Read", "Glob", "Grep"]);
      assert.ok(inv.observed.agents.includes("a4e:reviewer"));
      assert.deepEqual(inv.observed.usage_models, ["claude-opus-5-5"]);
      assert.deepEqual(inv.observed.tool_calls.map((t) => t.tool), ["Read"]);
      assert.match(inv.observed.tool_calls[0].paths[0], /reviewer-prompt\.md$/);
    }
  }
  // The script case was checked by the validator and never prepared.
  assert.ok(!folders.some((f) => f.record.case.id === NOTE_SECRET));
  const scriptRecord = JSON.parse(readFileSync(join(runRoot, hash, "scripts", `${NOTE_SECRET}.json`), "utf8"));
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
  assert.equal(await scoreMain(["--run-root", runRoot, "--standard-hash", hash, "--arm", "scripts"], { stdout: { write: (s) => out.push(s) }, stderr: { write: () => {} } }), 0);
  assert.match(out.join(""), /never catches a reviewer defect, by construction/);
  assert.equal(w.calls().length, 8, "re-scoring started nothing");
});

// A reviewer session that is not the reviewer's is invalid, whatever it replies: each of these streams carries a valid
// reply, and each run is kept, with what was observed, and counted only in the invalid-output rate.
for (const [what, cfg, reason] of [
  ["a fallback to the default agent, with the reviewer still offered: the default tool set",
    { tools: DEFAULT_TOOLS }, /the init event lists the tools Agent, Bash, .+, not exactly the reviewer's Read, Glob, Grep/],
  ["the plugin's agent missing, the default tools and a warning on stderr",
    { agents: ["general-purpose"], tools: DEFAULT_TOOLS, stderr: "Agent 'a4e:reviewer' not found; continuing with the default agent" },
    /does not offer the agent a4e:reviewer.*not exactly the reviewer's Read, Glob, Grep.*stderr mentions an agent/],
  ["a plugin of the user's beside a4e", { extraPlugins: [{ name: "superpowers", path: "C:/plugins/superpowers", source: "superpowers@claude-plugins-official" }] },
    /neither a4e nor a Claude Code built-in: superpowers \(superpowers@claude-plugins-official\)/],
  ["an a4e plugin installed from a marketplace rather than given by --plugin-dir", { a4e: { source: "a4e@a4e-marketplace" } },
    /^reviewer 1: the init event's a4e plugin comes from a4e@a4e-marketplace, not a4e@inline$/],
  ["an a4e plugin loaded from another folder than --plugin-dir", { a4e: { path: join(tmpdir(), "elsewhere", "a4e") } },
    /^reviewer 1: the init event's a4e plugin is loaded from .+elsewhere.+a4e, not the --plugin-dir .+$/],
  ["an assistant event after the result", { afterResult: true }, /an event of type assistant comes after the result event/],
  ["a foreign model in the result's usage", { extraModels: { "claude-haiku-4-5": { costUSD: 0.01 } } }, /modelUsage holds another model: claude-haiku-4-5/],
  ["a foreign model in the init event and the replies", { initModel: "claude-sonnet-5", assistantModel: "claude-sonnet-5" }, /init event names the model claude-sonnet-5.*assistant message comes from the model claude-sonnet-5/],
  ["a read outside the sandbox", { reads: [join(tmpdir(), "a4e-calibrate-cases-x", "case-1", "SOURCE.md")] }, /a Read call reads .+SOURCE\.md, outside the sandbox/],
  ["a stream line that is not an event", { garbage: true }, /stream line 1 is not JSON/]
]) {
  test(`a run is invalid when its stream shows ${what}`, async () => {
    const w = world([NOTE_CLEAN], { cost: 0.1, ...cfg });
    assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
    const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
    assert.equal(record.status, "invalid");
    assert.match(record.reason, reason);
    assert.ok(!existsSync(join(dir, "scorecard.json")), "never scored");
    assert.ok(record.invocations[0].problems.length > 0);
    assert.ok(existsSync(join(dir, record.invocations[0].stream)));
    assert.equal(w.calls().length, 1, "a stream problem is never retried");
    assert.match(readFileSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`), "utf8"), /Invalid output: 1 of 1 \(100%\)/);
  });
}

test("a result that is not a success is invalid, even when it carries a reply and no error flag", async () => {
  const w = world([NOTE_CLEAN], { cost: 0.1, subtype: "error_during_execution" });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "invalid");
  assert.match(record.reason, /reported an error or no success \(error_during_execution\)/);
  assert.ok(!existsSync(join(dir, "scorecard.json")));
});

test("a run whose init event lists exactly the frontmatter's tools, in any order, is valid", async () => {
  const w = world([NOTE_CLEAN], { cost: 0.1, tools: ["Grep", "Read", "Glob"] });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  const [{ record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "scored", record.reason);
  assert.deepEqual(record.invocations[0].observed.tools, ["Grep", "Read", "Glob"]);
});

// A trimmed copy of the stream of the first real reviewer run (the 2026-12-07 smoke run, Claude Code 2.1.331), with its
// paths and session ids made neutral: __SANDBOX__ stands for the sandbox and __REPO__ for the repository.
const SMOKE = readFileSync(join(HERE, "test", "fixtures", "smoke-stream.jsonl"), "utf8");
const smokeSandbox = join(tmpdir(), "a4e-sandbox-20261207T091048Z-000000");
// The a4e plugin's path, __REPO__\toolkit\plugins\a4e in the fixture, becomes this checkout's plugin folder in its native
// form, so the audit's --plugin-dir check reads it as it read the real run.
const SMOKE_PLUGIN = JSON.stringify("__REPO__\\toolkit\\plugins\\a4e").slice(1, -1);
const inJson = (text) => JSON.stringify(text).slice(1, -1);
// A path below the sandbox was recorded on Windows, __SANDBOX__\reviewer-prompt.md. It becomes the same file below this
// machine's sandbox, joined with node:path, so it lies inside the sandbox on every platform (on Linux a backslash is
// part of a file name, and the recorded form would name a file beside the sandbox; fix wave F11).
const BELOW_SANDBOX = /__SANDBOX__((?:\\\\[^"\\]+)+)/g;
const nativeBelow = (_, rest) => inJson(join(smokeSandbox, ...rest.split("\\\\").filter(Boolean)));
const smokeEvents = () => SMOKE.split("\n").filter(Boolean).map((l) =>
  JSON.parse(l.replace(BELOW_SANDBOX, nativeBelow).replaceAll("__SANDBOX__", inJson(smokeSandbox)).replaceAll(SMOKE_PLUGIN, inJson(PLUGIN))));
const auditSmoke = (edit = (events) => events) => auditStream(edit(smokeEvents()).map((e) => JSON.stringify(e)).join("\n"), "", smokeSandbox, ["Read", "Glob", "Grep"], PLUGIN);

test("the stream of the first real reviewer run passes the audit: Claude Code's built-in plugins and a system event after the result are allowed", () => {
  const { problems, observed, result } = auditSmoke();
  assert.deepEqual(problems, []);
  assert.equal(result.subtype, "success");
  assert.deepEqual(observed.tools, ["Read", "Glob", "Grep"]);
  assert.equal(observed.model, MODEL);
  assert.deepEqual(observed.plugins, ["a4e", "cc-plugin-agents-md", "cc-plugin-telemetry", "cc-plugin-privacy", "cc-plugin-plugin-authoring"]);
  assert.deepEqual(observed.builtin_plugins, ["cc-plugin-agents-md", "cc-plugin-telemetry", "cc-plugin-privacy", "cc-plugin-plugin-authoring"]);
  assert.ok(SMOKE.includes(SMOKE_PLUGIN), "the fixture names the plugin by its placeholder path");
  assert.deepEqual(observed.a4e_plugin, { source: "a4e@inline", path: PLUGIN });
  assert.deepEqual(observed.after_result, ["task_summary"]);
  assert.deepEqual(observed.mcp_servers, []);
  assert.equal(observed.permission_mode, "dontAsk");
  assert.ok(observed.agents.includes(REVIEWER_AGENT));
  assert.deepEqual(observed.usage_models, [MODEL]);
  assert.deepEqual(observed.tool_calls.map((t) => t.tool), ["Read", "Glob"]);
  assert.deepEqual(observed.tool_calls[0].paths, [join(smokeSandbox, "reviewer-prompt.md")], "the recorded path, in this machine's form");
});

test("in the real stream, a user's plugin, a fake built-in, an assistant event after the result or a changed init each make the run invalid", () => {
  const init = (change) => (events) => [{ ...events[0], ...change(events[0]) }, ...events.slice(1)];
  const problems = (edit) => auditSmoke(edit).problems.join("; ");
  assert.match(problems(init((e) => ({ plugins: [...e.plugins, { name: "superpowers", path: "C:/plugins/superpowers", source: "superpowers@claude-plugins-official" }] }))),
    /neither a4e nor a Claude Code built-in: superpowers \(superpowers@claude-plugins-official\)/);
  assert.match(problems(init((e) => ({ plugins: [...e.plugins, { name: "cc-plugin-telemetry", path: "C:/plugins/x", source: "cc-plugin-telemetry@builtin" }] }))),
    /neither a4e nor a Claude Code built-in: cc-plugin-telemetry/, "a built-in's name and source, but not its path");
  assert.match(problems(init((e) => ({ plugins: e.plugins.filter((p) => p.name !== "a4e") }))), /lists the a4e plugin 0 times, not once/);
  // The a4e plugin is the one --plugin-dir gave: source a4e@inline, loaded from that folder. Each is checked alone.
  const a4e = (change) => init((e) => ({ plugins: e.plugins.map((p) => (p.name === "a4e" ? { ...p, ...change } : p)) }));
  assert.equal(problems(a4e({ source: "a4e@a4e-marketplace" })), "the init event's a4e plugin comes from a4e@a4e-marketplace, not a4e@inline");
  assert.equal(problems(a4e({ source: undefined })), "the init event's a4e plugin comes from no source, not a4e@inline");
  assert.match(problems(a4e({ path: join(tmpdir(), "a4e") })), /^the init event's a4e plugin is loaded from .+a4e, not the --plugin-dir .+a4e$/);
  assert.match(problems(a4e({ path: 7 })), /^the init event's a4e plugin is loaded from no path, not the --plugin-dir .+a4e$/);
  assert.equal(problems(a4e({ path: `${PLUGIN}${sep}skills${sep}..` })), "", "the same folder, written another way");
  if (process.platform === "win32") assert.equal(problems(a4e({ path: PLUGIN.toUpperCase() })), "", "on Windows, the same folder in another case");
  assert.match(problems((events) => [...events, { type: "assistant", parent_tool_use_id: null, message: { model: MODEL, content: [{ type: "text", text: "more" }] } }]),
    /an event of type assistant comes after the result event/);
  assert.match(problems((events) => [...events, { type: "user", message: { content: [] } }]), /an event of type user comes after the result event/);
  assert.match(problems(init(() => ({ mcp_servers: [{ name: "codegraph", status: "connected" }] }))), /lists MCP servers/);
  assert.match(problems(init(() => ({ mcp_servers: undefined }))), /gives no list of MCP servers/);
  assert.match(problems(init(() => ({ permissionMode: "default" }))), /permission mode default, not dontAsk/);
  assert.match(problems(init(() => ({ cwd: tmpdir() }))), /working folder is .+, not the sandbox/);
});

test("declaredTools reads the reviewer's tools from its frontmatter, and refuses none or one the audit cannot check", () => {
  const plugin = (frontmatter) => {
    const dir = temp("a4e-calibrate-agent-");
    mkdirSync(join(dir, "agents"));
    writeFileSync(join(dir, "agents", "reviewer.md"), `---\r\n${frontmatter.join("\r\n")}\r\n---\r\n\r\nThe body. tools: Bash\r\n`);
    return dir;
  };
  assert.deepEqual(declaredTools(PLUGIN), ["Read", "Glob", "Grep"]);
  assert.deepEqual(declaredTools(plugin(["name: reviewer", "tools: Grep, Read", "model: claude-opus-5-5"])), ["Grep", "Read"], "CRLF, and the body is not read");
  assert.throws(() => declaredTools(plugin(["name: reviewer"])), /declares no tools/);
  assert.throws(() => declaredTools(plugin(["tools: Read, Bash"])), /declares Bash, whose paths calibrate cannot audit/);
});

test("the stream audit fails closed on a shape it does not expect, and checks every path a tool names", () => {
  const sandbox = join(tmpdir(), "a4e-sandbox-20261207T100000Z-abcdef");
  const init = {
    type: "system", subtype: "init", cwd: sandbox, model: MODEL, tools: ["Read", "Glob", "Grep"], agents: [REVIEWER_AGENT],
    plugins: [{ name: "a4e", path: PLUGIN, source: "a4e@inline" }], mcp_servers: [], permissionMode: "dontAsk"
  };
  const result = { type: "result", subtype: "success", is_error: false, result: "{}", total_cost_usd: 0.1, modelUsage: { [MODEL]: {} } };
  const call = (name, input) => ({ type: "assistant", parent_tool_use_id: null, message: { model: MODEL, content: [{ type: "tool_use", id: "x", name, input }] } });
  const audit = (events, stderr = "") => auditStream(events.map((e) => (typeof e === "string" ? e : JSON.stringify(e))).join("\n"), stderr, sandbox, ["Read", "Glob", "Grep"], PLUGIN);
  assert.deepEqual(audit([init, call("Read", { file_path: join(sandbox, "contribution", "index.md") }), call("Glob", { pattern: "**/*.md" }), call("Grep", { pattern: "x", path: "contribution", glob: "*.md" }), result]).problems, []);
  const problems = (events, stderr) => audit(events, stderr).problems.join("; ");
  assert.match(problems([init, result].slice(1)), /0 init events, not 1/);
  assert.match(problems([init]), /0 result events, not 1/);
  assert.match(problems([init, result, init]), /2 init events, not 1/);
  assert.match(problems([{ ...init, agents: undefined }, result]), /gives no list of agents/);
  assert.match(problems([{ ...init, tools: "Read" }, result]), /gives no list of tools/);
  assert.match(problems([{ ...init, plugin_errors: [{ plugin: "a4e", error: "x" }] }, result]), /plugin errors/);
  assert.match(problems([init, { ...result, modelUsage: undefined }]), /gives no modelUsage/);
  assert.match(problems([init, { type: "assistant", message: { content: [] } }, result]), /names no model/);
  assert.match(problems([init, { type: "assistant", parent_tool_use_id: "t1", message: { model: MODEL, content: [] } }, result]), /from a sub-agent/);
  assert.match(problems([init, [1, 2], result]), /stream line 2 is not an event with a type/);
  assert.match(problems([init, call("Bash", { command: "ls" }), result]), /uses Bash/);
  assert.match(problems([init, call("Read", { file_path: join(sandbox, "..", "a4e-calibrate-cases-x", "case-1", "index.md") }), result]), /outside the sandbox/);
  assert.match(problems([init, call("Read", { file_path: "~/.claude/CLAUDE.md" }), result]), /outside the sandbox/);
  assert.match(problems([init, call("Read", {}), result]), /file_path is not a path/);
  assert.match(problems([init, call("Glob", { pattern: "../*/index.md" }), result]), /reaches outside the sandbox/);
  assert.match(problems([init, call("Glob", { pattern: "*.md", path: tmpdir() }), result]), /outside the sandbox/);
  assert.match(problems([init, call("Grep", { pattern: "x", glob: "/etc/*" }), result]), /reaches outside the sandbox/);
  assert.match(problems([init, result], "warning: agent a4e:reviewer not found"), /stderr mentions an agent/);
  assert.match(problems([]), /the stream is empty/);
  assert.match(problems([{ ...init, tools: DEFAULT_TOOLS }, result]), /not exactly the reviewer's Read, Glob, Grep/);
  assert.match(problems([{ ...init, plugins: undefined }, result]), /gives no list of plugins/);
  assert.match(problems([init, { type: "assistant", parent_tool_use_id: null, message: { model: MODEL, content: [{ type: "server_tool_use", name: "web_fetch", input: {} }] } }, result]), /a block of type "server_tool_use"/);
  assert.throws(() => auditStream("", "", sandbox, ["Read", "Bash"], PLUGIN), /needs the reviewer's declared tools/);
  assert.throws(() => auditStream("", "", sandbox, ["Read"]), /needs the --plugin-dir the session was started with/);
});

test("before each run nothing starts when what is left of --max-cost is below the largest invocation so far times the run's reviewers", async () => {
  const w = world([NOTE_CLEAN, TR_CLEAN], { cost: 1 });
  const code = await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "1.5"], w.deps);
  assert.equal(code, 1, "stopped at the limit");
  assert.equal(w.calls().length, 1, "the Note's reviewer; the report's two would need $2.00 and $0.50 is left");
  assert.match(w.out.join(""), /stopped: what is left of --max-cost, \$0\.50, is below 2 times the largest single invocation so far, \$1\.00/);
  const folders = runFolders(w.runRoot, hash12(STANDARD));
  assert.deepEqual(folders.map((f) => [f.record.case.id, f.record.status]), [[NOTE_CLEAN, "scored"]], "no run of the report was started");
  // A stopped calibration's report goes under the run root, never to the complete report's path.
  assert.ok(!existsSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`)));
  const reports = readdirSync(join(w.runRoot, hash12(STANDARD), "reports"));
  assert.equal(reports.length, 1);
  assert.match(reports[0], STOPPED_REPORT);
});

test("a reply cut off by its budget is stopped, not invalid, and stops the calibration", async () => {
  // The report's first reviewer costs $0.20; the second is given the $0.80 left and would cost $0.90, so it is cut off.
  const w = world([TR_CLEAN, NOTE_CLEAN], { costs: [0.2, 0.9] });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "1"], w.deps), 1);
  assert.equal(w.calls().length, 2);
  assert.equal(Number(argOf(w.calls()[1], "--max-budget-usd")), 0.8, "each invocation gets only what is left");
  const [{ record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.case.id, TR_CLEAN);
  assert.equal(record.status, "stopped");
  assert.match(record.reason, /reviewer 2 was cut off by the cost limit \(error_max_budget_usd\)/);
  assert.equal(record.invocations[1].subtype, "error_max_budget_usd");
  assert.equal(record.invocations[1].cost_usd, 0.9);
  assert.match(w.out.join(""), /stopped: invocation 2 was cut off by the cost limit; the running total is \$1\.10 of --max-cost \$1\.00/);
  const [name] = readdirSync(join(w.runRoot, hash12(STANDARD), "reports"));
  const report = readFileSync(join(w.runRoot, hash12(STANDARD), "reports", name), "utf8");
  assert.match(report, /Stopped at the cost limit: 1/);
  assert.match(report, /- Runs: 0 scored, 0 invalid, 1 stopped\n- Invalid output: no runs\n/, "the cut is in no rate");
});

test("a budget cut whose stream also shows a problem is still stopped, with the problem recorded", async () => {
  // The only reviewer is given $1.00 and would cost $2.00; its cut reply reports no model usage, which the audit flags.
  const w = world([NOTE_CLEAN], { cost: 2, cutUsage: {} });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "1"], w.deps), 1);
  const [{ record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "stopped", "a stopped run does not count, so a resume makes it again");
  assert.match(record.reason, /cut off by the cost limit \(error_max_budget_usd\); its stream also showed: .*modelUsage does not hold claude-opus-5-5/);
  assert.ok(record.invocations[0].problems.length > 0);
});

test("a re-run resumes: each case ends with exactly --runs counted runs, and a stopped run stays listed but is made again", async () => {
  // Pass 1, $2.00: the Note's run 1 ($0.30), the report's run 1 ($0.60), the Note's run 2 ($0.30), then the report's
  // run 2: its first reviewer costs $0.50, and the $0.30 left is below that, so its second never starts.
  const w = world([NOTE_CLEAN, TR_CLEAN], { costs: [0.3, 0.3, 0.3, 0.3, 0.5] });
  const argv = (maxCost) => ["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "2", "--max-cost", maxCost];
  assert.equal(await main(argv("2"), w.deps), 1, w.err.join(""));
  assert.equal(w.calls().length, 5);
  const counted = () => {
    const tally = {};
    for (const { record } of runFolders(w.runRoot, hash12(STANDARD))) {
      tally[record.case.id] ??= { counted: 0, stopped: 0 };
      tally[record.case.id][record.status === "stopped" ? "stopped" : "counted"]++;
    }
    return tally;
  };
  assert.deepEqual(counted(), { [NOTE_CLEAN]: { counted: 2, stopped: 0 }, [TR_CLEAN]: { counted: 1, stopped: 1 } });
  // Pass 2: only the report's missing run is made.
  w.setConfig({ cost: 0.3 });
  w.out.length = 0;
  assert.equal(await main(argv("5"), w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 7, "two more invocations, the report's two reviewers");
  assert.match(w.out.join(""), /reviewer runs to make: 1 \(2 invocations; 3 counted runs already stored\)/);
  assert.deepEqual(counted(), { [NOTE_CLEAN]: { counted: 2, stopped: 0 }, [TR_CLEAN]: { counted: 2, stopped: 1 } });
  const report = readFileSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`), "utf8");
  assert.match(report, /Stopped at the cost limit: 1/, "the stopped run stays listed");
  // A third pass has nothing left to make.
  w.out.length = 0;
  assert.equal(await main([...argv("5"), "--dry-run"], w.deps), 0);
  assert.match(w.out.join(""), /planned invocations: 0 \(2 reviewer cases x 2 runs, 3 reviewers a run; 4 counted runs already stored are not repeated\)/);
});

test("a reply that is not usable, and is not usable again at the one retry, is kept as an invalid run and counted in the invalid-output rate", async () => {
  const w = world([NOTE_CLEAN], { mode: "invalid", cost: 0.1 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 2, "the first reviewer and its one retry; there is no second retry");
  const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.schema, "a4e/calibration-run@3");
  assert.equal(record.status, "invalid");
  assert.match(record.reason, /^reviewer output 1 is not valid JSON/);
  assert.deepEqual(record.retried, [1]);
  assert.equal(record.first_attempt.status, "invalid");
  assert.match(record.first_attempt.reason, /^reviewer output 1 is not valid JSON/);
  assert.ok(!existsSync(join(dir, "scorecard.json")));
  assert.equal(readFileSync(join(dir, "reviewer-1.json"), "utf8"), "This is not JSON.", "kept exactly as returned");
  assert.equal(readFileSync(join(dir, "reviewer-1-retry.json"), "utf8"), "This is not JSON.", "the retry's reply, kept beside it");
  const report = readFileSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`), "utf8");
  assert.match(report, /- Invalid output: 1 of 1 \(100%\)\n- Invalid output at the first attempt, before the Review skill's one retry: 1 of 1 \(100%\)\n/);
});

test("a reply with a prose lead-in before its object is scored with no retry; its file stays as returned and run.json says the lead-in was dropped", async () => {
  const w = world([NOTE_CLEAN], { mode: "leadin", cost: 0.1 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 1);
  const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "scored");
  assert.deepEqual(record.retried, []);
  assert.deepEqual(record.first_attempt, { status: "scored", reason: null });
  const reply = readFileSync(join(dir, "reviewer-1.json"), "utf8");
  assert.match(reply, /^I've read all the files\. The JSON below is my review\.\n\{/, "kept exactly as returned");
  assert.deepEqual(record.lead_ins_dropped, [{ output: 1, characters: reply.indexOf("{") }]);
  assert.match(w.out.join(""), /: scored \(finish dropped the lead-in of reviewer output 1\)/);
  assert.ok(existsSync(join(dir, "scorecard.json")));
});

test("an output finish rejects gets the Review skill's one retry with a fresh reviewer, and the retry's reply takes its place", async () => {
  const w = world([NOTE_CLEAN], { modes: ["invalid", "valid"], cost: 0.1 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  const calls = w.calls();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].input, calls[0].input, "the retry gets the same three-line prompt");
  assert.equal(calls[1].cwd, calls[0].cwd, "in the same kept session's sandbox");
  assert.deepEqual(calls[1].args.filter((a, i) => calls[1].args[i - 1] !== "--max-budget-usd"), calls[0].args.filter((a, i) => calls[0].args[i - 1] !== "--max-budget-usd"), "a fresh session, started as the first was");
  const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "scored");
  assert.equal(record.reason, null);
  assert.deepEqual(record.retried, [1]);
  assert.equal(record.first_attempt.status, "invalid");
  assert.match(record.first_attempt.reason, /^reviewer output 1 is not valid JSON/);
  assert.deepEqual(record.invocations.map((i) => [i.reviewer, i.attempt, i.stream, i.output]), [
    [1, 1, "reviewer-1.stream.jsonl", "reviewer-1.json"],
    [1, 2, "reviewer-1-retry.stream.jsonl", "reviewer-1-retry.json"]
  ]);
  assert.equal(readFileSync(join(dir, "reviewer-1.json"), "utf8"), "This is not JSON.", "the rejected reply stays");
  const card = JSON.parse(readFileSync(join(dir, "scorecard.json"), "utf8"));
  assert.deepEqual(card.reviewers[0].checks, JSON.parse(readFileSync(join(dir, "reviewer-1-retry.json"), "utf8")).checks, "the round is the retry's");
  const report = readFileSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`), "utf8");
  assert.match(report, /- Runs: 1 scored, 0 invalid, 0 stopped\n- Invalid output: 0 of 1 \(0%\)\n- Invalid output at the first attempt, before the Review skill's one retry: 1 of 1 \(100%\)\n/);
  assert.match(report, /Invalid output: 0 of 1 \(0%\)\. At the first attempt, before the one retry: 1 of 1 \(100%\)\./, "and in the set's own line");
  assert.match(report, /\| case \| run folder \| status \| retried \| reason \| cost \|/);
  assert.match(report, /\| scored \| reviewer 1 \(first attempt: reviewer output 1 is not valid JSON/);
});

test("of two reviewers, only the one finish names is retried, and the other's first reply is kept", async () => {
  // Reviewer 2 leaves out a check; finish names it ("reviewer 2 did not answer check ..."), so only it runs again.
  const w = world([TR_CLEAN], { modes: ["valid", "skip", "valid"], cost: 0.1 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 3);
  const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "scored");
  assert.deepEqual(record.retried, [2]);
  assert.match(record.first_attempt.reason, /^reviewer 2 did not answer check /);
  assert.deepEqual(record.invocations.map((i) => [i.reviewer, i.attempt]), [[1, 1], [2, 1], [2, 2]]);
  assert.ok(!existsSync(join(dir, "reviewer-1-retry.json")));
  assert.ok(existsSync(join(dir, "reviewer-2-retry.json")));
});

test("any rejection after the retry is final, whichever output it names", async () => {
  // Reviewer 1 is rejected and retried; the retry is valid, but now reviewer 2's first reply is rejected: final.
  const w = world([TR_CLEAN], { modes: ["invalid", "skip", "valid", "valid"], cost: 0.1 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 3, "no second retry");
  const [{ record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "invalid");
  assert.deepEqual(record.retried, [1]);
  assert.match(record.reason, /^reviewer 2 did not answer check /);
});

test("retryTargets reads the output a rejection's subject names, or every reviewer when its subject names none in range", () => {
  assert.deepEqual(retryTargets("reviewer output 2 is not valid JSON (Unexpected token)", 2), [2]);
  assert.deepEqual(retryTargets("reviewer 1 did not answer check C-R5", 2), [1]);
  // Reviewer text that finish quotes (a cited locator, a parse snippet of the reply) never names a target.
  assert.deepEqual(retryTargets("reviewer output 1 cites \"notes/reviewer 2.md#x\" as evidence for T3, but \"notes/reviewer 2.md\" is not a file of the contribution under review", 2), [1]);
  assert.deepEqual(retryTargets("reviewer output 1 is not valid JSON (Unexpected token 'r', \"reviewer 2 said {\"... is not valid JSON)", 2), [1]);
  assert.deepEqual(retryTargets("the reply of reviewer 2 could not be read", 2), [1, 2], "a number later in the message is not the subject");
  assert.deepEqual(retryTargets("the scorecard cannot be written: /reviewers/0 must be object", 2), [1, 2]);
  assert.deepEqual(retryTargets("expected 2 reviewers, got 1", 2), [1, 2]);
  assert.deepEqual(retryTargets("reviewer output 3 is not valid JSON", 2), [1, 2]);
  assert.deepEqual(retryTargets("reviewer output 12 is not valid JSON", 1), [1]);
});

test("a run whose stream shows a problem, or whose reviewer failed before replying, is never retried", async () => {
  for (const cfg of [{ mode: "invalid", stderr: "Agent a4e:reviewer not found" }, { mode: "invalid", subtype: "error_during_execution" }]) {
    const w = world([NOTE_CLEAN], { cost: 0.1, ...cfg });
    assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5"], w.deps), 0, w.err.join(""));
    assert.equal(w.calls().length, 1, JSON.stringify(cfg));
    const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
    assert.equal(record.status, "invalid");
    assert.deepEqual(record.retried, []);
    assert.equal(record.first_attempt.status, "invalid");
    assert.ok(!existsSync(join(dir, "reviewer-1-retry.json")));
  }
});

test("a retry the cost limit does not leave room for makes the run stopped, not invalid, and stops the calibration", async () => {
  // The first reply costs $0.60 and is rejected; the $0.40 left is below that, so the retry never starts.
  const w = world([NOTE_CLEAN, NOTE_OVERCLAIM], { mode: "invalid", cost: 0.6 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "1"], w.deps), 1);
  assert.equal(w.calls().length, 1);
  const [{ record }] = runFolders(w.runRoot, hash12(STANDARD));
  assert.equal(record.status, "stopped", "a stopped run does not count, so a resume makes it again, retry and all");
  assert.match(record.reason, /the cost limit stopped the run before the retry of reviewer 1 started/);
  assert.equal(record.first_attempt.status, "invalid");
});

// A run stored before the retry and the lead-in exception (a calibration-run@2 record), made from a scored stub run:
// invalid, with no scorecard, and a reply that is a lead-in before a valid object, which finish would now accept.
const LEAD_IN = "I've read all the files. The JSON below is my review.\n";
function storeOldInvalidRun(w, dir, record) {
  writeFileSync(join(dir, "reviewer-1.json"), LEAD_IN + readFileSync(join(dir, "reviewer-1.json"), "utf8"));
  rmSync(join(dir, "scorecard.json"));
  const { first_attempt: _f, retried: _r, lead_ins_dropped: _l, ...rest } = record;
  const invocations = rest.invocations.map(({ attempt: _a, ...i }) => i);
  writeFileSync(join(dir, "run.json"), `${JSON.stringify({ ...rest, invocations, schema: "a4e/calibration-run@2", status: "invalid",
    reason: "reviewer output 1 is not valid JSON (Unexpected token 'I', \"I've read \"... is not valid JSON)" }, null, 2)}\n`);
}
const filesOf = (dir) => Object.fromEntries(readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f)).toString("base64")]));

test("guard: a stored run is never re-judged, re-finished or retried; an old invalid run the new rule would accept stays invalid, byte for byte", async () => {
  const w = world([NOTE_CLEAN], { cost: 0.1 });
  // The plan-2 treatment's shape: every case listed with --cases, every run already stored, no --max-cost.
  const argv = ["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--cases", NOTE_CLEAN];
  assert.equal(await main([...argv, "--max-cost", "5"], w.deps), 0, w.err.join(""));
  const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
  storeOldInvalidRun(w, dir, record);
  rmSync(join(w.runRoot, hash12(STANDARD), "reports"), { recursive: true });
  const before = filesOf(dir);
  const calls = w.calls().length;
  w.out.length = 0;
  assert.equal(await main([...argv, "--dry-run"], w.deps), 0, w.err.join(""));
  assert.match(w.out.join(""), /planned invocations: 0 \(1 reviewer cases x 1 runs, 1 reviewers a run; 1 counted runs already stored are not repeated\)/);
  assert.equal(await main(argv, w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, calls, "no reviewer was started");
  assert.match(w.out.join(""), /reviewer runs to make: 0 \(0 invocations; 1 counted runs already stored\)/);
  assert.deepEqual(filesOf(dir), before, "the run folder is as stored, byte for byte");
  assert.ok(!existsSync(join(dir, "scorecard.json")), "never finished again");
  const [name] = readdirSync(join(w.runRoot, hash12(STANDARD), "reports"));
  const report = readFileSync(join(w.runRoot, hash12(STANDARD), "reports", name), "utf8");
  assert.match(report, /- Runs: 0 scored, 1 invalid, 0 stopped\n- Invalid output: 1 of 1 \(100%\)\n- Stopped at the cost limit: 0\n/, "the report's lines as before, with no first-attempt line");
  assert.doesNotMatch(report, /first attempt|retried/i);
  assert.match(report, /\| case \| run folder \| status \| reason \| cost \|/, "the run list as before");
  const out = [];
  assert.equal(await scoreMain(["--run-root", w.runRoot, "--standard-hash", hash12(STANDARD)], { stdout: { write: (x) => out.push(x) }, stderr: { write: () => {} } }), 0);
  assert.match(out.join(""), /- Runs: 0 scored, 1 invalid, 0 stopped\n/, "score.mjs re-scores it the same way");
});

test("a candidate whose stored runs were made without the retry gets no new run: the two protocols are never mixed in one report", async () => {
  const w = world([NOTE_CLEAN], { cost: 0.1 });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--cases", NOTE_CLEAN, "--max-cost", "5"], w.deps), 0, w.err.join(""));
  const [{ dir, record }] = runFolders(w.runRoot, hash12(STANDARD));
  storeOldInvalidRun(w, dir, record);
  const calls = w.calls().length;
  for (const extra of [["--max-cost", "5"], ["--dry-run"]]) {
    w.err.length = 0;
    assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "2", "--cases", NOTE_CLEAN, ...extra], w.deps), 2);
    assert.match(w.err.join(""), /1 run stored for this candidate under .+ was made without the one retry \(a4e\/calibration-run@2\); a calibration never mixes the two, so give a new run root/);
  }
  assert.equal(w.calls().length, calls);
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

test("a subset of cases writes its report under the run root, with a random part in its name, never into the reports folder", async () => {
  const w = world([NOTE_CLEAN, NOTE_OVERCLAIM], { cost: 0.5 });
  const argv = (id) => ["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "1", "--max-cost", "5", "--cases", id];
  assert.equal(await main(argv(NOTE_CLEAN), w.deps), 0, w.err.join(""));
  // A second subset in the same second (the clock is fixed) gets a report of its own.
  assert.equal(await main(argv(NOTE_OVERCLAIM), w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 2);
  assert.ok(!existsSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`)));
  const reports = readdirSync(join(w.runRoot, hash12(STANDARD), "reports"));
  assert.equal(reports.length, 2);
  for (const name of reports) assert.match(name, /^20261207T100000Z-[0-9a-f]{6}-scripts-and-reviewers\.md$/);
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

// A repository with one published contribution, committed on a fixed date by a fixture identity, for a gold case.
function goldRepo() {
  const repo = temp("a4e-calibrate-gold-repo-");
  const git = (...args) => execFileSync("git", args, {
    cwd: repo, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_DATE: "2026-11-20T10:00:00Z", GIT_COMMITTER_DATE: "2026-11-20T10:00:00Z" }
  }).trim();
  git("init", "-q");
  git("config", "user.name", "Gold Fixture");
  git("config", "user.email", "gold-fixture@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("config", "core.autocrlf", "false");
  const parent = join(repo, "content", "contributions");
  mkdirSync(parent, { recursive: true });
  const base = ALL.find((c) => c.id === NOTE_CLEAN);
  const { dir } = inject(base.dir, null, parent);
  git("add", "-A");
  git("commit", "-q", "-m", "fixture");
  return { repo, commit: git("rev-parse", "HEAD"), id: base.base_contribution, fingerprint: checks.fingerprint(dir) };
}

test("a gold case runs through calibrate end to end: built at its commit, with its own as_of, reviewed and scored on its one check", async () => {
  const fx = goldRepo();
  const record = {
    contribution: fx.id, fingerprint: fx.fingerprint, commit: fx.commit, check: "C-R4", correct: "fail", source: "ruling",
    source_file: "content/records/rulings/example--001.yaml", label: "objective-error", label_note: "The sentence claims more than the counts show.",
    as_of: "2026-11-21"
  };
  const w = world([NOTE_CLEAN], { cost: 0.2, failing: ["C-R4"] }, { gold: { repo: fx.repo, records: { "segmenter-cr4": record } } });
  assert.equal(await main(["--standard-dir", STANDARD, "--run-root", w.runRoot, "--runs", "2", "--max-cost", "5"], w.deps), 0, w.err.join(""));
  assert.equal(w.calls().length, 4, "the clean Note and the gold case, two runs each");
  for (const call of w.calls()) assert.ok(!call.input.includes("gold") && !call.cases.some((d) => /gold/.test(d)), "nothing names the gold case");
  const scriptRecord = JSON.parse(readFileSync(join(w.runRoot, hash12(STANDARD), "scripts", "gold-segmenter-cr4.json"), "utf8"));
  assert.equal(scriptRecord.case.as_of, "2026-11-21", "the record's own as_of, not the commit's date");
  assert.equal(scriptRecord.case.set, "gold");
  const gold = runFolders(w.runRoot, hash12(STANDARD)).filter((f) => f.record.case.id === "gold-segmenter-cr4");
  assert.equal(gold.length, 2);
  for (const { record: r } of gold) assert.equal(r.status, "scored");
  const report = readFileSync(join(w.deps.reportsDir, `${hash12(STANDARD)}.md`), "utf8");
  assert.match(report, /## Gold cases, strong/);
  assert.match(report, /\| C-R4 \| fail \| 2 of 2 \(100%\) \| 0 \| 0 \| 0 \| 1 of 1 \(100%\) \|/);
});
