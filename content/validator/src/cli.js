import { existsSync, readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { runValidation } from "./runner.js";
import { affectedIds } from "./scope.js";

const DEFAULT_ROOT = fileURLToPath(new URL("../..", import.meta.url)); // content/

const OPTIONS = {
  root: { type: "string" },
  contribution: { type: "string" },
  "changed-files": { type: "string" },
  "base-root": { type: "string" },
  standard: { type: "string" },
  today: { type: "string" },
  json: { type: "boolean" }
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
    if (values.standard !== undefined) opts.standardDir = existingDir("--standard", values.standard);
    if (values["base-root"] !== undefined) opts.baseRoot = existingDir("--base-root", values["base-root"]);
    if (values["changed-files"] !== undefined) {
      opts.changedPaths = readPathList(values["changed-files"]);
      opts.scope = affectedIds(opts.changedPaths);
    }

    const findings = runValidation(root, opts);
    if (values.json) {
      stdout.write(`${JSON.stringify({ findings, notices: opts.notices }, null, 2)}\n`);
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
    if (err instanceof UsageError || err?.code?.startsWith?.("ERR_PARSE_ARGS")) {
      stderr.write(`validate: ${err.message}\n`);
      return 2;
    }
    throw err;
  }
}
