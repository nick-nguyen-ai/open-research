#!/usr/bin/env node
// npm run calibrate -- --standard-dir <dir> [--runs 3] [--run-root evals/review/runs] [--cases <id,...>]
//                      [--arm scripts|scripts-and-reviewers] [--max-cost <usd>] [--dry-run]
//
// Measures a candidate standard on the calibration cases (Task 58; spec 6.7; B09, N17, N48, N63, N65; decisions 23,
// 24 and 28). Every value is an explicit argument to the library calls (N17). For each case of cases.yaml and of
// gold/ (loadGoldCases), in the order they are listed:
//   1. the case is built through inject (a clean case and a gold case with defect null), so SOURCE.md, targets.yaml and
//      reviews/ never reach a reviewer;
//   2. the validator runs on it with the candidate standard and the case's as_of date as today, and its result is
//      stored under <run-root>/<hash 12>/scripts/<case>.json. A reviewer case must pass every script check;
//   3. in the scripts-and-reviewers arm, each reviewer case is run `--runs` times, the runs taken in turn over the cases
//      (run 1 of every case, then run 2): review prepare in calibration mode (lib/session.mjs, with the case's as_of
//      as today), one `claude -p` per reviewer the candidate's type file asks for, then review finish. This is the
//      Review skill's own path: prepare, the reviewers, finish.
// Then the report of every run stored for this candidate (score.mjs) is written, labelled pilot. It is
// reports/<hash 12>.md (reports/<hash 12>-scripts.md for the scripts arm) when every case ran and every planned run
// was made, and <run-root>/<hash 12>/reports/<time>-<arm>.md, which git ignores, for a --cases subset or a calibration
// that was stopped, so neither can take the place of the complete report. A report is never overwritten, and the
// complete report's file is refused before anything runs if it exists.
//
// How a reviewer is started. The Review skill starts each reviewer as an `a4e:reviewer` agent with a three-line
// prompt naming the sandbox and the instructions file. A calibration run starts the same agent as the main thread of a
// non-interactive session:
//   claude -p --plugin-dir <toolkit/plugins/a4e> --agent a4e:reviewer --model claude-opus-5-5 --output-format json
//          --no-session-persistence --permission-mode dontAsk --allowedTools Read,Glob,Grep --max-budget-usd <left>
// with the same three-line prompt on standard input and the session's sandbox as the working folder. The run's working
// folder is the sandbox, and the agent's own instructions confine it to the sandbox, as in the skill; the allowed tools
// are read-only, but a read by absolute path is not blocked by the tool permissions. The agent's own definition (agents/reviewer.md) sets its prompt,
// its tools and its model; the model is also passed explicitly and must be the candidate's model_id. The JSON reply's
// `result` is saved unchanged as <run folder>/reviewer-<n>.json and given to finish, which decides whether it is
// usable; `total_cost_usd` is recorded for each invocation.
//
// Paid-call safety: --max-cost is required whenever a model is called. Before each invocation the running total is
// compared with it, and once it reaches the limit nothing more is started; each invocation is also given only what is
// left (--max-budget-usd). A reply without a readable cost stops the calibration, as the limit cannot be kept without
// it. --dry-run lists the planned invocations (cases x runs x reviewers) and calls nothing.
//
// A run that does not finish stays: its run folder holds run.json and whatever replies came, and no scorecard.json.
// It counts as invalid output, or as stopped when the cost limit stopped it (N48).
// Exit 0 when every planned run was made, 1 when the cost limit or a missing cost stopped the calibration (the report
// is still written), 2 for a usage error or a refusal (nothing is run).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { inject, loadCases } from "./inject.mjs";
import { loadGoldCases } from "./gold.mjs";
import { ARMS, loadStored, renderReport, score, writeReport } from "./score.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");
const PLUGIN = join(REPO, "toolkit", "plugins", "a4e");
const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);
const { prepare, finish, sandboxPath } = await import(pathToFileURL(join(PLUGIN, "lib", "session.mjs")).href);
const { a4eHome } = await import(pathToFileURL(join(PLUGIN, "lib", "config.mjs")).href);

// The reviewer model (decisions 24 and 28): passed explicitly to claude, and the model agents/reviewer.md pins.
export const MODEL = "claude-opus-5-5";
export const REVIEWER_AGENT = "a4e:reviewer";
export const MAX_RUNS = 20;
// A reviewer that has not replied after this long is a failed invocation.
const INVOCATION_TIMEOUT_MS = 30 * 60 * 1000;
const USAGE = "usage: npm run calibrate -- --standard-dir <dir> [--runs 3] [--run-root evals/review/runs] [--cases <id,...>] [--arm scripts|scripts-and-reviewers] [--max-cost <usd>] [--dry-run]";

class UsageError extends Error {}

