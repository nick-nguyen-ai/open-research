// The a4e command's configuration and helpers. Everything that touches the machine takes it as a
// parameter: `home` (a folder whose .a4e is the A4E home; default: see a4eHome) and `exec` (default:
// node's execFile). Tests inject a temp folder and a fake, so nothing here needs the real gh, git or claude.
//
// Evaluation-only variables (set by the evaluation cases under evals/, never by a user; relative paths
// resolve against the current folder on every call). The other five are honoured only when EVAL_A4E_HOME
// is set too, so a stray variable outside an evaluation changes nothing:
//   EVAL_A4E_HOME     the A4E home itself (config.json, sessions/, rounds/, reruns/), in place of ~/.a4e
//   EVAL_A4E_HANDLE   the handle, in place of the git config and gh lookup (--handle still wins)
//   EVAL_A4E_GH       the gh to run, in place of the gh on the PATH
//   EVAL_A4E_GIT_LOG  a file to which every git command a4e runs is appended, one line each
//   EVAL_A4E_DEPLOYMENT  a deployment file read in place of the plugin's deployment.json (loadDeployment)
//   EVAL_A4E_FETCH    a JSON file that `a4e fetch` asks in place of the network (evalFetch): it maps each address to
//                     a file of the case ({ "file": <path from the JSON file's folder>, "type": <content type> }) or a
//                     status ({ "status": 403 }, or a redirect { "status": 302, "location": ... }); an address it
//                     does not list fails as an unreachable host, so a case never reaches the network. The file
//                     is read and checked once, before any request: one that cannot be read, or an entry that is
//                     not one of those two forms or names a file that is not there, stops `a4e fetch` with its own
//                     message (exit 2), never with a network failure
import { execFile } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { guardedGit } from "./git.mjs";
import { RefsError, checkReferenceHosts, isHostName } from "./refs.mjs";

const execFileAsync = promisify(execFile);

export class ConfigError extends Error {}
export class HandleError extends Error {}

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// True inside an evaluation run: only then are EVAL_A4E_HANDLE, EVAL_A4E_GH, EVAL_A4E_GIT_LOG, EVAL_A4E_DEPLOYMENT and
// EVAL_A4E_FETCH honoured.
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

// The fetch `a4e fetch` uses inside an evaluation: a stub that answers from the file EVAL_A4E_FETCH names (see the top
// of this file), or null outside an evaluation or when the variable is not set, so the caller uses the real fetch.
// The file is read and checked here, before any request, so a broken stub is a ConfigError (exit 2) with its own
// message and never looks like a network failure. A request the stub does not list rejects as a network failure would.
export function evalFetch(env = process.env) {
  if (!evaluating(env) || typeof env.EVAL_A4E_FETCH !== "string" || env.EVAL_A4E_FETCH === "") return null;
  const file = resolve(env.EVAL_A4E_FETCH);
  const name = `the fetch stub EVAL_A4E_FETCH names (${env.EVAL_A4E_FETCH})`;
  let map;
  try {
    map = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new ConfigError(`${name} cannot be read as JSON`);
  }
  if (map === null || typeof map !== "object" || Array.isArray(map)) throw new ConfigError(`${name} must map each address to an entry`);
  const answers = new Map();
  for (const [address, entry] of Object.entries(map)) {
    const bad = (why) => new ConfigError(`${name}: the entry for ${address} ${why}`);
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) throw bad("is not { file, type } or { status, location }");
    const keys = Object.keys(entry);
    if (typeof entry.file === "string") {
      if (keys.some((k) => k !== "file" && k !== "type") || (entry.type !== undefined && typeof entry.type !== "string")) throw bad("may hold only file and type (text)");
      const path = resolve(dirname(file), entry.file);
      let bytes;
      try {
        bytes = readFileSync(path);
      } catch {
        throw bad(`names ${entry.file}, which cannot be read`);
      }
      answers.set(address, { bytes, type: entry.type ?? "application/octet-stream" });
    } else if (Number.isInteger(entry.status) && entry.status >= 200 && entry.status <= 599) {
      if (keys.some((k) => k !== "status" && k !== "location") || (entry.location !== undefined && typeof entry.location !== "string")) throw bad("may hold only status and location (text)");
      answers.set(address, { status: entry.status, location: entry.location });
    } else {
      throw bad("holds neither a file nor a status from 200 to 599");
    }
  }
  return async (address) => {
    const answer = answers.get(String(address));
    if (answer === undefined) throw new TypeError("fetch failed");
    if (answer.bytes) return new Response(answer.bytes, { status: 200, headers: { "content-type": answer.type } });
    return new Response(null, { status: answer.status, headers: answer.location === undefined ? {} : { location: answer.location } });
  };
}

const configFile = (home) => join(a4eHome({ home }), "config.json");

