import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { runValidation } from "./runner.js";
import { ConfigError, loadStandard } from "./standard.js";
import { affectedIds } from "./scope.js";
import { autoMerge, renderReport } from "./report.js";

const DEFAULT_ROOT = fileURLToPath(new URL("../..", import.meta.url)); // content/

const OPTIONS = {
  root: { type: "string" },
  contribution: { type: "string" },
  "changed-files": { type: "string" },
  "base-root": { type: "string" },
  governance: { type: "string" },
  standard: { type: "string" },
  today: { type: "string" },
  json: { type: "boolean" },
  report: { type: "string" },
  "auto-merge-paths": { type: "string" }
};

class UsageError extends Error {}

function existingDir(flag, value) {
  const path = resolve(value);
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new UsageError(`${flag} ${value}: ${path} is not a folder`);
  }
  return path;
}

function readPathList(value) {
  const path = resolve(value);
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new UsageError(`--changed-files ${value}: ${path} is not a file`);
  }
  return readFileSync(path, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

// The automatic-merge path rule: { allow, deny, also_allow }, each a list of globs.
function readMergeRule(value) {
  const path = resolve(value);
  let rule;
  try {
    rule = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new UsageError(`--auto-merge-paths ${value}: cannot read ${path} as JSON (${err.message})`);
  }
  const lists = ["allow", "deny", "also_allow"];
  const valid = rule && typeof rule === "object" &&
    lists.every((k) => Array.isArray(rule[k]) && rule[k].every((g) => typeof g === "string"));
  if (!valid) throw new UsageError(`--auto-merge-paths ${value}: ${path} must hold ${lists.join(", ")} as lists of globs`);
  return rule;
}

function today(value) {
  if (value === undefined) return new Date().toISOString().slice(0, 10);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
  if (!valid) throw new UsageError(`--today ${value}: expected a date written YYYY-MM-DD`);
  return value;
}

// Returns the process exit code: 0 clean, 1 findings, 2 usage or configuration error.
export async function main(argv, { stdout, stderr }) {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
    if (positionals.length > 1) throw new UsageError(`expected at most one content root, got ${positionals.length}`);
    if (positionals.length === 1 && values.root !== undefined) {
      throw new UsageError("give the content root either as an argument or with --root, not both");
    }

    const opts = { today: today(values.today), notices: [] };
    let root = null;
    if (values.contribution !== undefined) {
      opts.contributionDir = existingDir("--contribution", values.contribution);
    } else {
      root = existingDir("--root", values.root ?? positionals[0] ?? DEFAULT_ROOT);
    }
    // The standard is required. Whether the folder holds one is for loadStandard to say (exit 2).
    if (values.standard === undefined) {
      throw new UsageError("no A4E standard given: pass --standard <folder>, the plugin's standard/ folder");
    }
    opts.standardDir = resolve(values.standard);
    if (values["base-root"] !== undefined) opts.baseRoot = existingDir("--base-root", values["base-root"]);
    // The editors the checks trust. Without the flag: <base-root>/governance when a base is given (CI,
    // main's content), else <root>/governance; runValidation applies that default.
    if (values.governance !== undefined) opts.governanceDir = existingDir("--governance", values.governance);
    if (values["changed-files"] !== undefined) {
      if (values["base-root"] === undefined) {
        throw new UsageError("--changed-files needs --base-root: without main's content a scorecard edited in the pull request cannot be detected");
      }
      opts.changedPaths = readPathList(values["changed-files"]);
      opts.scope = affectedIds(opts.changedPaths);
    }

    const mergeRule = values["auto-merge-paths"] === undefined ? null : readMergeRule(values["auto-merge-paths"]);

    const findings = runValidation(root, opts);
    const output = { findings, notices: opts.notices };
    if (values.report !== undefined) {
      // Paths in the comment are relative to the repository the checked content sits in.
      const repoRoot = dirname(root ?? opts.contributionDir);
      const standard = loadStandard(opts.standardDir);
      writeFileSync(resolve(values.report), renderReport({ findings, jobs: [] }, standard, { root: repoRoot }) ?? "");
      Object.assign(output, autoMerge(opts.changedPaths ?? [], mergeRule));
    }
    if (values.json) {
      stdout.write(`${JSON.stringify(output, null, 2)}\n`);
      return findings.length === 0 ? 0 : 1;
    }

    if (findings.length === 0) {
      stdout.write(`content validation passed (${opts.contributionDir ?? root})\n`);
    } else {
      for (const f of findings) {
        stderr.write(`${relative(process.cwd(), f.file)}  [${f.check ?? f.rule}]  ${f.message}\n`);
        if (f.fix) stderr.write(`    fix: ${f.fix}\n`);
      }
      stderr.write(`\n${findings.length} problem(s) found\n`);
    }
    for (const n of opts.notices) stdout.write(`notice: ${n}\n`);
    return findings.length === 0 ? 0 : 1;
  } catch (err) {
    if (err instanceof UsageError || err instanceof ConfigError || err?.code?.startsWith?.("ERR_PARSE_ARGS")) {
      stderr.write(`validate: ${err.message}\n`);
      return 2;
    }
    throw err;
  }
}
