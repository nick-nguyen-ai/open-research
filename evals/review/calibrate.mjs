#!/usr/bin/env node
// npm run calibrate -- --standard-dir <dir> [--runs 3] [--run-root evals/review/runs] [--cases <id,...>]
//                      [--arm scripts|scripts-and-reviewers] [--max-cost <usd>] [--dry-run]
//
// Measures a candidate standard on the calibration cases (Task 58; spec 6.7; B09, N17, N48, N63, N65; decisions 23,
// 24, 28 and 34). Every value is an explicit argument to the library calls (N17). For each case of cases.yaml and of
// gold/ (loadGoldCases), in the order they are listed:
//   1. the case is built through inject (a clean case and a gold case with defect null) into a neutrally named folder,
//      case-<n>, so neither SOURCE.md, targets.yaml, reviews/ nor the case's id (which names its defect) reaches a
//      reviewer; which case is which is known only to this process and to the run records under the run root;
//   2. the validator runs on it with the candidate standard and the case's as_of date as today. Every case is built and
//      checked before anything is written, and a reviewer case must pass every script check; then each result is
//      stored under <run-root>/<hash 12>/scripts/<case>.json;
//   3. in the scripts-and-reviewers arm, each reviewer case gets the runs it still needs: the runs of this candidate
//      already stored under the run root that were scored or invalid count, a stopped run does not (it stays listed,
//      N48), and only the missing runs up to `--runs` are made, taken in turn over the cases. A run is review prepare in
//      calibration mode (lib/session.mjs, with the case's as_of as today), one `claude -p` per reviewer the candidate's
//      type file asks for, then review finish. This is the Review skill's own path: prepare, the reviewers, finish, and
//      the skill's one retry: when finish rejects an output, one fresh reviewer for the output named at the start of
//      the rejection (or for every one when its start names none: retryTargets), saved as reviewer-<n>-retry.json
//      beside the first files, then finish once more; any rejection then is final (owner decision 41, Q1(b)). A stream
//      problem, a reviewer that failed before replying and a refusal of the session are never retried. A run is
//      recorded as a4e/calibration-run@3, with the first attempt's status and reason, the reviewers retried and any
//      lead-in finish dropped.
//   Stored runs are never finished, retried or re-judged again: only a run being made reaches finish. A candidate whose
//   stored runs are a4e/calibration-run@2 (made without the retry: candidate 1fc1db837fa1) gets no new run beside them,
//   so one report never mixes the two protocols.
// Then the report of every run stored for this candidate (score.mjs) is written, labelled pilot. It is
// reports/<hash 12>.md (reports/<hash 12>-scripts.md for the scripts arm) when every case ran and every planned run
// was made, and <run-root>/<hash 12>/reports/<time>-<random>-<arm>.md, which git ignores, for a --cases subset or a
// calibration that was stopped, so neither can take the place of the complete report. A report is never overwritten,
// and the complete report's file is refused before anything runs if it exists.
//
// How a reviewer is started. The Review skill starts each reviewer as an `a4e:reviewer` agent with a three-line
// prompt naming the sandbox and the instructions file. A calibration run starts the same agent as the main thread of a
// non-interactive session (reviewerArgs):
//   claude -p --plugin-dir <toolkit/plugins/a4e> --agent a4e:reviewer --model claude-opus-5-5
//          --output-format stream-json --verbose --no-session-persistence --permission-mode dontAsk
//          --setting-sources project,local --strict-mcp-config --settings <json> --max-budget-usd <left>
// with the same three-line prompt on standard input and the session's sandbox as the working folder. What reaches it:
// - Tools and reads. No --tools is passed, so the agent's own frontmatter (`tools:` in agents/reviewer.md, read at run
//   time by declaredTools) sets its tools, as for a real reviewer; a session that fell back to the default agent would
//   list the default tools instead, and the audit below refuses it. --settings sets
//   permissions.blockReadsOutsideWorkingDirectories and --permission-mode dontAsk refuses anything that would prompt,
//   so a read outside the sandbox (the working folder) is refused whatever path is given. No --allowedTools is
//   passed: a bare Read allow rule would approve reads anywhere.
// - Configuration. --setting-sources project,local leaves out the user's settings, hooks, plugins, CLAUDE.md and rules;
//   --strict-mcp-config leaves out every MCP server and connector; CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 leaves out auto
//   memory; and --settings also gives claudeMdExcludes for every CLAUDE.md and rules file, the user's named
//   explicitly, as agents/reviewer.md's omitClaudeMd does for a real reviewer (decision 34). Managed settings cannot be
//   left out.
// - Proof of what ran. The stream is stored as <run folder>/reviewer-<n>.stream.jsonl and read by auditStream: the run
//   is invalid unless the init event offers the a4e:reviewer agent, lists exactly the tools agents/reviewer.md
//   declares (which tells the reviewer from a fallback to the default agent), names the model claude-opus-5-5 and
//   shows the a4e plugin once, from source a4e@inline and loaded from the --plugin-dir, and no other plugin but
//   Claude Code's own built-ins; every assistant message is from that model and holds only text, thinking and
//   tool calls; the result is a success whose modelUsage holds that model and no other; no stderr line mentions an
//   agent; and every path a tool call names lies inside the sandbox.
//   What was observed is recorded in run.json, beside what was requested. A line or event of a shape the parser does
//   not expect makes the run invalid, never valid.
// The result's text is saved unchanged as <run folder>/reviewer-<n>.json and given to finish, which decides whether it
// is usable (one JSON object, or a lead-in with no "{" before exactly one object running to the end, which finish drops
// and names: skills/review/references/output-format.md); `total_cost_usd` is recorded for each invocation.
//
// Paid-call safety: --max-cost is required whenever a model will be called. Before each run, nothing is started when
// what is left of it is below the largest single-invocation cost seen so far times the run's reviewers, and before each
// invocation, a retry included, when it is below that largest cost (a retry it blocks makes the run stopped); each
// invocation is also given only what is left (--max-budget-usd). A reply cut off by that budget is stopped, not
// invalid, and stops the calibration; so does a reply without a readable cost, as the limit cannot be kept without it.
// --dry-run lists the planned invocations (a retry is not among them) and calls nothing.
//
// A run that does not finish stays: its run folder holds run.json and whatever replies came, and no scorecard.json.
// It counts as invalid output, or as stopped when the cost limit stopped it (N48).
// Exit 0 when every planned run was made, 1 when the cost limit or a missing cost stopped the calibration (the report
// is still written), 2 for a usage error or a refusal, found before any record is written or any model is called.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { inject, loadCases } from "./inject.mjs";
import { loadGoldCases } from "./gold.mjs";
import { ARMS, OLD_RUN_SCHEMA, RUN_SCHEMA, hashFolder, loadStored, renderReport, score, writeReport } from "./score.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");
const PLUGIN = join(REPO, "toolkit", "plugins", "a4e");
const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
const { prepare, finish, sandboxPath } = await import(pathToFileURL(join(PLUGIN, "lib", "session.mjs")).href);
const { a4eHome } = await import(pathToFileURL(join(PLUGIN, "lib", "config.mjs")).href);