// The deployment: { platform_repo, platform_host?, ci_login?, reference_hosts } (spec 6.3). ci_login is the login CI
// posts its report comment as on platform_host, as gh's JSON names it (fix wave F2): status reads CI's report only from
// that author. Its default, DEFAULT_CI_LOGIN, is the Actions bot that GITHUB_TOKEN posts as on github.com. Every reader
// of it (submit, its plan, refs) loads it here: the plugin's deployment.json, or inside an evaluation the file EVAL_A4E_DEPLOYMENT names, so
// a case brings its own deployment and never depends on the shipped one. Both are held to checkDeployment.
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
export const isRepoName = (repo) => typeof repo === "string" && REPO_NAME.test(repo);
const DEPLOYMENT_KEYS = ["platform_repo", "platform_host", "ci_login", "reference_hosts"];
export const DEFAULT_CI_LOGIN = "github-actions";
// A GitHub login: letters, digits and single hyphens, at most 39 characters, and a bot's optional "[bot]" suffix.
const CI_LOGIN = /^[A-Za-z0-9](?:-?[A-Za-z0-9]){0,38}(?:\[bot\])?$/;
export const ciLoginOf = (deployment) => deployment?.ci_login ?? DEFAULT_CI_LOGIN;

export function deploymentFile({ pluginDir = PLUGIN_DIR, env = process.env } = {}) {
  if (evaluating(env) && typeof env.EVAL_A4E_DEPLOYMENT === "string" && env.EVAL_A4E_DEPLOYMENT !== "") {
    return { file: resolve(env.EVAL_A4E_DEPLOYMENT), name: "the deployment file EVAL_A4E_DEPLOYMENT names" };
  }
  return { file: join(pluginDir, "deployment.json"), name: "the plugin's deployment.json" };
}

// Throws ConfigError naming `name` and the first problem; returns the deployment unchanged.
export function checkDeployment(deployment, name = "deployment.json") {
  const fail = (problem) => {
    throw new ConfigError(`${name} ${problem}`);
  };
  if (deployment === null || typeof deployment !== "object" || Array.isArray(deployment)) fail("must hold a JSON object");
  const unknown = Object.keys(deployment).find((k) => !DEPLOYMENT_KEYS.includes(k));
  if (unknown !== undefined) fail(`has an unknown field; the fields are ${DEPLOYMENT_KEYS.join(", ")}`);
  if (!Object.hasOwn(deployment, "platform_repo")) fail("must name platform_repo (null when there is no platform repository)");
  if (deployment.platform_repo !== null && !isRepoName(deployment.platform_repo)) fail("platform_repo must be null or <owner>/<repository>");
  if (Object.hasOwn(deployment, "platform_host") && !isHostName(deployment.platform_host)) fail("platform_host must be a bare lower-case host name, such as github.com");
  if (Object.hasOwn(deployment, "ci_login") && !(typeof deployment.ci_login === "string" && CI_LOGIN.test(deployment.ci_login))) {
    fail(`ci_login must be the login CI posts its report comment as, such as ${DEFAULT_CI_LOGIN}`);
  }
  try {
    checkReferenceHosts(deployment.reference_hosts, name);
  } catch (err) {
    // The message already names the file read.
    if (err instanceof RefsError) throw new ConfigError(err.message);
    throw err;
  }
  return deployment;
}

export function loadDeployment({ pluginDir = PLUGIN_DIR, env = process.env } = {}) {
  const { file, name } = deploymentFile({ pluginDir, env });
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new ConfigError(`${name} cannot be read`);
  }
  let deployment;
  try {
    deployment = JSON.parse(text);
  } catch {
    throw new ConfigError(`${name} is not valid JSON`);
  }
  return checkDeployment(deployment, name);
}

// The deployment a caller passed in (tests do), held to the same schema as a loaded file, or else the loaded one.
export function deploymentOrLoaded(deployment, { pluginDir = PLUGIN_DIR, env = process.env } = {}) {
  return deployment === undefined || deployment === null ? loadDeployment({ pluginDir, env }) : checkDeployment(deployment, "the deployment passed in");
}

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
export async function resolveHandle(options = {}) {
  return (await findHandle(options)).handle;
}

// The handle and where it came from, as resolveHandle finds it: { handle, from }, `from` naming the source in words
// the a4e command prints ("--handle", "git config a4e.handle", "the signed-in gh user"); with `network: false` and no
// handle found, { handle: null, from: null }.
export const HANDLE_SOURCES = { flag: "--handle", eval: "EVAL_A4E_HANDLE (an evaluation run)", git: "git config a4e.handle", gh: "the signed-in gh user" };
export async function findHandle({ flag, exec = defaultExec, env = process.env, network = true } = {}) {
  if (typeof flag === "string" && flag.trim() !== "") return { handle: flag.trim(), from: HANDLE_SOURCES.flag };
  if (evaluating(env) && typeof env.EVAL_A4E_HANDLE === "string" && env.EVAL_A4E_HANDLE.trim() !== "") {
    return { handle: env.EVAL_A4E_HANDLE.trim(), from: HANDLE_SOURCES.eval };
  }
  const sources = [[HANDLE_SOURCES.git, () => guardedGit(exec, null)(["config", "--get", "a4e.handle"])]];
  if (network) sources.push([HANDLE_SOURCES.gh, async () => String((await exec(ghCommand(env), ["api", "user", "--jq", ".login"])).stdout)]);
  for (const [from, source] of sources) {
    try {
      const found = String(await source()).trim();
      if (found !== "") return { handle: found, from };
    } catch {
      // not set, or the tool is not installed or not signed in: try the next source
    }
  }
  if (!network) return { handle: null, from: null };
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
