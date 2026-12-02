#!/usr/bin/env node
// eval.mjs <skill> [case] [--runs <n>] [--ablation none|with-without]
//
// Runs a skill's evaluation cases with Claude Code's `claude plugin eval` (from the repository root:
// `npm run eval -- <skill> [case]`). Evaluations run locally under WSL2, never in CI and never on native
// Windows. Steps: refuse on native Windows; check every setup.sh is fresh (build-scaffold.mjs --check);
// run claude plugin eval with an argument array (no shell); read its JSON result; append one row per case to
// evals/attempts.csv, failed attempts included (N48); print the table. Exit 0 when every case scored 1.0,
// 1 when any case scored less, 2 for usage errors, a refusal, a stale scaffold or a run that left no result.
//
// The result format is not documented by `claude plugin eval --help`; it is read as
// { cases: [{ name, aggregates: { score, delta? }, arms: { with: [run...] } }] }, the shape the installed
// version's report is built from (see evals/README.md).
import { spawn, execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ScaffoldError, checkScaffolds, findCases } from "./build-scaffold.mjs";

const EVALS_DIR = dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = resolve(EVALS_DIR, "..");
const REPO_ROOT = resolve(PLUGIN_DIR, "..", "..", "..");
export const PLUGIN_TARGET = "toolkit/plugins/a4e";
export const WSL2_MESSAGE = "claude plugin eval needs a sandbox; run this under WSL2";
export const ALLOW_TOOLS = ["Read", "Write", "Edit", "Glob", "Grep", "Agent", "Bash(node:*)", "Bash(git:*)", "Bash(gh:*)"];
export const ATTEMPTS_HEADER = "date,plugin_version,git_commit,skill,case,runs,score,passed,ablation_delta";
const NAME = /^[a-z0-9][a-z0-9-]*$/;
const USAGE = "usage: npm run eval -- <skill> [case] [--runs <n>] [--ablation none|with-without]\n";

class UsageError extends Error {}

// Runs a command with the terminal attached; resolves { code }. No shell is involved.
function runAttached(cmd, args, options) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", ...options });
    child.on("error", reject);
    child.on("close", (code) => resolvePromise({ code }));
  });
}

// The commit evaluated, with "-dirty" when the plugin folder has uncommitted changes.
function currentCommit(repoRoot) {
  const git = (args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
  try {
    const sha = git(["rev-parse", "--short=12", "HEAD"]);
    return git(["status", "--porcelain", "--", PLUGIN_TARGET]) === "" ? sha : `${sha}-dirty`;
  } catch {
    return "unknown";
  }
}

const pluginVersionOf = () => JSON.parse(readFileSync(join(PLUGIN_DIR, ".claude-plugin", "plugin.json"), "utf8")).version;

function parse(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, strict: true, options: { runs: { type: "string" }, ablation: { type: "string" } } });
  } catch (err) {
    throw new UsageError(err.message);
  }
  const { values, positionals } = parsed;
  const [skill, caseName, ...rest] = positionals;
  if (skill === undefined || rest.length > 0) throw new UsageError("give one skill and at most one case");
  if (!NAME.test(skill) || (caseName !== undefined && !NAME.test(caseName))) throw new UsageError("skill and case names are lowercase letters, digits and hyphens");
  let runs;
  if (values.runs !== undefined) {
    runs = Number(values.runs);
    if (!/^\d+$/.test(values.runs) || runs < 1 || runs > 50) throw new UsageError("--runs must be a whole number from 1 to 50");
  }
  const ablation = values.ablation ?? "none";
  if (ablation !== "none" && ablation !== "with-without") throw new UsageError("--ablation must be none or with-without");
  return { skill, caseName, runs, ablation };
}

const csvField = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll("\"", "\"\"")}"` : String(v));

// The per-case rows of a claude plugin eval result; throws when the shape is not the expected one.
function caseRows(result) {
  if (!Array.isArray(result?.cases)) throw new Error("the result has no cases list; the claude plugin eval result format may have changed");
  return result.cases.map((c) => {
    const score = c?.aggregates?.score;
    if (typeof c?.name !== "string" || typeof score !== "number") throw new Error("a case in the result has no name or score; the claude plugin eval result format may have changed");
    const cut = c.name.indexOf("--");
    return {
      skill: cut > 0 ? c.name.slice(0, cut) : c.name,
      case: cut > 0 ? c.name.slice(cut + 2) : "",
      runs: Array.isArray(c.arms?.with) ? c.arms.with.length : "",
      score,
      passed: score >= 1,
      delta: typeof c.aggregates.delta === "number" ? c.aggregates.delta : ""
    };
  });
}