// The reviewer model (decisions 24 and 28): passed explicitly to claude, and the model agents/reviewer.md pins.
export const MODEL = "claude-opus-5-5";
export const REVIEWER_AGENT = "a4e:reviewer";
// The source Claude Code gives a plugin loaded with --plugin-dir (the 2026-12-07 smoke run); a marketplace install would
// name its marketplace instead.
export const A4E_PLUGIN_SOURCE = "a4e@inline";
// The tools whose paths the audit can check. agents/reviewer.md may declare only these; calibrate refuses another.
export const AUDITED_TOOLS = Object.freeze(["Read", "Glob", "Grep"]);
// The assistant content blocks a reviewer's reply may hold; any other block type is a problem.
const BLOCKS = new Set(["text", "thinking", "redacted_thinking", "tool_use"]);
export const MAX_RUNS = 20;
// A reviewer that has not replied after this long is a failed invocation.
const INVOCATION_TIMEOUT_MS = 30 * 60 * 1000;
const USAGE = "usage: npm run calibrate -- --standard-dir <dir> [--runs 3] [--run-root evals/review/runs] [--cases <id,...>] [--arm scripts|scripts-and-reviewers] [--max-cost <usd>] [--dry-run]";
const IS_WINDOWS = process.platform === "win32";

class UsageError extends Error {}

// The Review skill's reviewer prompt (skills/review/SKILL.md, step 3), exactly.
const reviewerPrompt = (sandboxDir, promptPath) =>
  `Sandbox: ${sandboxDir}\nInstructions: ${promptPath}\nRead the instructions file first and follow it. Reply with the one JSON object it describes and nothing else.\n`;

// The settings every reviewer session gets on top of its project and local ones: reads outside the working folder (the
// sandbox) are refused, and no CLAUDE.md, AGENTS.md or rules file is loaded, the user's named explicitly. `configDir` is the
// user's Claude Code folder (CLAUDE_CONFIG_DIR, or ~/.claude).
export function reviewerSettings(configDir) {
  const user = configDir.split(sep).join("/");
  const native = sep === "/" ? [] : [join(configDir, "CLAUDE.md")];
  return {
    permissions: { blockReadsOutsideWorkingDirectories: true },
    claudeMdExcludes: [`${user}/CLAUDE.md`, ...native, `${user}/rules/**`, "**/CLAUDE.md", "**/CLAUDE.local.md", "**/AGENTS.md", "**/.claude/rules/**"]
  };
}

// The arguments of one reviewer invocation; the prompt goes on standard input.
export const reviewerArgs = (pluginDir, budget, settings) => [
  "-p", "--plugin-dir", pluginDir, "--agent", REVIEWER_AGENT, "--model", MODEL, "--output-format", "stream-json", "--verbose",
  "--no-session-persistence", "--permission-mode", "dontAsk",
  "--setting-sources", "project,local", "--strict-mcp-config", "--settings", JSON.stringify(settings), "--max-budget-usd", budget
];

const usd = (v) => `$${v.toFixed(2)}`;
const budgetText = (v) => String(Math.max(0, Math.floor(v * 10000) / 10000));
const isWithin = (path, folder) => {
  const rel = relative(folder, path);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
};
// The environment claude gets: the caller's, without any A4E evaluation variable, and with auto memory off.
const childEnv = (env) => ({
  ...Object.fromEntries(Object.entries(env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$|CLAUDE_CODE_DISABLE_AUTO_MEMORY$)/i.test(k))),
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1"
});
const finiteNumber = (v) => typeof v === "number" && Number.isFinite(v);
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// ---- the stream audit -------------------------------------------------------------------------------------------