// The Review skill's reviewer prompt (skills/review/SKILL.md, step 3), exactly.
const reviewerPrompt = (sandboxDir, promptPath) =>
  `Sandbox: ${sandboxDir}\nInstructions: ${promptPath}\nRead the instructions file first and follow it. Reply with the one JSON object it describes and nothing else.\n`;

// The arguments of one reviewer invocation; the prompt goes on standard input.
export const reviewerArgs = (pluginDir, budget) => [
  "-p", "--plugin-dir", pluginDir, "--agent", REVIEWER_AGENT, "--model", MODEL, "--output-format", "json",
  "--no-session-persistence", "--permission-mode", "dontAsk", "--allowedTools", "Read,Glob,Grep", "--max-budget-usd", budget
];

const usd = (v) => `$${v.toFixed(2)}`;
const budgetText = (v) => String(Math.max(0, Math.floor(v * 10000) / 10000));
const isWithin = (path, folder) => {
  const rel = relative(folder, path);
  return rel === "" || (!rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel));
};
// The environment claude gets: the caller's, without any A4E evaluation variable.
const childEnv = (env) => Object.fromEntries(Object.entries(env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$)/i.test(k)));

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

// calibrate(options) -> { code, report? }. Every path is explicit; `claude` is the command that starts claude (an array:
// the program and its first arguments), `now` gives the date of session ids and file names, `home` the folder whose
// .a4e holds the sessions (a temp folder by default, removed at the end).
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
    const gold = loadGoldCases(goldDir, repoDir, { outDir: tempDir("a4e-calibrate-gold-") });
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
    const perRun = reviewerCases.reduce((n, c) => n + reviewersOf.get(c.id), 0);
    const planned = perRun * runs;

    if (dryRun) {
      say(`candidate standard: ${hash} (criteria version ${criteria})`);
      say(`arm: ${arm}`);
      say(`each reviewer: claude ${reviewerArgs(resolve(pluginDir), "<what is left of --max-cost>").join(" ")}`);
      say("  with the Review skill's three-line prompt on standard input, in the run's sandbox folder");
      for (let r = 1; r <= runs; r++) for (const c of reviewerCases) say(`run ${r}: ${c.id} (${c.type}, ${reviewersOf.get(c.id)} reviewer${reviewersOf.get(c.id) === 1 ? "" : "s"})`);
      say(`script cases checked by the validator only: ${scriptOnly.length}`);
      say(`planned invocations: ${planned} (${reviewerCases.length} reviewer cases x ${runs} runs, ${perRun} reviewers a run)`);
      return { code: 0, planned };
    }
    if (reviewerCases.length > 0 && maxCost === undefined) throw new UsageError(`--max-cost is required whenever a model is called; ${USAGE}`);

    // The report is refused before anything runs if it exists.
    const full = caseIds === null;
    const partialReport = (stoppedRun) => join(resolve(runRoot), hash12, "reports",
      `${now().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}-${arm}${stoppedRun ? "-stopped" : ""}.md`);
    const completeReport = join(resolve(reportsDir), `${hash12}${arm === "scripts" ? "-scripts" : ""}.md`);
    let reportFile = full ? completeReport : partialReport(false);
    if (existsSync(reportFile)) throw new UsageError(`${reportFile} already exists; a report is never overwritten (a revised candidate has a new hash and a new report)`);

    // The run root: created here (prepare never creates it), never inside a standard or a content tree.
    const root = resolve(runRoot);
    for (const [what, folder] of [["the candidate standard", candidate], ["the plugin's standard", join(resolve(pluginDir), "standard")], ["the repository's content/", join(REPO, "content")]]) {
      if (isWithin(root, folder)) throw new UsageError(`the run root ${root} is inside ${what} (${folder}); give a run root outside it`);
    }
    const hashDir = join(root, hash12);
    const scriptsDir = join(hashDir, "scripts");
    mkdirSync(scriptsDir, { recursive: true });

    // Build each case and run the validator on it.
    const casesDir = tempDir("a4e-calibrate-cases-");
    const built = new Map();
    for (const c of selected) {
      const { dir } = inject(c.dir, c.gold ? null : c.defect, join(casesDir, c.id));
      const findings = checks.runValidation(null, { contributionDir: dir, standardDir: candidate, today: c.as_of });
      const failed = [...new Set(findings.map((f) => f.check ?? `rule:${f.rule}`))].sort();
      const fingerprint = checks.fingerprint(dir);
      if (isReviewer(c) && failed.length > 0) {
        throw new UsageError(`${c.id} is a reviewer case but fails the script checks ${failed.join(", ")} with this candidate; a reviewer case must pass every script check`);
      }
      const record = {
        schema: "a4e/calibration-script@1", standard_sha256: hash, criteria_version: criteria, case: caseRecord(c, fingerprint), failed,
        findings: findings.map((f) => ({ check: f.check ?? null, rule: f.rule ?? null, file: f.file ? relative(dir, f.file).split(sep).join("/") : null, message: f.message }))
      };
      const file = join(scriptsDir, `${c.id}.json`);
      if (existsSync(file)) {
        const before = JSON.parse(readFileSync(file, "utf8"));
        if (before.case.fingerprint !== fingerprint || JSON.stringify(before.failed) !== JSON.stringify(failed)) {
          throw new UsageError(`${c.id} changed since an earlier calibration of this candidate under ${root} (its fingerprint or script result differs); use a new run root`);
        }
      } else writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
      built.set(c.id, { dir, fingerprint });
    }
    say(`checked ${selected.length} cases with the validator (candidate ${hash12}, criteria version ${criteria})`);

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
    outer: for (let r = 1; r <= runs; r++) {
      for (const c of reviewerCases) {
        if (total >= maxCost) {
          stopped = `the running total ${usd(total)} reached --max-cost ${usd(maxCost)}`;
          break outer;
        }
        const { dir, fingerprint } = built.get(c.id);
        const prep = await prepare({ mode: "calibration", dir, standardDir: candidate, caseId: c.id, runRoot: root, today: c.as_of, home: sessionsHome, pluginDir, now: now() });
        if (prep.status !== "ready") throw new Error(`prepare refused ${c.id} (${prep.status}): ${prep.message ?? JSON.stringify(prep.findings)}`);
        leftover.push(prep.sessionId);
        const record = {
          schema: "a4e/calibration-run@1", standard_sha256: hash, criteria_version: criteria, case: caseRecord(c, fingerprint),
          model: MODEL, agent: REVIEWER_AGENT, session: prep.sessionId, run: r, reviewers: prep.reviewers, status: "running", reason: null,
          started: now().toISOString(), invocations: []
        };
        const save = () => writeFileSync(join(prep.runDir, "run.json"), `${JSON.stringify(record, null, 2)}\n`);
        save();
        const outputs = [];
        for (let n = 1; n <= prep.reviewers; n++) {
          if (total >= maxCost) {
            stopped = `the running total ${usd(total)} reached --max-cost ${usd(maxCost)}`;
            record.status = "stopped";
            record.reason = `the cost limit was reached before reviewer ${n} started`;
            break;
          }
          invocation++;
          const res = await run(claude, reviewerArgs(resolve(pluginDir), budgetText(maxCost - total)), {
            cwd: prep.sandboxDir, input: reviewerPrompt(prep.sandboxDir, prep.promptPath), env: childEnv(env)
          });
          let reply = null;
          try {
            reply = JSON.parse(res.stdout);
          } catch {
            reply = null;
          }
          const text = reply !== null && typeof reply.result === "string" ? reply.result : null;
          const cost = reply !== null && typeof reply.total_cost_usd === "number" && Number.isFinite(reply.total_cost_usd) ? reply.total_cost_usd : null;
          const output = text === null ? null : `reviewer-${n}.json`;
          if (output) writeFileSync(join(prep.runDir, output), text, { flag: "wx" });
          const ms = reply !== null && typeof reply.duration_ms === "number" ? reply.duration_ms : res.wallMs;
          record.invocations.push({
            reviewer: n, exit_code: res.code, timed_out: res.timedOut, cost_usd: cost, minutes: Math.round((ms / 60000) * 1000) / 1000,
            duration_ms: reply?.duration_ms ?? null, wall_ms: res.wallMs, subtype: reply?.subtype ?? null, is_error: reply?.is_error ?? null,
            models: Object.keys(reply?.modelUsage ?? {}).sort(), output, stderr: res.stderr.slice(0, 2000) || null
          });
          if (cost !== null) total += cost;
          const failure = res.timedOut ? "timed out" : res.code !== 0 ? `exited with ${res.code}` : reply === null ? "replied with something that is not claude's JSON result"
            : reply.is_error === true ? `reported an error (${reply.subtype ?? "no subtype"})` : text === null ? "returned no result" : cost === null ? "reported no cost" : null;
          if (failure) {
            record.status = "invalid";
            record.reason = `reviewer ${n} ${failure}`;
            if (cost === null) stopped = `invocation ${invocation} reported no cost, so --max-cost cannot be kept`;
            break;
          }
          outputs.push(text);
          save();
        }
        if (record.status === "running") {
          try {
            await finish({ sessionId: prep.sessionId, outputs, mode: "review", home: sessionsHome, pluginDir, exec, now: now() });
            record.status = "scored";
          } catch (err) {
            record.status = "invalid";
            record.reason = err.message;
          }
        }
        record.finished = now().toISOString();
        save();
        say(`run ${r} of ${runs}, ${c.id}: ${record.status}${record.reason ? ` (${record.reason})` : ""}; running total ${usd(total)}`);
        if (stopped) break outer;
      }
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
    if (!v["dry-run"] && arm === "scripts-and-reviewers" && maxCost === undefined) throw new UsageError(`--max-cost is required whenever a model is called; ${USAGE}`);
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
