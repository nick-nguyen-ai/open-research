#!/usr/bin/env node
// eval.mjs <skill> [case] [--runs <n>] [--ablation none|with-without]
//
// Runs a skill's evaluation cases with Claude Code's `claude plugin eval` (from the repository root:
// `npm run eval -- <skill> [case]`). Evaluations run locally in Linux, macOS or WSL with the sandbox backend,
// never in CI and never on native Windows (WINDOWS_MESSAGE). Steps: refuse on native Windows; check every
// setup.sh is fresh (build-scaffold.mjs --check); run claude plugin eval with an argument array (no shell); read its JSON result; append one row per case to
// evals/attempts.csv, failed attempts included (N48), and a failed row with no score for every requested case
// the result lacks; print the table. claude gets the operator's environment without any EVAL_* variable. Exit 0 when every case scored 1.0,
// 1 when any case scored less, 2 for usage errors, a refusal, a stale scaffold, a Tutorial fixture past check U9's six
// months (expiredTutorialFixtures) or a run that left no result.
//
// The result format is not documented by `claude plugin eval --help`; it is read as
// { cases: [{ name, aggregates: { score, delta? }, arms: { with: [run...] } }] }, the shape the installed
// version's report is built from (see evals/README.md).
import { spawn, execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import { ScaffoldError, checkScaffolds, findCases } from "./build-scaffold.mjs";

const EVALS_DIR = dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = resolve(EVALS_DIR, "..");
const REPO_ROOT = resolve(PLUGIN_DIR, "..", "..", "..");
export const PLUGIN_TARGET = "toolkit/plugins/a4e";
// Verified on 2026-12-03 with Claude Code 2.1.331: on native Windows every case that grants a shell tool is refused.
export const WINDOWS_MESSAGE = "claude plugin eval cannot run these cases on native Windows: Claude Code 2.1.331 refuses any case that grants a shell tool there, because the Windows sandbox is not active (\"Refusing to start without a working sandbox\"), and every skill case grants Bash(node:*); run this in Linux, macOS or WSL with the sandbox backend";
export const ALLOW_TOOLS = ["Read", "Write", "Edit", "Glob", "Grep", "Agent", "Bash(node:*)", "Bash(git:*)", "Bash(gh:*)", "Bash(mkdir:*)", "Bash(cp:*)"];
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

// `today` less six calendar months, the day of the month kept where the month has it (else its last day): the
// same window as check U9 (content/validator/src/rules/typechecks/tutorial.js), which refuses an older Tested on date.
function sixMonthsBefore(today) {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth() - 6;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(today.getUTCDate(), last)));
}

// The type a folder's frontmatter names, read from index.md (a contribution folder), or undefined.
function indexType(folder) {
  const index = join(folder, "index.md");
  if (!existsSync(index)) return undefined;
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(index, "utf8"));
  try {
    return front ? parseYaml(front[1])?.type : undefined;
  } catch {
    return undefined;
  }
}

// The clean runs of each case's Tutorial fixtures whose date, the UTC day of observed.started, is more than six
// months before `now`, or missing. A Tutorial fixture is a work folder under input/.a4e/work/ whose a4e.yaml names
// type: tutorial (a Write case: the draft takes the run's date for its Tested on record), or a contribution folder
// under input/contributions/ whose index.md names type: tutorial (a Review case: its own Tested on record carries the
// run's date); a clean run is a record with exit code 0 and environment_clean: true. Past six months check U9 refuses
// that date, so the case would fail for its fixture, not for the skill. Returns [{ caseDir, record, date, kind }],
// kind "work" or "contribution".
export function expiredTutorialFixtures(caseDirs, now) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const limit = sixMonthsBefore(today);
  const expired = [];
  const folders = (parent) => (existsSync(parent) ? readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(parent, e.name)) : []);
  for (const caseDir of caseDirs) {
    const tutorials = [
      ...folders(join(caseDir, "input", ".a4e", "work"))
        .filter((f) => existsSync(join(f, "a4e.yaml")) && parseYaml(readFileSync(join(f, "a4e.yaml"), "utf8"))?.type === "tutorial")
        .map((folder) => ({ folder, kind: "work" })),
      ...folders(join(caseDir, "input", "contributions")).filter((f) => indexType(f) === "tutorial").map((folder) => ({ folder, kind: "contribution" }))
    ];
    for (const { folder, kind } of tutorials) {
      const runs = join(folder, "evidence", "runs");
      if (!existsSync(runs)) continue;
      for (const file of readdirSync(runs).filter((f) => f.endsWith(".yaml")).sort()) {
        const record = parseYaml(readFileSync(join(runs, file), "utf8"));
        if (record?.observed?.exit_code !== 0 || record?.supplied?.environment_clean !== true) continue;
        const date = String(record.observed.started ?? "").slice(0, 10);
        const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
        if (day === null || Number.isNaN(day.getTime()) || day < limit) expired.push({ caseDir, record: join(runs, file), date, kind });
      }
    }
  }
  return expired;
}

