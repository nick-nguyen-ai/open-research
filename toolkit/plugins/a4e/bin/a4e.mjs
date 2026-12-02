#!/usr/bin/env node
// The a4e command: check, fingerprint, scan and safely show files, and prepare and finish reviews, using only what ships in the plugin.
// Exit codes: 0 clean, 1 findings or hits, 2 usage or configuration error (as the validator).
import { closeSync, openSync, readFileSync, readSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ConfigError, HandleError, checkPlatform, defaultExec, loadChecks, readConfig, resolveHandle, writeConfig
} from "../lib/config.mjs";
import { MAX_OUTPUT_BYTES, SessionError, cleanSessions, finish, prepare } from "../lib/session.mjs";

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const HELP = `a4e - check, fingerprint, scan and safely show files, prepare and finish reviews (no network needed)

usage:
  a4e check <dir> [--json]        run the plugin's checks on one contribution folder
  a4e show <file>                 print a file after the safety scan; refuses a file the scan flags
  a4e fingerprint <dir>           print the content fingerprint of a contribution folder
  a4e scan <path...>              run the safety scan on files or folders; prints kind and line only
  a4e config set platform <path>  remember where the platform repository is cloned
  a4e config get                  print the stored configuration
  a4e review prepare <dir> [--handle <login>]
                                  freeze a review: session file and sandbox, or the cached round;
                                  prints one JSON object (status ready, cached, script-findings
                                  or unavailable-type)
  a4e evaluate prepare <dir> [--handle <login>]
                                  the same for the Write skill's Evaluator (no round, no cache)
  a4e review finish --session <id> --output <file> [--output <file>...]
                                  check the reviewers' outputs (one --output file per reviewer,
                                  in reviewer order) and write reviews/round-NN.json; prints one
                                  JSON object { mode, scorecard, file }
  a4e evaluate finish --session <id> --output <file>
                                  the same for the Evaluator: prints { mode, findings } with
                                  findings.ready; writes nothing in the contribution
  a4e review sessions --clean     remove sessions older than 24 hours with their sandboxes;
                                  prints how many were removed
  a4e --help                      print this help

--handle defaults to git config a4e.handle, then the signed-in gh user.
exit codes: 0 clean (prepare: ready or cached; finish: decision pass, or ready), 1 findings or hits
(prepare: script-findings or unavailable-type; finish: decision fail, or not ready), 2 usage,
configuration, session or reviewer output error; a rejected reviewer output's line starts
"a4e: reviewer output rejected (session kept):" and the session can be finished again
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

// Splits arguments into positionals, the allowed flags and the allowed options that take a value
// (`--name value` or `--name=value`); "--" ends the options, so a path may start with "-". An option in
// `repeated` may be given more than once and its value is the list of values in order; any other valued
// option given twice is a usage error.
function parseArgs(args, allowed = [], valued = [], repeated = []) {
  const positionals = [];
  const flags = new Set();
  const values = {};
  let options = true;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const [name, inline] = arg.startsWith("--") && arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, undefined];
    if (!options || arg === "-" || !arg.startsWith("-")) positionals.push(arg);
    else if (arg === "--") options = false;
    else if (valued.includes(name) || repeated.includes(name)) {
      const value = inline ?? args[++i];
      if (value === undefined || value === "") throw new UsageError(`${name} needs a value`);
      if (repeated.includes(name)) values[name] = [...(values[name] ?? []), value];
      else if (Object.hasOwn(values, name)) throw new UsageError(`${name} is given more than once`);
      else values[name] = value;
    } else if (inline === undefined && allowed.includes(arg)) flags.add(arg);
    else throw new UsageError(`unknown option ${arg}`);
  }
  return { positionals, flags, values };
}

function folderArg(command, positionals) {
  if (positionals.length !== 1) throw new UsageError(`a4e ${command} takes one folder: a4e ${command} <dir>`);
  const path = resolve(positionals[0]);
  if (!stat(path)?.isDirectory()) throw new UsageError(`${positionals[0]}: ${path} is not a folder`);
  return path;
}

// The plugin's own standard decides everything, including a type it does not have: the bundle's schema rule
// reports that exactly as CI does.
async function check(args, { stdout, stderr }, checks) {
  const { positionals, flags } = parseArgs(args, ["--json"]);
  const dir = folderArg("check", positionals);
  const argv = ["--contribution", dir, "--standard", join(PLUGIN_DIR, "standard"), ...(flags.has("--json") ? ["--json"] : [])];
  return checks.main(argv, { stdout, stderr });
}

// Valid UTF-8 with no NUL byte: what this command calls text, whatever the file is named.
function isTextContent(bytes) {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

async function show(args, { stdout, stderr }, checks) {
  const { positionals } = parseArgs(args);
  if (positionals.length !== 1) throw new UsageError("a4e show takes one file: a4e show <file>");
  const name = positionals[0];
  const file = resolve(name);
  const info = stat(file);
  if (!info?.isFile()) throw new UsageError(`${name}: ${file} is not a file`);
  let results;
  try {
    results = checks.scanFiles(dirname(file), [basename(file)]);
  } catch (err) {
    throw new UsageError(err.message);
  }
  // Only the kind and the line of a hit are ever printed, never a part of what matched.
  const hits = results.filter((r) => r.kind !== "unscanned-binary");
  if (hits.length) {
    for (const h of hits) stderr.write(`${name}: not shown, safety scan found ${h.kind} on line ${h.line}\n`);
    return 1;
  }
  const bytes = readFileSync(file);
  const image = results.some((r) => r.kind === "unscanned-binary");
  if (image || !isTextContent(bytes)) {
    stdout.write(`${name}: ${image ? (IMAGE_TYPES[extensionOf(file)] ?? "image") : "binary data"}, ${info.size} bytes, content not shown\n`);
    return 0;
  }
  stdout.write(bytes.toString("utf8"));
  return 0;
}

async function fingerprint(args, { stdout, stderr }, checks) {
  const dir = folderArg("fingerprint", parseArgs(args).positionals);
  try {
    stdout.write(`${checks.fingerprint(dir)}\n`);
  } catch (err) {
    if (!(err instanceof checks.FingerprintError)) throw err;
    stderr.write(`${err.message}\n`);
    return 1;
  }
  return 0;
}

const SKIPPED_FOLDERS = new Set([".git", "node_modules"]);

async function scan(args, { stdout }, checks) {
  const { positionals } = parseArgs(args);
  if (positionals.length === 0) throw new UsageError("a4e scan takes at least one path: a4e scan <path...>");
  let hits = 0;
  for (const arg of positionals) {
    const path = resolve(arg);
    const info = stat(path);
    if (!info) throw new UsageError(`${arg}: ${path} does not exist`);
    const base = info.isDirectory() ? path : dirname(path);
    const names = info.isDirectory()
      ? checks.listFiles(path, { exclude: [...SKIPPED_FOLDERS] }).map((f) => f.path).filter((p) => !p.split("/").some((s) => SKIPPED_FOLDERS.has(s)))
      : [basename(path)];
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
  const [verb, key, value, ...rest] = parseArgs(args).positionals;
  if (verb === "get" && key === undefined) {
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

// The first `bytes` bytes of a file as text. An output over the limit is read only this far: the text is still
// over the limit (an incomplete UTF-8 sequence decodes to a longer replacement character), so finish rejects it,
// but only after it has looked up and verified the session.
function readHead(file, bytes) {
  const buffer = Buffer.alloc(bytes);
  const fd = openSync(file, "r");
  try {
    return buffer.subarray(0, readSync(fd, buffer, 0, bytes, 0)).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

// review finish | evaluate finish: one reviewer output file per --output, in reviewer order.
async function finishSession(command, args, { stdout }, { home, exec }) {
  const usage = `usage: a4e ${command} finish --session <id> --output <file>${command === "review" ? " [--output <file>...]" : ""}`;
  const { positionals, values } = parseArgs(args, [], ["--session"], ["--output"]);
  if (positionals.length || !values["--session"] || !values["--output"]) throw new UsageError(usage);
  const outputs = values["--output"].map((name) => {
    const file = resolve(name);
    const info = stat(file);
    if (!info?.isFile()) throw new UsageError(`${name}: ${file} is not a file`);
    return info.size > MAX_OUTPUT_BYTES ? readHead(file, MAX_OUTPUT_BYTES + 1) : readFileSync(file, "utf8");
  });
  const mode = command === "review" ? "review" : "evaluator";
  const result = await finish({ sessionId: values["--session"], outputs, mode, home, exec, pluginDir: PLUGIN_DIR });
  stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (result.mode === "review") return result.scorecard.decision === "pass" ? 0 : 1;
  return result.findings.ready ? 0 : 1;
}

// review prepare | evaluate prepare | review sessions --clean. Prints the status object as JSON.
async function session(command, args, { stdout }, { home, exec }) {
  const [verb, ...rest] = args;
  if (command === "review" && verb === "sessions") {
    const { positionals, flags } = parseArgs(rest, ["--clean"]);
    if (!flags.has("--clean") || positionals.length) throw new UsageError("usage: a4e review sessions --clean");
    stdout.write(`${cleanSessions({ home })}\n`);
    return 0;
  }
  if (verb === "finish") return finishSession(command, rest, { stdout }, { home, exec });
  if (verb !== "prepare") throw new UsageError(`usage: a4e ${command} prepare <dir> [--handle <login>] | a4e ${command} finish --session <id> --output <file>${command === "review" ? " | a4e review sessions --clean" : ""}`);
  const { positionals, values } = parseArgs(rest, [], ["--handle"]);
  const dir = folderArg(`${command} prepare`, positionals);
  const handle = await resolveHandle({ flag: values["--handle"], exec });
  const result = await prepare({ dir, mode: command === "review" ? "review" : "evaluator", handle, home, pluginDir: PLUGIN_DIR });
  stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  return result.status === "ready" || result.status === "cached" ? 0 : 1;
}

// The start of the stderr line (after "a4e: ") for every ReviewOutputError: the session is kept and a fresh
// reviewer may be run against it.
export const REJECTED_PREFIX = "reviewer output rejected (session kept):";

// Errors that are the person's input or setup, not a bug: exit 2 with the message. The bundle's own
// ConfigError, FingerprintError and ReviewOutputError are other classes than the ones in lib/, so they are
// checked as well.
async function isUserError(err) {
  if (err instanceof UsageError || err instanceof ConfigError || err instanceof HandleError || err instanceof SessionError) return true;
  const checks = await loadChecks(PLUGIN_DIR);
  return err instanceof checks.ConfigError || err instanceof checks.FingerprintError || err instanceof checks.ReviewOutputError;
}

// Returns the exit code. `home` and `exec` are injected by tests; without `home` the A4E home comes from
// the environment (a4eHome in lib/config.mjs).
export async function run(argv, { stdout = process.stdout, stderr = process.stderr, home, exec = defaultExec } = {}) {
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
    if (command === "review" || command === "evaluate") {
      try {
        return await session(command, args, io, { home, exec });
      } catch (err) {
        if (await isUserError(err)) throw err;
        // A caller reads stdout as JSON and exit 1 as findings, so an unexpected failure prints nothing on
        // stdout and one line on stderr, and exits 2.
        stderr.write(`a4e: ${command} failed unexpectedly: ${String(err?.message ?? err).split(/\r?\n/)[0]}\n`);
        return 2;
      }
    }
    const handlers = { check, show, fingerprint, scan };
    if (!Object.hasOwn(handlers, command)) throw new UsageError(`unknown command "${command}"; run a4e --help`);
    return await handlers[command](args, io, await loadChecks(PLUGIN_DIR));
  } catch (err) {
    if (await isUserError(err)) {
      // A rejected reviewer output leaves the session open for a retry; the fixed prefix lets the Review skill
      // tell it from every other exit 2 without matching message wording.
      const rejected = err instanceof (await loadChecks(PLUGIN_DIR)).ReviewOutputError;
      stderr.write(`a4e: ${rejected ? `${REJECTED_PREFIX} ` : ""}${err.message}\n`);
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
