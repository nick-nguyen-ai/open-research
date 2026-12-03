// The a4e command's configuration and helpers. Everything that touches the machine takes it as a
// parameter: `home` (a folder whose .a4e is the A4E home; default: see a4eHome) and `exec` (default:
// node's execFile). Tests inject a temp folder and a fake, so nothing here needs the real gh, git or claude.
//
// Evaluation-only variables (set by the evaluation cases under evals/, never by a user; relative paths
// resolve against the current folder on every call). The other three are honoured only when EVAL_A4E_HOME
// is set too, so a stray variable outside an evaluation changes nothing:
//   EVAL_A4E_HOME     the A4E home itself (config.json, sessions/, rounds/, reruns/), in place of ~/.a4e
//   EVAL_A4E_HANDLE   the handle, in place of the git config and gh lookup (--handle still wins)
//   EVAL_A4E_GH       the gh to run, in place of the gh on the PATH
//   EVAL_A4E_GIT_LOG  a file to which every git command a4e runs is appended, one line each
import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync, realpathSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { guardedGit } from "./git.mjs";

const execFileAsync = promisify(execFile);

export class ConfigError extends Error {}
export class HandleError extends Error {}

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// True inside an evaluation run: only then are EVAL_A4E_HANDLE, EVAL_A4E_GH and EVAL_A4E_GIT_LOG honoured.
const evaluating = (env) => Boolean(env.EVAL_A4E_HOME);