// auditStream(stdout, stderr, sandboxDir, tools, pluginDir) -> { result, observed, problems }. `tools` is the list
// agents/reviewer.md declares (declaredTools), and `pluginDir` the --plugin-dir the session was started with, the only
// a4e plugin a run may show (source a4e@inline, loaded from that folder). Reads `claude -p --output-format
// stream-json --verbose` output: one JSON event a line. `result` is the result event (null when there is none),
// `observed` what the run reports about itself, and `problems` every reason the run cannot count as the reviewer's.
//
// The event shapes are the Agent SDK's (SDKSystemMessage init, SDKAssistantMessage, SDKResultMessage), checked against
// the stream of the 2026-12-07 smoke run (Claude Code 2.1.331; a trimmed copy is test/fixtures/smoke-stream.jsonl). A
// later Claude Code may change them, so the parser fails closed: a line that is not a JSON object with
// a string `type`, a missing or repeated init or result event, or a field of an unexpected shape is a problem, and a
// problem makes the run invalid, never valid.
export function auditStream(stdout, stderr, sandboxDir, tools, pluginDir) {
  if (!Array.isArray(tools) || tools.length === 0 || tools.some((t) => !AUDITED_TOOLS.includes(t))) {
    throw new Error(`auditStream needs the reviewer's declared tools, each one of ${AUDITED_TOOLS.join(", ")}`);
  }
  if (typeof pluginDir !== "string" || pluginDir === "") throw new Error("auditStream needs the --plugin-dir the session was started with");
  const problems = [];
  const sandbox = resolve(sandboxDir);
  // Two paths name the same folder when they resolve alike (case aside, on Windows).
  const same = (p) => (IS_WINDOWS ? resolve(p).toLowerCase() : resolve(p));
  const observed = {
    claude_code_version: null, cwd: null, agents: null, plugins: null, builtin_plugins: null, a4e_plugin: null, plugin_errors: null, mcp_servers: null,
    tools: null, model: null, permission_mode: null, assistant_models: [], usage_models: [], tool_calls: [], after_result: [], events: {}
  };
  const events = [];
  const lines = stdout.split(/\r?\n/).filter((l) => l.trim() !== "");
  lines.forEach((line, i) => {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      problems.push(`stream line ${i + 1} is not JSON`);
      return;
    }
    if (!isObject(event) || typeof event.type !== "string") {
      problems.push(`stream line ${i + 1} is not an event with a type`);
      return;
    }
    const kind = event.subtype === undefined ? event.type : `${event.type}/${event.subtype}`;
    observed.events[kind] = (observed.events[kind] ?? 0) + 1;
    events.push(event);
  });
  if (lines.length === 0) problems.push("the stream is empty");

  // The init event: the agents, tools and model the session started with.
  const inits = events.filter((e) => e.type === "system" && e.subtype === "init");
  if (inits.length !== 1) problems.push(`the stream holds ${inits.length} init events, not 1`);
  const init = inits[0];
  if (init) {
    observed.claude_code_version = typeof init.claude_code_version === "string" ? init.claude_code_version : null;
    observed.permission_mode = typeof init.permissionMode === "string" ? init.permissionMode : null;
    observed.model = typeof init.model === "string" ? init.model : null;
    if (Array.isArray(init.agents) && init.agents.every((a) => typeof a === "string")) observed.agents = [...init.agents].sort();
    if (Array.isArray(init.tools) && init.tools.every((t) => typeof t === "string")) observed.tools = [...init.tools];
    observed.cwd = typeof init.cwd === "string" ? init.cwd : null;
    if (Array.isArray(init.mcp_servers)) observed.mcp_servers = init.mcp_servers;
    if (Array.isArray(init.plugins)) observed.plugins = init.plugins.map((p) => (isObject(p) && typeof p.name === "string" ? p.name : null));
    if (init.plugin_errors !== undefined) observed.plugin_errors = init.plugin_errors;
    if (observed.agents === null) problems.push("the init event gives no list of agents");
    else if (!observed.agents.includes(REVIEWER_AGENT)) problems.push(`the init event does not offer the agent ${REVIEWER_AGENT} (it offers ${observed.agents.join(", ") || "none"})`);
    if (observed.tools === null) problems.push("the init event gives no list of tools");
    else if (JSON.stringify([...observed.tools].sort()) !== JSON.stringify([...tools].sort())) {
      problems.push(`the init event lists the tools ${observed.tools.join(", ") || "none"}, not exactly the reviewer's ${tools.join(", ")}`);
    }
    if (observed.model !== MODEL) problems.push(`the init event names the model ${observed.model}, not ${MODEL}`);
    // Plugins: a4e once, the one --plugin-dir gave (source a4e@inline, loaded from that folder, as in the 2026-12-07 smoke
    // run), and otherwise only Claude Code's own built-ins (source "<name>@builtin", path "builtin", such as
    // cc-plugin-agents-md and cc-plugin-telemetry, seen in that run). Any other plugin is a user's.
    if (!Array.isArray(init.plugins)) problems.push("the init event gives no list of plugins");
    else {
      const builtin = (p) => isObject(p) && typeof p.name === "string" && p.path === "builtin" && typeof p.source === "string" && p.source.endsWith("@builtin");
      observed.builtin_plugins = init.plugins.filter(builtin).map((p) => p.name);
      const a4e = init.plugins.filter((p) => isObject(p) && p.name === "a4e" && !builtin(p));
      const other = init.plugins.filter((p) => !builtin(p) && !(isObject(p) && p.name === "a4e"));
      if (a4e.length !== 1) problems.push(`the init event lists the a4e plugin ${a4e.length} times, not once`);
      else {
        const { source, path } = a4e[0];
        observed.a4e_plugin = { source: source ?? null, path: path ?? null };
        if (source !== A4E_PLUGIN_SOURCE) problems.push(`the init event's a4e plugin comes from ${typeof source === "string" ? source : "no source"}, not ${A4E_PLUGIN_SOURCE}`);
        if (typeof path !== "string" || path === "" || same(path) !== same(pluginDir)) {
          problems.push(`the init event's a4e plugin is loaded from ${typeof path === "string" && path !== "" ? path : "no path"}, not the --plugin-dir ${resolve(pluginDir)}`);
        }
      }
      if (other.length) {
        const name = (p) => (isObject(p) ? `${p.name ?? "unnamed"} (${p.source ?? "no source"})` : JSON.stringify(p));
        problems.push(`the init event lists a plugin that is neither a4e nor a Claude Code built-in: ${other.map(name).join(", ")}`);
      }
    }
    if (observed.mcp_servers === null) problems.push("the init event gives no list of MCP servers");
    else if (observed.mcp_servers.length > 0) problems.push(`the init event lists MCP servers: ${JSON.stringify(observed.mcp_servers).slice(0, 300)}`);
    if (observed.permission_mode !== "dontAsk") problems.push(`the init event names the permission mode ${observed.permission_mode}, not dontAsk`);
    if (observed.cwd === null) problems.push("the init event names no working folder");
    else if (same(observed.cwd) !== same(sandbox)) problems.push(`the init event's working folder is ${observed.cwd}, not the sandbox`);
    if (Array.isArray(init.plugin_errors) ? init.plugin_errors.length > 0 : init.plugin_errors !== undefined) {
      problems.push(`the init event reports plugin errors: ${JSON.stringify(init.plugin_errors).slice(0, 300)}`);
    }
  }

  // The assistant messages: the model each came from, and every path a tool call names.
  const assistantModels = new Set();
  for (const e of events.filter((x) => x.type === "assistant")) {
    if (e.parent_tool_use_id !== null && e.parent_tool_use_id !== undefined) problems.push("an assistant message comes from a sub-agent");
    const message = e.message;
    if (!isObject(message) || !Array.isArray(message.content)) {
      problems.push("an assistant event has no message content");
      continue;
    }
    if (typeof message.model !== "string") problems.push("an assistant message names no model");
    else {
      assistantModels.add(message.model);
      if (message.model !== MODEL) problems.push(`an assistant message comes from the model ${message.model}, not ${MODEL}`);
    }
    for (const block of message.content) {
      if (!isObject(block) || !BLOCKS.has(block.type)) {
        problems.push(`an assistant message holds a block of type ${isObject(block) ? JSON.stringify(block.type) : "none"}`);
        continue;
      }
      if (block.type !== "tool_use") continue;
      const call = auditToolCall(block, sandbox, tools);
      observed.tool_calls.push(call.record);
      problems.push(...call.problems);
    }
  }
  observed.assistant_models = [...assistantModels].sort();

  // The result event: the last event, with the models used.
  const results = events.filter((e) => e.type === "result");
  if (results.length !== 1) problems.push(`the stream holds ${results.length} result events, not 1`);
  else {
    // After the result, Claude Code may still send system events (a task_summary, in the smoke run); their subtypes are
    // recorded. Any other event after the result is a problem.
    for (const e of events.slice(events.indexOf(results[0]) + 1)) {
      if (e.type === "system") observed.after_result.push(typeof e.subtype === "string" ? e.subtype : null);
      else problems.push(`an event of type ${e.type} comes after the result event`);
    }
  }
  const result = results.length === 1 ? results[0] : null;
  if (result) {
    if (!isObject(result.modelUsage)) problems.push("the result event gives no modelUsage");
    else {
      observed.usage_models = Object.keys(result.modelUsage).sort();
      if (!observed.usage_models.includes(MODEL)) problems.push(`the result's modelUsage does not hold ${MODEL}`);
      const others = observed.usage_models.filter((m) => m !== MODEL);
      if (others.length) problems.push(`the result's modelUsage holds another model: ${others.join(", ")}`);
    }
  }

  // stderr: a line that mentions an agent (a missing or replaced agent, say) is a failure.
  for (const line of stderr.split(/\r?\n/)) if (/agent/i.test(line)) problems.push(`stderr mentions an agent: ${line.trim().slice(0, 300)}`);
  return { result, observed, problems };
}

