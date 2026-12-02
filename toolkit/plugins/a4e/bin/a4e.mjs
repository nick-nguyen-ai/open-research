#!/usr/bin/env node
// The a4e command: check, fingerprint, scan and safely show files, using only what ships in the plugin.
// Exit codes: 0 clean, 1 findings or hits, 2 usage or configuration error (as the validator).
import { readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ConfigError, checkPlatform, defaultExec, defaultHome, loadChecks, readConfig, writeConfig
} from "../lib/config.mjs";

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const HELP = `a4e - check, fingerprint, scan and safely show files (no network needed)

usage:
  a4e check <dir> [--json]        run the plugin's checks on one contribution folder
  a4e show <file>                 print a file after the safety scan; refuses a file the scan flags
  a4e fingerprint <dir>           print the content fingerprint of a contribution folder
  a4e scan <path...>              run the safety scan on files or folders; prints kind and line only
  a4e config set platform <path>  remember where the platform repository is cloned
  a4e config get                  print the stored configuration
  a4e --help                      print this help

exit codes: 0 clean, 1 findings or hits, 2 usage or configuration error
`;

class UsageError extends Error {}

const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };
const extensionOf = (path) => (/\.[^./\\]+$/.exec(path)?.[0] ?? "").toLowerCase();

function stat(path) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}

function folderArg(command, args) {
  const given = args.filter((a) => !a.startsWith("--"));
  if (given.length !== 1) throw new UsageError(`a4e ${command} takes one folder: a4e ${command} <dir>`);
  const path = resolve(given[0]);
  if (!stat(path)?.isDirectory()) throw new UsageError(`${given[0]}: ${path} is not a folder`);
  return path;
}

async function check(args, { stdout, stderr }, checks) {
  const json = args.includes("--json");
  const unknown = args.filter((a) => a.startsWith("--") && a !== "--json");
  if (unknown.length) throw new UsageError(`unknown option ${unknown[0]}`);
  const dir = folderArg("check", args);
  const standardDir = join(PLUGIN_DIR, "standard");
  const standard = checks.loadStandard(standardDir);

  // A type the standard does not have is named once, not buried among the other findings.
  const type = checks.loadContribution(dir).contributions[0]?.frontmatter?.type;
  if (typeof type === "string" && !standard.types[type]) {
    const message = checks.unavailableTypeMessage(standard, type);
    const fix = "write this as one of the available types, or wait for a release that has this type";
    if (json) stdout.write(`${JSON.stringify({ findings: [{ file: join(dir, "index.md"), rule: "type", message, fix }], notices: [] }, null, 2)}\n`);
    else stderr.write(`${message}\n    fix: ${fix}\n`);
    return 1;
  }
  const argv = ["--contribution", dir, "--standard", standardDir, ...(json ? ["--json"] : [])];
  return checks.main(argv, { stdout, stderr });
}

async function show(args, { stdout, stderr }, checks) {
  if (args.length !== 1) throw new UsageError("a4e show takes one file: a4e show <file>");
  const file = resolve(args[0]);
  const info = stat(file);
  if (!info?.isFile()) throw new UsageError(`${args[0]}: ${file} is not a file`);
  let results;
  try {
    results = checks.scanFiles(dirname(file), [basename(file)]);
  } catch (err) {
    throw new UsageError(err.message);
  }
  // Only the kind and the line of a hit are ever printed, never a part of what matched.
  const hits = results.filter((r) => r.kind !== "unscanned-binary");
  if (hits.length) {
    for (const h of hits) stderr.write(`${args[0]}: not shown, safety scan found ${h.kind} on line ${h.line}\n`);
    return 1;
  }
  if (results.some((r) => r.kind === "unscanned-binary")) {
    const type = IMAGE_TYPES[extensionOf(file)] ?? "binary";
    stdout.write(`${args[0]}: ${type}, ${info.size} bytes, content not shown\n`);
    return 0;
  }
  if (!checks.isText(file)) {
    stderr.write(`${args[0]}: not shown, ${extensionOf(file) || "this"} files are not shown as text\n`);
    return 1;
  }
  stdout.write(readFileSync(file, "utf8"));
  return 0;
}

async function fingerprint(args, { stdout, stderr }, checks) {
  const dir = folderArg("fingerprint", args);
  try {
    stdout.write(`${checks.fingerprint(dir)}\n`);
  } catch (err) {
    if (!(err instanceof checks.FingerprintError)) throw err;
    stderr.write(`${err.message}\n`);
    return 1;
  }
  return 0;
}

async function scan(args, { stdout }, checks) {
  if (args.length === 0) throw new UsageError("a4e scan takes at least one path: a4e scan <path...>");
  let hits = 0;
  for (const arg of args) {
    const path = resolve(arg);
    const info = stat(path);
    if (!info) throw new UsageError(`${arg}: ${path} does not exist`);
    const base = info.isDirectory() ? path : dirname(path);
    const names = info.isDirectory() ? checks.listFiles(path).map((f) => f.path ?? f) : [basename(path)];
    let results;
    try {
      results = checks.scanFiles(base, names);
    } catch (err) {
      throw new UsageError(err.message);
    }
    for (const r of results) {
      if (r.kind === "unscanned-binary") continue;
      hits += 1;
      stdout.write(`${info.isDirectory() ? join(arg, r.path) : arg}: ${r.kind} on line ${r.line}\n`);
    }
  }
  return hits === 0 ? 0 : 1;
}

async function config(args, { stdout }, { home, exec }) {
  const [verb, key, value, ...rest] = args;
  if (verb === "get" && args.length === 1) {
    const stored = await readConfig({ home });
    stdout.write(`platform: ${stored.platform ?? "(not set)"}\n`);
    return 0;
  }
  if (verb === "set" && key === "platform" && value !== undefined && rest.length === 0) {
    const path = resolve(value);
    await checkPlatform(path, exec);
    await writeConfig({ home }, { platform: path });
    stdout.write(`platform: ${path}\n`);
    return 0;
  }
  throw new UsageError("usage: a4e config set platform <path> | a4e config get");
}

// Returns the exit code. `home` and `exec` are injected by tests.
export async function run(argv, { stdout = process.stdout, stderr = process.stderr, home = defaultHome(), exec = defaultExec } = {}) {
  const io = { stdout, stderr };
  try {
    const [command, ...args] = argv;
    if (command === undefined) {
      stderr.write(HELP);
      return 2;
    }
    if (command === "--help" || command === "-h" || command === "help") {
      stdout.write(HELP);
      return 0;
    }
    if (command === "config") return await config(args, io, { home, exec });
    const handlers = { check, show, fingerprint, scan };
    if (!handlers[command]) throw new UsageError(`unknown command "${command}"; run a4e --help`);
    return await handlers[command](args, io, await loadChecks(PLUGIN_DIR));
  } catch (err) {
    if (err instanceof UsageError || err instanceof ConfigError || err?.code?.startsWith?.("ERR_PARSE_ARGS")) {
      stderr.write(`a4e: ${err.message}\n`);
      return 2;
    }
    if (err?.name === "ConfigError") {
      stderr.write(`a4e: ${err.message}\n`);
      return 2;
    }
    throw err;
  }
}

const invokedDirectly = (() => {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (invokedDirectly) process.exitCode = await run(process.argv.slice(2));