function table(rows) {
  const head = ["case", "runs", "score", "passed", "ablation_delta"];
  const body = rows.map((r) => [r.case, String(r.runs), String(r.score), r.passed ? "yes" : "no", String(r.delta)]);
  const width = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
  return [head, ...body].map((cells) => cells.map((c, i) => c.padEnd(width[i])).join("  ").trimEnd()).join("\n") + "\n";
}

// Returns the exit code. Everything that touches the machine is injectable for tests.
export async function main(argv, {
  platform = process.platform, exec = runAttached, evalsDir = EVALS_DIR, repoRoot = REPO_ROOT,
  attemptsFile = join(EVALS_DIR, "attempts.csv"), now = new Date(), gitCommit = () => currentCommit(repoRoot),
  pluginVersion, stdout = process.stdout, stderr = process.stderr
} = {}) {
  if (argv.includes("--help") || argv.includes("-h")) {
    stdout.write(USAGE);
    return 0;
  }
  if (platform === "win32") {
    stderr.write(`${WSL2_MESSAGE}\n`);
    return 2;
  }
  let opts;
  try {
    opts = parse(argv);
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    stderr.write(`eval: ${err.message}\n${USAGE}`);
    return 2;
  }
  const { skill, caseName, runs, ablation } = opts;
  const caseDirs = findCases(evalsDir).filter((d) => dirname(d) === join(evalsDir, skill) && (caseName === undefined || d === join(evalsDir, skill, caseName)));
  if (caseDirs.length === 0) {
    stderr.write(`eval: no evaluation case ${caseName === undefined ? `for skill "${skill}"` : `"${skill}/${caseName}"`} under ${evalsDir}\n`);
    return 2;
  }
  let stale;
  try {
    stale = checkScaffolds(evalsDir);
  } catch (err) {
    if (!(err instanceof ScaffoldError)) throw err;
    stderr.write(`eval: ${err.message}\n`);
    return 2;
  }
  if (stale.length > 0) {
    for (const path of stale) stderr.write(`stale or missing: ${path}\n`);
    stderr.write("eval: run node toolkit/plugins/a4e/evals/build-scaffold.mjs and commit the result first\n");
    return 2;
  }

  const tmp = mkdtempSync(join(tmpdir(), "a4e-eval-"));
  const json = join(tmp, "result.json");
  try {
    const args = [
      "plugin", "eval", PLUGIN_TARGET, "--case", `${skill}--${caseName ?? "*"}`, "--scaffold",
      ...(runs === undefined ? [] : ["--runs", String(runs)]),
      "--no-publish", "--json", json, "--ablation", ablation, "--trust-plugin",
      "--allow-tools", ...ALLOW_TOOLS
    ];
    let code;
    try {
      ({ code } = await exec("claude", args, { cwd: repoRoot }));
    } catch (err) {
      const reason = err?.code === "ENOENT" ? "claude was not found on the PATH; install Claude Code at the version in compat.json" : String(err?.message ?? err).split(/\r?\n/)[0];
      stderr.write(`eval: could not run claude plugin eval: ${reason}\n`);
      return 2;
    }
    let rows;
    try {
      if (!existsSync(json)) throw new Error(`claude plugin eval exited ${code} and wrote no result`);
      rows = caseRows(JSON.parse(readFileSync(json, "utf8")));
    } catch (err) {
      stderr.write(`eval: no result to record: ${err.message}\n`);
      return 2;
    }
    if (rows.length === 0) {
      stderr.write(`eval: no result to record: no case ran (claude plugin eval exited ${code})\n`);
      return 2;
    }
    const date = now.toISOString().slice(0, 10);
    const commit = gitCommit();
    const version = pluginVersion ?? pluginVersionOf();
    if (!existsSync(attemptsFile)) appendFileSync(attemptsFile, `${ATTEMPTS_HEADER}\n`);
    appendFileSync(attemptsFile, rows.map((r) => [date, version, commit, r.skill, r.case, r.runs, r.score, r.passed, r.delta].map(csvField).join(",") + "\n").join(""));
    stdout.write(table(rows));
    return rows.every((r) => r.passed) ? 0 : 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const invokedDirectly = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exitCode = await main(process.argv.slice(2));