// Runs a command and resolves { stdout }; rejects when it cannot start or exits non-zero. `options.input`, when
// given, is written to the command's standard input. With EVAL_A4E_GIT_LOG set (in `options.env`, else the
// process environment), a git command is logged first.
export const defaultExec = (cmd, args = [], { input, ...options } = {}) => {
  const env = options.env ?? process.env;
  const log = evaluating(env) ? env.EVAL_A4E_GIT_LOG : undefined;
  if (cmd === "git" && log) {
    const file = resolve(log);
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${[cmd, ...args].join(" ")}\n`);
  }
  const running = execFileAsync(cmd, args, { encoding: "utf8", windowsHide: true, ...options });
  if (input !== undefined) {
    // A command that exits before reading all of it closes the pipe; its exit status reports the failure.
    running.child.stdin.on("error", () => {});
    running.child.stdin.end(input);
  }
  return running;
};

// The A4E home folder (config.json, sessions/, rounds/, reruns/). An injected `home` (tests) gives
// <home>/.a4e; otherwise EVAL_A4E_HOME names the folder itself, then <A4E_HOME>/.a4e, then ~/.a4e.
export function a4eHome({ home, env = process.env } = {}) {
  if (home !== undefined) return join(home, ".a4e");
  if (env.EVAL_A4E_HOME) return resolve(env.EVAL_A4E_HOME);
  return join(env.A4E_HOME || homedir(), ".a4e");
}

// The gh to run: EVAL_A4E_GH inside an evaluation (its stub), else the gh on the PATH.
export function ghCommand(env = process.env) {
  return evaluating(env) && env.EVAL_A4E_GH ? resolve(env.EVAL_A4E_GH) : "gh";
}

const configFile = (home) => join(a4eHome({ home }), "config.json");

// Imports the plugin's own bundle by file URL: nothing is fetched or cloned to check a contribution.
export function loadChecks(pluginDir = PLUGIN_DIR) {
  return import(pathToFileURL(join(pluginDir, "checks", "a4e-checks.mjs")).href);
}

export async function loadPluginStandard(pluginDir = PLUGIN_DIR) {
  const checks = await loadChecks(pluginDir);
  return checks.loadStandard(join(pluginDir, "standard"));
}

// ~/.a4e/config.json: { platform?: string }. An absent file is an empty configuration.
export async function readConfig({ home } = {}) {
  const file = configFile(home);
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
  let config;
  try {
    config = JSON.parse(text);
  } catch (err) {
    throw new ConfigError(`${file} is not valid JSON (${err.message}); fix or delete the file`);
  }
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    throw new ConfigError(`${file} must hold a JSON object; fix or delete the file`);
  }
  return config;
}

export async function writeConfig({ home } = {}, patch) {
  const next = { ...(await readConfig({ home })), ...patch };
  const file = configFile(home);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

// Refuses a path that is not a git repository with an origin remote, naming the path.
// Both paths are compared as real, slash-separated, and case-folded where the file system is.
function samePath(a, b) {
  const norm = (p) => {
    let real = resolve(p);
    try {
      real = realpathSync.native(real);
    } catch {
      // a path that does not exist is compared as written
    }
    real = real.replaceAll("\\", "/").replace(/\/+$/, "");
    return process.platform === "win32" || process.platform === "darwin" ? real.toLowerCase() : real;
  };
  return norm(a) === norm(b);
}

export async function checkPlatform(path, exec = defaultExec) {
  const refusal = `${path} is not a git repository with an origin remote; give the folder where you cloned the platform repository`;
  let top;
  try {
    top = (await guardedGit(exec, path)(["rev-parse", "--show-toplevel"])).trim();
  } catch (err) {
    if (err?.code === "ENOENT") throw new ConfigError("git was not found on this machine; install git, then try again");
    throw new ConfigError(refusal);
  }
  if (top === "") throw new ConfigError(refusal);
  if (!samePath(top, path)) {
    throw new ConfigError(`${path} is inside the repository ${top}, not at its top level; give the top level folder ${top}`);
  }
  let origin = "";
  try {
    origin = (await guardedGit(exec, path)(["remote", "get-url", "origin"])).trim();
  } catch {
    // reported below
  }
  if (origin === "") throw new ConfigError(`${path} is a git repository with no origin remote; clone the platform repository from its address, or add the origin`);
}

// The platform repository folder: the configured path, or ask once through `ask` and store the answer.
export async function platformDir({ home, ask, exec = defaultExec } = {}) {
  const stored = (await readConfig({ home })).platform;
  if (typeof stored === "string" && stored !== "") {
    await checkPlatform(stored, exec);
    return stored;
  }
  const answer = String((await ask?.()) ?? "").trim();
  if (answer === "") throw new ConfigError("no platform repository folder given; run a4e config set platform <path>");
  const path = resolve(answer);
  await checkPlatform(path, exec);
  await writeConfig({ home }, { platform: path });
  return path;
}

// --handle, else EVAL_A4E_HANDLE (evaluations only), else git config a4e.handle (run guarded, lib/git.mjs), else
// the signed-in gh user; nothing else is guessed. With `network: false` the gh user is not asked (it is a call to
// GitHub) and null is returned when no other source has a handle.
export async function resolveHandle({ flag, exec = defaultExec, env = process.env, network = true } = {}) {
  if (typeof flag === "string" && flag.trim() !== "") return flag.trim();
  if (evaluating(env) && typeof env.EVAL_A4E_HANDLE === "string" && env.EVAL_A4E_HANDLE.trim() !== "") return env.EVAL_A4E_HANDLE.trim();
  const sources = [() => guardedGit(exec, null)(["config", "--get", "a4e.handle"])];
  if (network) sources.push(async () => String((await exec(ghCommand(env), ["api", "user", "--jq", ".login"])).stdout));
  for (const source of sources) {
    try {
      const found = String(await source()).trim();
      if (found !== "") return found;
    } catch {
      // not set, or the tool is not installed or not signed in: try the next source
    }
  }
  if (!network) return null;
  throw new HandleError("set your handle with --handle or git config a4e.handle");
}

// The Claude Code the user runs, against the one the plugin was tested with (compat.json).
export async function claudeCodeVersion({ exec = defaultExec, pluginDir = PLUGIN_DIR } = {}) {
  const supported = JSON.parse(await readFile(join(pluginDir, "compat.json"), "utf8")).claude_code;
  let running = "unknown";
  try {
    const { stdout } = await exec("claude", ["--version"]);
    running = String(stdout).match(/\d+\.\d+\.\d+/)?.[0] ?? "unknown";
  } catch {
    // claude is not on the PATH
  }
  return { running, supported, matches: running === supported };
}