export const csvField = (v) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replaceAll("\"", "\"\"")}"` : String(v));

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

// The name claude plugin eval reports for a case folder: case.yaml's name, else <skill>--<case>.
function requestedName(dir) {
  const doc = parseYaml(readFileSync(join(dir, "case.yaml"), "utf8"));
  return typeof doc?.name === "string" ? doc.name : `${basename(dirname(dir))}--${basename(dir)}`;
}

// A failed row for a requested case the result does not hold (skipped, refused, or cut off by a cost ceiling).
function missingRow(name) {
  const cut = name.indexOf("--");
  return { skill: cut > 0 ? name.slice(0, cut) : name, case: cut > 0 ? name.slice(cut + 2) : "", runs: "", score: "", passed: false, delta: "" };
}

// The environment claude gets: the operator's without any EVAL_* variable, because claude plugin eval passes
// those into every run, where they would override a case's own execution.env.
function runEnvironment(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !/^EVAL_/i.test(k)));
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
    stderr.write(`${WINDOWS_MESSAGE}\n`);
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
  let expected;
  try {
    expected = caseDirs.map(requestedName);
    stale = checkScaffolds(evalsDir);
  } catch (err) {
    if (!(err instanceof ScaffoldError) && err?.name !== "YAMLParseError") throw err;
    stderr.write(`eval: ${String(err.message).split("\n")[0]}\n`);
    return 2;
  }
  if (stale.length > 0) {
    for (const path of stale) stderr.write(`stale or missing: ${path}\n`);
    stderr.write("eval: run node toolkit/plugins/a4e/evals/build-scaffold.mjs and commit the result first\n");
    return 2;
  }
  const expired = expiredTutorialFixtures(caseDirs, now);
  if (expired.length > 0) {
    const today = now.toISOString().slice(0, 10);
    for (const { caseDir, record, date, kind } of expired) {
      const where = relative(evalsDir, caseDir).replaceAll("\\", "/");
      const why = kind === "contribution"
        ? "so check U9 refuses the fixture's own Tested on record and review prepare stops before any reviewer"
        : "so check U9 refuses the Tested on record of any correct draft";
      stderr.write(`expired: ${where}: the clean run ${relative(caseDir, record).replaceAll("\\", "/")} is dated ${date || "(no date)"}, more than 6 months before today (${today}), ${why}\n`);
    }
    stderr.write("eval: re-record the Tutorial fixtures with the run command and regenerate setup.sh before running these cases (evals/README.md, \"What the write cases assume\" and \"What the review cases assume\")\n");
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
      ({ code } = await exec("claude", args, { cwd: repoRoot, env: runEnvironment() }));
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
    const reported = new Set(rows.map((r) => `${r.skill}--${r.case}`));
    for (const name of expected.filter((n) => !reported.has(n))) {
      stderr.write(`eval: ${name} is missing from the result (claude plugin eval exited ${code}); recorded as failed\n`);
      rows.push(missingRow(name));
    }
    const date = now.toISOString().slice(0, 10);
    const commit = gitCommit();
    const version = pluginVersion ?? pluginVersionOf();
    if (!existsSync(attemptsFile) || statSync(attemptsFile).size === 0) appendFileSync(attemptsFile, `${ATTEMPTS_HEADER}\n`);
    appendFileSync(attemptsFile, rows.map((r) => [date, version, commit, r.skill, r.case, r.runs, r.score, r.passed, r.delta].map(csvField).join(",") + "\n").join(""));
    stdout.write(table(rows));
    return rows.every((r) => r.passed) ? 0 : 1;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const invokedDirectly = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exitCode = await main(process.argv.slice(2));