// One tool call: its paths, and why any of them lies outside the sandbox. A relative path is read against the sandbox,
// the session's working folder; a pattern may not be absolute, start at the home folder or climb with "..".
function auditToolCall(block, sandbox, tools) {
  const tool = typeof block.name === "string" ? block.name : null;
  const input = isObject(block.input) ? block.input : null;
  const record = { tool, paths: [] };
  const problems = [];
  if (!tools.includes(tool)) problems.push(`a tool call uses ${tool ?? "an unnamed tool"}, not one of ${tools.join(", ")}`);
  if (input === null) {
    problems.push(`a ${tool} call has no input`);
    return { record, problems };
  }
  const same = (p) => (IS_WINDOWS ? p.toLowerCase() : p);
  const path = (field, { required = false } = {}) => {
    const value = input[field];
    if (value === undefined && !required) return;
    record.paths.push(value);
    if (typeof value !== "string" || value === "") return problems.push(`a ${tool} call's ${field} is not a path`);
    if (/^~/.test(value)) return problems.push(`a ${tool} call reads ${value}, outside the sandbox`);
    const at = resolve(sandbox, value);
    if (!isWithin(same(at), same(sandbox))) problems.push(`a ${tool} call reads ${value}, outside the sandbox`);
  };
  const pattern = (field, { required = false } = {}) => {
    const value = input[field];
    if (value === undefined && !required) return;
    record.paths.push(value);
    if (typeof value !== "string" || value === "") return problems.push(`a ${tool} call's ${field} is not a pattern`);
    if (isAbsolute(value) || /^[A-Za-z]:/.test(value) || /^~/.test(value) || value.split(/[\\/]/).includes("..")) {
      problems.push(`a ${tool} call's ${field} ${value} reaches outside the sandbox`);
    }
  };
  if (tool === "Read") path("file_path", { required: true });
  else if (tool === "Glob") {
    path("path");
    pattern("pattern", { required: true });
  } else if (tool === "Grep") {
    path("path");
    pattern("glob");
  }
  return { record, problems };
}

// ---- running claude ---------------------------------------------------------------------------------------------

// Runs a command with `input` on standard input; resolves { code, stdout, stderr, wallMs, timedOut }. No shell.
function run(command, args, { cwd, input, env, timeout = INVOCATION_TIMEOUT_MS }) {
  return new Promise((done) => {
    const started = Date.now();
    const child = spawn(command[0], [...command.slice(1), ...args], { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    const out = [];
    const err = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeout);
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    child.stdin.on("error", () => {});
    child.on("error", (e) => {
      clearTimeout(timer);
      done({ code: null, stdout: "", stderr: String(e.message), wallMs: Date.now() - started, timedOut });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      done({ code, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), wallMs: Date.now() - started, timedOut });
    });
    child.stdin.end(input ?? "");
  });
}

// The tools agents/reviewer.md declares, from its frontmatter `tools:` line, in order. Throws when there is no such line,
// or when it names a tool whose paths the audit cannot check.
export function declaredTools(pluginDir) {
  const text = readFileSync(join(pluginDir, "agents", "reviewer.md"), "utf8");
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?$/m.exec(text)?.[1] ?? "";
  const line = /^tools:[ \t]*(.*?)[ \t]*$/m.exec(frontmatter)?.[1];
  const tools = line === undefined ? [] : line.split(",").map((t) => t.trim()).filter(Boolean);
  if (tools.length === 0) throw new UsageError(`agents/reviewer.md declares no tools; a calibration needs them to tell the reviewer from the default agent`);
  const unaudited = tools.filter((t) => !AUDITED_TOOLS.includes(t));
  if (unaudited.length) throw new UsageError(`agents/reviewer.md declares ${unaudited.join(", ")}, whose paths calibrate cannot audit (only ${AUDITED_TOOLS.join(", ")})`);
  return tools;
}

// The model agents/reviewer.md pins, from its frontmatter.
function pinnedModel(pluginDir) {
  const text = readFileSync(join(pluginDir, "agents", "reviewer.md"), "utf8");
  return /^---\r?\n[\s\S]*?^model:\s*(\S+)\s*$/m.exec(text)?.[1] ?? null;
}

// What score reads about a case, stored with each of its records.
const caseRecord = (c, fingerprint) => ({
  id: c.id, set: c.set, kind: c.gold ? "reviewer" : c.expected.kind, type: c.type, defect: c.defect,
  checks: c.gold ? [] : [...c.expected.checks], base_contribution: c.base_contribution, as_of: c.as_of, fingerprint, gold: c.gold ?? null
});

const stampOf = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

// The reviewer a rejection by finish names, read as the Review skill reads its line (skills/review/SKILL.md, step 4:
// "reviewer output 2", "reviewer 2"), or every reviewer when it names none. Only the message's subject, at its start,
// counts: the rest may quote reviewer text (a cited locator, a parse snippet of the reply), which must never choose
// which reviewers run again. A number above the run's reviewers names none.
export function retryTargets(message, reviewers) {
  const n = Number(/^reviewer (?:output )?(\d+)\b/.exec(String(message))?.[1]);
  return n >= 1 && n <= reviewers ? [n] : Array.from({ length: reviewers }, (_, i) => i + 1);
}

// calibrate(options) -> { code, planned?, report? }. Every path is explicit; `claude` is the command that starts claude
// (an array: the program and its first arguments), `now` gives the date of session ids and file names, `home` the folder
// whose .a4e holds the sessions (a temp folder by default, removed at the end).
export async function calibrate({
  standardDir, runs = 3, runRoot, caseIds = null, arm = "scripts-and-reviewers", maxCost, dryRun = false,
  casesFile = join(HERE, "cases.yaml"), casesRoot = HERE, goldDir = join(HERE, "gold"), repoDir = REPO, reportsDir = join(HERE, "reports"),
  pluginDir = PLUGIN, claude = ["claude"], env = process.env, home, now = () => new Date(), stdout = process.stdout
}) {
  const say = (line) => stdout.write(`${line}\n`);
  const candidate = resolve(standardDir);
  const standard = checks.loadStandard(candidate);
  const hash = standard.sha256;
  const hash12 = hash.slice(0, 12);
  const criteria = standard.version.criteria_version;
  if (standard.version.model_id !== MODEL) {
    throw new UsageError(`the candidate standard's version.json names the model_id ${standard.version.model_id}, not ${MODEL}, the model the reviewers are run with`);
  }
  const pinned = pinnedModel(pluginDir);
  if (pinned !== MODEL) throw new UsageError(`agents/reviewer.md pins the model ${pinned}, not ${MODEL}`);
  const tools = declaredTools(pluginDir);

  // The run root: never inside a standard or a content tree. It may lie outside the repository, and is created when the
  // first record is written.
  const root = resolve(runRoot);
  for (const [what, folder] of [["the candidate standard", candidate], ["the plugin's standard", join(resolve(pluginDir), "standard")], ["the repository's content/", join(REPO, "content")]]) {
    if (isWithin(root, folder)) throw new UsageError(`the run root ${root} is inside ${what} (${folder}); give a run root outside it`);
  }
  const hashDir = hashFolder(root, hash);

  const temps = [];
  const tempDir = (prefix) => {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    temps.push(dir);
    return dir;
  };
  const leftover = [];
  let sessionsHome = home;
  try {
    // The cases: cases.yaml, then gold/, then the --cases selection.
    const listed = loadCases(casesFile, casesRoot);
    const goldOut = tempDir("a4e-calibrate-gold-");
    const gold = loadGoldCases(goldDir, repoDir, { outDir: goldOut });
    const all = [...listed, ...gold];
    const byId = new Map(all.map((c) => [c.id, c]));
    if (caseIds !== null) for (const id of caseIds) if (!byId.has(id)) throw new UsageError(`no case ${id} in ${casesFile} or ${goldDir}`);
    const selected = caseIds === null ? all : all.filter((c) => caseIds.includes(c.id));
    const isReviewer = (c) => Boolean(c.gold) || c.expected.kind === "reviewer";
    const reviewerCases = arm === "scripts" ? [] : selected.filter(isReviewer);
    const scriptOnly = selected.filter((c) => !isReviewer(c));
    const reviewersOf = new Map();
    for (const c of selected) {
      const type = checks.typeConfig(standard, c.type);
      if (!type) throw new UsageError(`${c.id}: the candidate standard has no ${c.type} type`);
      reviewersOf.set(c.id, type.reviewers);
    }

    // Resume: the runs of this candidate already stored. Scored and invalid runs count; a stopped run does not, and
    // stays listed. The largest single-invocation cost stored is the first floor of the cost check.
    // A run stored as a4e/calibration-run@2 was made without the one retry (candidate 1fc1db837fa1): it is counted and
    // scored as it was stored, and no new run is added beside it.
    const counted = new Map(selected.map((c) => [c.id, 0]));
    let largest = 0;
    let oldRuns = 0;
    if (existsSync(hashDir)) {
      const stored = loadStored(root, hash);
      for (const r of stored.runs) {
        if (counted.has(r.case) && r.status !== "stopped") counted.set(r.case, counted.get(r.case) + 1);
        for (const i of r.invocations) if (finiteNumber(i.cost_usd)) largest = Math.max(largest, i.cost_usd);
        if (r.schema === OLD_RUN_SCHEMA) oldRuns++;
      }
    }
    const need = new Map(reviewerCases.map((c) => [c.id, Math.max(0, runs - counted.get(c.id))]));
    const already = reviewerCases.reduce((n, c) => n + Math.min(runs, counted.get(c.id)), 0);
    const perRun = reviewerCases.reduce((n, c) => n + reviewersOf.get(c.id), 0);
    const planned = reviewerCases.reduce((n, c) => n + need.get(c.id) * reviewersOf.get(c.id), 0);
    // The runs to make, taken in turn over the cases: each case's first missing run, then its second.
    const plan = [];
    for (let k = 1; k <= runs; k++) for (const c of reviewerCases) if (need.get(c.id) >= k) plan.push({ c, run: counted.get(c.id) + k });

    if (planned > 0 && oldRuns > 0) {
      throw new UsageError(`${oldRuns} run${oldRuns === 1 ? "" : "s"} stored for this candidate under ${root} ${oldRuns === 1 ? "was" : "were"} made without the one retry (${OLD_RUN_SCHEMA}); a calibration never mixes the two, so give a new run root`);
    }

    const settings = reviewerSettings(env.CLAUDE_CONFIG_DIR ? resolve(env.CLAUDE_CONFIG_DIR) : join(homedir(), ".claude"));
    if (dryRun) {
      say(`candidate standard: ${hash} (criteria version ${criteria})`);
      say(`arm: ${arm}`);
      say(`each reviewer: claude ${reviewerArgs(resolve(pluginDir), "<what is left of --max-cost>", settings).join(" ")}`);
      say("  with the Review skill's three-line prompt on standard input, in the run's sandbox folder, and CLAUDE_CODE_DISABLE_AUTO_MEMORY=1");
      say(`  reviewer tools, from agents/reviewer.md: ${tools.join(", ")} (a run is valid only if its init event lists exactly these)`);
      if (planned > 0) say("  an output finish rejects gets the Review skill's one retry, a fresh reviewer, which is not in the planned count");
      for (const { c, run: r } of plan) say(`run ${r}: ${c.id} (${c.type}, ${reviewersOf.get(c.id)} reviewer${reviewersOf.get(c.id) === 1 ? "" : "s"})`);
      say(`script cases checked by the validator only: ${scriptOnly.length}`);
      say(`planned invocations: ${planned} (${reviewerCases.length} reviewer cases x ${runs} runs, ${perRun} reviewers a run; ${already} counted runs already stored are not repeated)`);
      return { code: 0, planned };
    }
    if (planned > 0 && maxCost === undefined) throw new UsageError(`--max-cost is required whenever a model is called; ${USAGE}`);

    // The report is refused before anything runs if it exists.
    const full = caseIds === null;
    const suffix = randomBytes(3).toString("hex");
    const partialReport = (stoppedRun) => join(hashDir, "reports", `${stampOf(now())}-${suffix}-${arm}${stoppedRun ? "-stopped" : ""}.md`);
    const completeReport = join(resolve(reportsDir), `${hash12}${arm === "scripts" ? "-scripts" : ""}.md`);
    let reportFile = full ? completeReport : partialReport(false);
    if (existsSync(reportFile)) throw new UsageError(`${reportFile} already exists; a report is never overwritten (a revised candidate has a new hash and a new report)`);

    // Build each case into a neutral folder and run the validator on it; nothing is written until every case passes.
    const casesDir = tempDir("a4e-calibrate-cases-");
    const built = new Map();
    const scriptRecords = [];
    selected.forEach((c, i) => {
      const { dir } = inject(c.dir, c.gold ? null : c.defect, join(casesDir, `case-${i + 1}`));
      const findings = checks.runValidation(null, { contributionDir: dir, standardDir: candidate, today: c.as_of });
      const failed = [...new Set(findings.map((f) => f.check ?? `rule:${f.rule}`))].sort();
      const fingerprint = checks.fingerprint(dir);
      if (isReviewer(c) && failed.length > 0) {
        throw new UsageError(`${c.id} is a reviewer case but fails the script checks ${failed.join(", ")} with this candidate; a reviewer case must pass every script check`);
      }
      const file = join(hashDir, "scripts", `${c.id}.json`);
      if (existsSync(file)) {
        const before = JSON.parse(readFileSync(file, "utf8"));
        if (before.case.fingerprint !== fingerprint || JSON.stringify(before.failed) !== JSON.stringify(failed)) {
          throw new UsageError(`${c.id} changed since an earlier calibration of this candidate under ${root} (its fingerprint or script result differs); use a new run root`);
        }
      } else {
        scriptRecords.push([file, {
          schema: "a4e/calibration-script@1", standard_sha256: hash, criteria_version: criteria, case: caseRecord(c, fingerprint), failed,
          findings: findings.map((f) => ({ check: f.check ?? null, rule: f.rule ?? null, file: f.file ? relative(dir, f.file).split(sep).join("/") : null, message: f.message }))
        }]);
      }
      built.set(c.id, { dir, fingerprint });
    });
    // The gold folders, named after their cases, are not needed once every case is built.
    rmSync(goldOut, { recursive: true, force: true });
    mkdirSync(join(hashDir, "scripts"), { recursive: true });
    for (const [file, record] of scriptRecords) writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
    say(`checked ${selected.length} cases with the validator (candidate ${hash12}, criteria version ${criteria})`);
    if (reviewerCases.length > 0) say(`reviewer runs to make: ${plan.length} (${planned} invocations; ${already} counted runs already stored)`);

    // The reviewer runs.
    if (sessionsHome === undefined) sessionsHome = tempDir("a4e-calibrate-home-");
    const exec = async (cmd, args) => {
      if (cmd !== "claude") throw Object.assign(new Error(`${cmd} is not run by calibrate`), { code: "ENOENT" });
      const r = await run(claude, args, { env: childEnv(env), timeout: 60 * 1000 });
      if (r.code !== 0) throw new Error(r.stderr || `claude ${args.join(" ")} exited ${r.code}`);
      return { stdout: r.stdout };
    };
    let total = 0;
    let stopped = null;
    let invocation = 0;
    // Why nothing more may start: the limit is reached, or what is left is below `units` times the largest cost seen.
    const floor = (units) => {
      const left = maxCost - total;
      if (left <= 0) return `the running total ${usd(total)} reached --max-cost ${usd(maxCost)}`;
      if (left < largest * units) return `what is left of --max-cost, ${usd(left)}, is below ${units === 1 ? "" : `${units} times `}the largest single invocation so far, ${usd(largest)}`;
      return null;
    };
    for (const { c, run: r } of plan) {
      stopped = floor(reviewersOf.get(c.id));
      if (stopped) break;
      const { dir, fingerprint } = built.get(c.id);
      const prep = await prepare({ mode: "calibration", dir, standardDir: candidate, caseId: c.id, runRoot: root, today: c.as_of, home: sessionsHome, pluginDir, now: now() });
      if (prep.status !== "ready") throw new Error(`prepare refused ${c.id} (${prep.status}): ${prep.message ?? JSON.stringify(prep.findings)}`);
      leftover.push(prep.sessionId);
      const record = {
        schema: RUN_SCHEMA, standard_sha256: hash, criteria_version: criteria, case: caseRecord(c, fingerprint),
        requested_model: MODEL, requested_agent: REVIEWER_AGENT, requested_tools: [...tools],
        session: prep.sessionId, run: r, reviewers: prep.reviewers, status: "running", reason: null, started: now().toISOString(),
        first_attempt: null, retried: [], lead_ins_dropped: [], invocations: []
      };
      const save = () => writeFileSync(join(prep.runDir, "run.json"), `${JSON.stringify(record, null, 2)}\n`);
      save();

      // One reviewer invocation. Attempt 1 is the reviewer's first; attempt 2 is the one retry, whose files take a -retry
      // suffix so the first stay as they were. -> the reply's text, or null when the run ended (record.status says how).
      const invoke = async (n, attempt) => {
        const before = floor(1);
        if (before) {
          stopped = before;
          record.status = "stopped";
          record.reason = `the cost limit stopped the run before ${attempt === 1 ? `reviewer ${n}` : `the retry of reviewer ${n}`} started: ${before}`;
          return null;
        }
        invocation++;
        const res = await run(claude, reviewerArgs(resolve(pluginDir), budgetText(maxCost - total), settings), {
          cwd: prep.sandboxDir, input: reviewerPrompt(prep.sandboxDir, prep.promptPath), env: childEnv(env)
        });
        const suffix = attempt === 1 ? "" : "-retry";
        const stream = `reviewer-${n}${suffix}.stream.jsonl`;
        writeFileSync(join(prep.runDir, stream), res.stdout, { flag: "wx" });
        const audit = auditStream(res.stdout, res.stderr, prep.sandboxDir, tools, resolve(pluginDir));
        const reply = audit.result;
        const text = reply !== null && typeof reply.result === "string" ? reply.result : null;
        const cost = reply !== null && finiteNumber(reply.total_cost_usd) ? reply.total_cost_usd : null;
        const output = text === null ? null : `reviewer-${n}${suffix}.json`;
        if (output) writeFileSync(join(prep.runDir, output), text, { flag: "wx" });
        const ms = reply !== null && finiteNumber(reply.duration_ms) ? reply.duration_ms : res.wallMs;
        if (cost !== null) {
          total += cost;
          largest = Math.max(largest, cost);
        }
        const failure = res.timedOut ? "timed out" : res.code !== 0 ? `exited with ${res.code}` : reply === null ? "gave no result event"
          : reply.is_error !== false || reply.subtype !== "success" ? `reported an error or no success (${reply.subtype ?? "no subtype"})` : text === null ? "returned no result" : cost === null ? "reported no cost" : null;
        // A reply cut off by its budget, or that failed once the budget ran out, is the cost limit's doing.
        const cut = reply?.subtype === "error_max_budget_usd" || (failure !== null && cost !== null && total >= maxCost);
        record.invocations.push({
          reviewer: n, attempt, exit_code: res.code, timed_out: res.timedOut, cost_usd: cost, minutes: Math.round((ms / 60000) * 1000) / 1000,
          duration_ms: finiteNumber(reply?.duration_ms) ? reply.duration_ms : null, wall_ms: res.wallMs, subtype: reply?.subtype ?? null,
          is_error: reply?.is_error ?? null, models: audit.observed.usage_models, observed: audit.observed, problems: audit.problems,
          stream, output, stderr: res.stderr.slice(0, 2000) || null
        });
        // A cut is stopped even when its stream also shows a problem (a cut before any model turn leaves no usage, say):
        // a stopped run does not count, so resume makes it again; the problems stay recorded on the invocation. A stream
        // problem or a failed invocation makes the run invalid and is never retried: owner decision 41 gives calibration
        // the retry for an output finish rejects, unlike the Review skill's step 3, which also retries a failed reviewer.
        if (cut) {
          record.status = "stopped";
          record.reason = `reviewer ${n} was cut off by the cost limit (${reply?.subtype ?? failure})${audit.problems.length ? `; its stream also showed: ${audit.problems.join("; ")}` : ""}`;
        } else if (audit.problems.length > 0) {
          record.status = "invalid";
          record.reason = `reviewer ${n}: ${audit.problems.join("; ")}`;
        } else if (failure) {
          record.status = "invalid";
          record.reason = `reviewer ${n} ${failure}`;
        }
        if (cut) stopped = `invocation ${invocation} was cut off by the cost limit; the running total is ${usd(total)} of --max-cost ${usd(maxCost)}`;
        else if (cost === null) stopped = `invocation ${invocation} reported no cost, so --max-cost cannot be kept`;
        save();
        return record.status === "running" ? text : null;
      };
      // finish on the replies as they stand; a rejection is thrown.
      const finishRun = async () => {
        const done = await finish({ sessionId: prep.sessionId, outputs, mode: "review", home: sessionsHome, pluginDir, exec, now: now() });
        record.status = "scored";
        record.lead_ins_dropped = done.lead_ins_dropped ?? [];
      };

      const outputs = [];
      for (let n = 1; n <= prep.reviewers; n++) {
        const text = await invoke(n, 1);
        if (text === null) break;
        outputs.push(text);
      }
      if (record.status === "running") {
        try {
          await finishRun();
        } catch (err) {
          record.first_attempt = { status: "invalid", reason: err.message };
          if (err?.name !== "ReviewOutputError") {
            record.status = "invalid";
            record.reason = err.message;
          } else {
            // The Review skill's one retry (skills/review/SKILL.md, step 4): a fresh reviewer, in the same kept session,
            // for the output named at the start of the rejection, or for every one (retryTargets); each retry's reply
            // takes the rejected one's place and every other reply is kept. Any rejection after it is final, whichever output it names.
            record.retried = retryTargets(err.message, prep.reviewers);
            save();
            for (const n of record.retried) {
              const text = await invoke(n, 2);
              if (text === null) break;
              outputs[n - 1] = text;
            }
            if (record.status === "running") {
              try {
                await finishRun();
              } catch (again) {
                record.status = "invalid";
                record.reason = again.message;
              }
            }
          }
        }
      }
      if (record.first_attempt === null && record.status !== "stopped") record.first_attempt = { status: record.status, reason: record.reason };
      record.finished = now().toISOString();
      save();
      const notes = [
        record.reason,
        record.retried.length ? `after the one retry of reviewer ${record.retried.join(" and ")}` : null,
        record.lead_ins_dropped.length ? `finish dropped the lead-in of reviewer output ${record.lead_ins_dropped.map((l) => l.output).join(" and ")}` : null
      ].filter(Boolean);
      say(`run ${r} of ${runs}, ${c.id}: ${record.status}${notes.length ? ` (${notes.join("; ")})` : ""}; running total ${usd(total)}`);
      if (stopped) break;
    }
    if (stopped) say(`stopped: ${stopped}`);

    // The report of every run stored for this candidate. A stopped calibration's report goes under the run root, so it
    // never takes the complete report's place.
    if (stopped) reportFile = partialReport(true);
    const stored = loadStored(root, hash);
    const report = score({ cases: stored.cases, runs: stored.runs, scriptResults: stored.scriptResults, arm });
    mkdirSync(dirname(reportFile), { recursive: true });
    writeReport(reportFile, renderReport(report, {
      label: "pilot", ...stored.meta, model: MODEL, generated: now().toISOString().slice(0, 10), arm, run_list: stored.runList
    }));
    say(`this calibration's reported cost: ${usd(total)} over ${invocation} reviewer invocations`);
    say(`report: ${reportFile}`);
    return { code: stopped ? 1 : 0, report: reportFile };
  } finally {
    // A session that was not finished keeps its sandbox and session file: both are removed, never the run folder.
    if (sessionsHome !== undefined) {
      for (const id of leftover) {
        rmSync(sandboxPath(id), { recursive: true, force: true });
        rmSync(join(a4eHome({ home: sessionsHome }), "sessions", `${id}.json`), { force: true });
      }
    }
    for (const dir of temps) rmSync(dir, { recursive: true, force: true });
  }
}

// The command: parses the flags, calls calibrate and prints one line per run. `deps` holds what tests replace (the
// claude command, the folders, the clock and the output streams).
export async function main(argv, deps = {}) {
  const stderr = deps.stderr ?? process.stderr;
  try {
    let parsed;
    try {
      parsed = parseArgs({
        args: argv, strict: true, allowPositionals: false,
        options: {
          "standard-dir": { type: "string" }, runs: { type: "string" }, "run-root": { type: "string" }, cases: { type: "string" },
          arm: { type: "string" }, "max-cost": { type: "string" }, "dry-run": { type: "boolean" }
        }
      });
    } catch (err) {
      throw new UsageError(`${err.message}; ${USAGE}`);
    }
    const v = parsed.values;
    if (!v["standard-dir"]) throw new UsageError(`--standard-dir is required; ${USAGE}`);
    let runs = 3;
    if (v.runs !== undefined) {
      runs = Number(v.runs);
      if (!/^\d+$/.test(v.runs) || runs < 1 || runs > MAX_RUNS) throw new UsageError(`--runs must be a whole number from 1 to ${MAX_RUNS}`);
    }
    const arm = v.arm ?? "scripts-and-reviewers";
    if (!ARMS.includes(arm)) throw new UsageError("--arm must be scripts or scripts-and-reviewers");
    let maxCost;
    if (v["max-cost"] !== undefined) {
      maxCost = Number(v["max-cost"]);
      if (!/^\d+(\.\d+)?$/.test(v["max-cost"]) || !(maxCost > 0)) throw new UsageError("--max-cost must be a positive amount in US dollars, such as 25 or 12.50");
    }
    const caseIds = v.cases === undefined ? null : v.cases.split(",").map((s) => s.trim()).filter(Boolean);
    if (caseIds !== null && caseIds.length === 0) throw new UsageError("--cases names no case");
    const { stderr: _e, ...rest } = deps;
    const result = await calibrate({
      ...rest, standardDir: v["standard-dir"], runs, runRoot: v["run-root"] ?? join(HERE, "runs"), caseIds, arm, maxCost, dryRun: Boolean(v["dry-run"])
    });
    return result.code;
  } catch (err) {
    stderr.write(`calibrate: ${err.message}\n`);
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
