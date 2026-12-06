// The live run wrapper (spec 5.4 and 7.4 "Run and record"; B04, M41, M42, N12, N13, N36, N51, N52, N55, m07): runs one
// command and writes a run record (recorded: live) of what was observed, with what the author supplied in the run
// input file (a4e-run.yaml, schema a4e/run-input@1) kept apart under `supplied`.
//
// runAndRecord runs four phases:
// - prepareRun checks everything that can refuse the run, so a long run is never lost to a mistake found
//   afterwards: the role, the run id (claimed as record mode claims it, N51), the run input (scanned as text, then
//   parsed and validated), the experiment plan (hashed now, N13), the command, setup command, environment path and
//   watch paths (scanned, since they go into the record), and the watch paths' place (inside the project).
// - observeBefore reads the code version (git, run guarded: lib/git.mjs), the runtime and the lock file, scans what
//   it read, and snapshots every file under the watch paths (hashed) and every other file of the project (size and
//   modification time; .git, git-ignored paths and the environment folder left out).
// - The command runs with no shell and inherited standard input and output, so the person sees it and can answer it.
// - collectRun finds the outputs: the files under the watch paths that are new, or that the command wrote (a changed
//   hash, size or modification time; a file it left alone is never attributed to it). Files changed elsewhere in the
//   project are returned as `unexpected`, never copied. Each output is size-checked, read once and scanned, and those
//   same bytes are copied to evidence/results/<id>/<path relative to the project> by record mode's writeRun, which
//   checks the id again under the work folder's write lock (another run may have taken it meanwhile).
//
// The project is the folder holding the work folder (<project>/.a4e/work/<id>), else the folder the command runs in.
// The record names no absolute local path: outputs, the lock file and the environment are named relative to the
// project, and without a remote address the repository is named by the project folder's name. A failing command
// still gets a record, with its exit code and whatever it wrote (B04). In this version a dirty tree is recorded as
// unrebuildable, and an output too large to copy refuses the record (Task 60 adds the patch and the summary path).
//
// No message quotes anything the person gave (a path, a key, a name) before the scan has passed it (shown).
import { spawn } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir, constants as osConstants } from "node:os";
import { basename, isAbsolute, join, posix, relative, resolve, sep, win32 } from "node:path";
import { defaultExec, loadChecks, loadPluginStandard } from "./config.mjs";
import { guardedGit, isOwnershipRefusal } from "./git.mjs";
import {
  RecordError, RunExistsError, SafetyError, TooLargeError, checkName, claimRunId, projectOf, readCapped, scanOutput, scanValue, sizeProblem,
  usedRunIds, writeRun
} from "./record.mjs";
import { shown } from "./work.mjs";

export const ROLES = ["baseline", "treatment", "other"];
export const RUN_INPUT = "a4e-run.yaml";
export const RUN_INPUT_SCHEMA = "a4e/run-input@1";
export const RUN_INPUT_MAX_BYTES = 1024 * 1024;
// The lock files a live run records, the first found in the folder the command runs in (N55): the spec's four, then
// the other lock files U3 accepts (npm, pnpm and yarn's own; a PEP 751 pylock; a conda environment or lock file).
// "pylock.<name>.toml" stands for any such file, the first by name.
export const LOCK_FILES = [
  "package-lock.json", "uv.lock", "poetry.lock", "requirements.txt",
  "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "pylock.toml", "pylock.<name>.toml", "environment.yml", "environment.yaml", "conda-lock.yml"
];
const PYLOCK_NAMED = /^pylock\.[^.]+\.toml$/;
export const DIRTY_UNREBUILDABLE = "dirty-tree capture is not available in this version";
// A version probe, or a git call, that takes longer than this is given up (git status reads the whole tree).
const PROBE_TIMEOUT_MS = 10_000;
const GIT_TIMEOUT_MS = 60_000;
// Past this many files outside the watch paths, the project is not checked for unexpected changes.
const MAX_OUTSIDE_FILES = 100_000;
const RUNTIME_MAX = 200;
const TOO_LARGE_ADVICE = "make the command write a summary file holding the numbers you report, watch that file instead, and run again; nothing was copied";

// The command as one line for a POSIX shell: a word of only safe characters as it is, any other single-quoted with
// each ' written as '\''. For the record only; the command itself is never run through a shell.
const SAFE_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;
export const quoteCommand = (argv) => argv.map((a) => (SAFE_WORD.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`)).join(" ");

// The exec a4e run uses by default. With `stdio: "inherit"` (the wrapped command) it spawns the program with no
// shell and resolves { code, signal } whatever the exit code; it rejects only when the program cannot be started
// (ENOENT, or on Windows a .cmd or .bat file, which needs a shell). Every other call is defaultExec's (captured
// output, rejects on a non-zero exit).
export function runExec(cmd, args = [], options = {}) {
  if (options.stdio !== "inherit") return defaultExec(cmd, args, options);
  const { stdio: _stdio, shell: _shell, ...rest } = options;
  return new Promise((resolvePromise, reject) => {
    let settled = false;
    const settle = (fn, value) => {
      if (!settled) {
        settled = true;
        fn(value);
      }
    };
    let child;
    try {
      child = spawn(cmd, args, { ...rest, stdio: "inherit", shell: false });
    } catch (err) {
      reject(err);
      return;
    }
    child.once("error", (err) => settle(reject, err));
    child.once("exit", (code, signal) => settle(resolvePromise, { code, signal }));
  });
}

// An exit code as an integer: a process ended by a signal gets 128 plus the signal's number, as a POSIX shell reports it.
const exitCodeOf = ({ code, signal }) => (Number.isInteger(code) ? code : 128 + (osConstants.signals?.[signal] ?? 0));

// `path` relative to `base`, "/"-separated, or null when it is not inside `base` ("" for `base` itself).
function inside(base, path) {
  const rel = relative(base, path);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  return rel.split(sep).join("/");
}

const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

// The characters that end a path inside a word or a command line: a separator, a space, a quote, a shell operator,
// a list separator (PATH) or a URL's query or fragment.
const PATH_END = /[/\s"'`;:,|&<>()?#]/;

// The home folder's path in every form it can take in a word, a command line or a printed line, as one pattern (global),
// or null for a home folder that is a filesystem root (some containers), which holds every path and so is never looked
// for. The forms: the home path and, when a link leads to it, its real path (on the system this runs on); on Windows
// each with "/" or "\" as separator and with its drive as Git Bash (/c/users/ada), Cygwin (/cygdrive/c/...) and WSL
// (/mnt/c/...) write it. Case is ignored on Windows and macOS, whose file systems ignore it. A form matches only when
// a path separator or the end of a word follows, so /home/ada is not found in /home/adam.
function homePattern(home, platform) {
  const win = platform === "win32";
  const paths = win ? win32 : posix;
  const resolved = paths.resolve(home);
  if (paths.dirname(resolved) === resolved) return null;
  const homes = [resolved];
  const real = platform === process.platform ? realOrSelf(resolved) : resolved;
  if (real !== resolved && paths.dirname(real) !== real) homes.push(real);
  const forms = new Set();
  for (const path of homes) {
    const slashed = (win ? path.replaceAll("\\", "/") : path).replace(/\/+$/, "");
    forms.add(slashed);
    const drive = win ? /^([a-z]):(\/.*)$/i.exec(slashed) : null;
    if (drive) for (const mount of ["", "/cygdrive", "/mnt"]) forms.add(`${mount}/${drive[1]}${drive[2]}`);
  }
  const alternatives = [...forms].sort((a, b) => b.length - a.length)
    .map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("/", win ? "[\\\\/]" : "/"));
  const end = win ? `[\\\\${PATH_END.source.slice(1, -1)}]` : PATH_END.source;
  return new RegExp(`(?:${alternatives.join("|")})(?=${end}|$)`, win || platform === "darwin" ? "gi" : "g");
}

// True when `text` holds the home folder's path in any of its forms (homePattern).
export function holdsHome(text, home, platform = process.platform) {
  const pattern = homePattern(home, platform);
  return pattern !== null && text.search(pattern) !== -1;
}

// `text` with the home folder's path, in any of its forms (homePattern), written as ~.
export function withoutHome(text, home, platform = process.platform) {
  const pattern = homePattern(home, platform);
  return pattern === null ? text : text.replace(pattern, "~");
}

const realOrSelf = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

// The two output paths that differ only in case (and would be one file on Windows and macOS), or null.
export function caseCollision(paths) {
  const seen = new Map();
  for (const path of paths) {
    const folded = path.toLowerCase();
    if (seen.has(folded) && seen.get(folded) !== path) return [seen.get(folded), path];
    seen.set(folded, path);
  }
  return null;
}

// How the record names the repository: an https or ssh address, or an scp-style one (git@host:owner/repo.git),
// without a password, and without a user name other than git (a user name can be the author's own; git is the
// hosts' shared one, which an ssh address needs to stay cloneable); a local path (a folder used as the remote) by its
// last part only, since a local path names the author's own folders.
export function repositoryName(url) {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !/^file:/i.test(url)) {
    try {
      const parsed = new URL(url);
      if (parsed.password || (parsed.username && parsed.username !== "git")) {
        parsed.password = "";
        if (parsed.username !== "git") parsed.username = "";
        return parsed.toString();
      }
    } catch {
      // not a parseable address: kept as it is
    }
    return url;
  }
  const local = /^file:/i.test(url) || /^[A-Za-z]:[\\/]/.test(url) || /^[./\\~]/.test(url) || !/^[^/\\]+:/.test(url);
  if (local) return url.replace(/^file:\/*/i, "/").split(/[\\/]+/).filter(Boolean).pop() ?? url;
  return url.replace(/^([^@/\\:]+)@/, (user, name) => (name === "git" ? user : ""));
}

// ---- prepare ---------------------------------------------------------------------------------------------------

// The run input file: scanned as text before it is parsed (neither a hit nor a parse error prints a line of it),
// then validated against a4e/run-input@1. Returns the parsed input.
function readRunInput(file, label, checks, safety) {
  const info = statSync(file);
  if (!info.isFile()) throw new RecordError(`the run input ${label} is not a file`);
  if (info.size > RUN_INPUT_MAX_BYTES) throw new RecordError(`the run input ${label} is ${info.size} bytes; a run input file is at most ${RUN_INPUT_MAX_BYTES} bytes`);
  const text = readFileSync(file, "utf8");
  const hits = checks.scanText(text, safety);
  if (hits.length) throw new SafetyError(hits.map((h) => ({ path: label, kind: h.kind, line: h.line })));
  let input;
  try {
    input = checks.parseYaml(text);
  } catch (err) {
    const at = err?.linePos?.[0];
    throw new RecordError(`the run input ${label} is not valid YAML${at ? ` (line ${at.line}, column ${at.col})` : ""}`);
  }
  const validate = checks.getValidator("run-input");
  const keys = Object.keys(validate.schema.properties);
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new RecordError(`the run input ${label} must be a mapping of fields, starting with schema: ${RUN_INPUT_SCHEMA}; its fields are ${keys.join(", ")}`);
  }
  const unknown = Object.keys(input).filter((k) => !keys.includes(k));
  if (unknown.length) {
    const role = unknown.includes("role") ? " (the role is given with --role)" : "";
    throw new RecordError(`the run input ${label} has ${unknown.map((k) => `"${shown(k, safety)}"`).join(", ")}, which a run input does not hold${role}; its fields are ${keys.join(", ")}`);
  }
  if (input.schema !== RUN_INPUT_SCHEMA) throw new RecordError(`the run input ${label} must start with schema: ${RUN_INPUT_SCHEMA}`);
  if (!validate(input)) {
    throw new RecordError(`the run input ${label} is not valid: ${(validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ")}`);
  }
  return input;
}

// The next free id for a role: <role>-<NN>, one past the highest number this work folder has used for it.
function nextRunId(workDir, role) {
  const pattern = new RegExp(`^${role}-(\\d+)$`);
  let highest = 0;
  for (const id of usedRunIds(workDir)) {
    const m = pattern.exec(id);
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return `${role}-${String(highest + 1).padStart(2, "0")}`;
}

// Checks the request and everything given; nothing runs and nothing is written. Returns the plan of the run.
function prepareRun({ command, cwd, workDir, id, role, inputFile, watch, setupCommand, environmentPath, checks, safety, note, home, platform }) {
  if (typeof workDir !== "string" || workDir === "") throw new RecordError("a work folder (workDir) is required: a live run never guesses which work folder to write to");
  if (!ROLES.includes(role)) throw new RecordError(`the role must be ${ROLES.join(", ")}`);
  if (!Array.isArray(command) || command.length === 0 || command.some((a) => typeof a !== "string") || command[0] === "") {
    throw new RecordError("the command must be a program and its arguments");
  }
  if (!Array.isArray(watch) || watch.length === 0 || watch.some((w) => typeof w !== "string" || w === "")) {
    throw new RecordError("name at least one watch path: a file or folder the command writes its results to");
  }
  if ((setupCommand === undefined) !== (environmentPath === undefined)) {
    throw new RecordError("the environment is recorded whole: give the setup command that made it and its path together");
  }
  cwd = resolve(cwd);
  workDir = resolve(workDir);
  if (!statSync(workDir, { throwIfNoEntry: false })?.isDirectory()) throw new RecordError(`the work folder ${shown(workDir, safety)} is not a folder`);
  if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new RecordError(`the working folder ${shown(cwd, safety)} is not a folder`);
  const root = projectOf(workDir) ?? cwd;

  // The run id (N51). Without --id, the id is chosen again at write time if another run took it meanwhile.
  const runId = id ?? nextRunId(workDir, role);
  claimRunId(workDir, runId, checks, safety);

  // The run input (N13).
  const inputPath = inputFile === undefined ? join(cwd, RUN_INPUT) : resolve(cwd, inputFile);
  const inputLabel = shown(inside(cwd, inputPath) ?? inputPath, safety);
  let input = { schema: RUN_INPUT_SCHEMA };
  if (existsSync(inputPath)) input = readRunInput(inputPath, inputLabel, checks, safety);
  else if (inputFile !== undefined) throw new RecordError(`the run input ${inputLabel} does not exist`);
  else note(`no run input was read (${RUN_INPUT} is not in the folder the command runs in), so the record supplies nothing; write one with schema: ${RUN_INPUT_SCHEMA} to declare models, seeds, environment_clean and the rest`);
  const supplied = Object.fromEntries(Object.entries(input).filter(([k]) => k !== "schema" && k !== "experiment_plan"));

  // The experiment plan, hashed before the command starts.
  let experimentPlan;
  if (input.experiment_plan !== undefined) {
    const at = checks.resolveInside(join(workDir, "evidence"), input.experiment_plan);
    const plan = shown(input.experiment_plan, safety);
    if (!at.ok) {
      throw new RecordError(at.reason === "missing"
        ? `experiment_plan names evidence/${plan}, which does not exist; write the plan there first, or correct the path (relative to the work folder's evidence/)`
        : `experiment_plan "${plan}" is not a path inside the work folder's evidence/ (${at.reason}); write it relative to evidence/, with forward slashes`);
    }
    if (!statSync(at.abs).isFile()) throw new RecordError(`experiment_plan names evidence/${plan}, which is not a file`);
    experimentPlan = { path: input.experiment_plan, sha256: checks.hashFile(at.abs) };
  }

  // What goes into the record as given is scanned now, not after the run.
  const quoted = quoteCommand(command);
  const hits = [
    ...scanValue(checks, safety, "the command", quoted),
    ...(setupCommand === undefined ? [] : scanValue(checks, safety, "the setup command", setupCommand)),
    ...(environmentPath === undefined ? [] : scanValue(checks, safety, "the environment path", environmentPath)),
    ...watch.flatMap((w, i) => scanValue(checks, safety, `watch path ${i + 1}`, w))
  ];
  if (hits.length) throw new SafetyError(hits);

  // The command and the setup command go into the record as typed, and the home folder's path in them would name
  // the author (C:/Users/<name>, /home/<name>), even inside a word (--config=..., -o..., a file: URL). They are
  // refused, never rewritten: the record keeps the command that ran.
  const homeless = (what) => Object.assign(new RecordError(`${what} holds the path of your home folder, which the record would name; `
    + "give paths relative to the folder the command runs in (python train.py --config configs/a.yaml), and a program by its name on the PATH (python, node); nothing was run"), { refusal: true });
  const inHome = command.findIndex((w) => holdsHome(w, home, platform));
  if (inHome !== -1) throw homeless(`word ${inHome + 1} of the command`);
  if (setupCommand !== undefined && holdsHome(setupCommand, home, platform)) throw homeless("the setup command");

  // The environment folder, named relative to the project; an absolute path outside it would name the author's
  // own folders.
  let environment;
  if (environmentPath !== undefined) {
    const abs = resolve(cwd, environmentPath);
    const rel = inside(root, abs);
    if (rel === null && isAbsolute(environmentPath)) {
      throw new RecordError("the environment path is outside the project, and a record names no absolute local path; give it relative to the project, or by the environment's name (a conda environment, say)");
    }
    environment = { setupCommand, abs, path: rel === null ? environmentPath.replaceAll("\\", "/") : rel || "." };
  }

  // The watch paths, inside the project (outputs keep their path relative to it).
  const watched = watch.map((w) => {
    const abs = resolve(cwd, w);
    const rel = inside(root, abs);
    if (rel === null) throw new RecordError(`the watch path ${shown(w, safety)} is outside the project; watch a path inside it, where the command writes its results`);
    return { abs, rel };
  });

  return { command, quoted, cwd, root, workDir, runId, autoId: id === undefined, role, supplied, experimentPlan, environment, watched };
}

// ---- observe -----------------------------------------------------------------------------------------------------

// The code version (observed.code): the origin's address (else the project folder's name), HEAD, and whether any
// file outside the watch paths and the work folder differs from it, untracked files included. Outside a repository,
// in one with no commit, or where git cannot tell, the code cannot be rebuilt from a commit, and the record says so.
async function codeOf(plan, git) {
  const here = basename(plan.root);
  let top;
  try {
    top = (await git(["rev-parse", "--show-toplevel"])).trim();
  } catch (err) {
    const why = isOwnershipRefusal(err?.stderr)
      ? "git refused to read the repository the command ran in (another user owns it), so no commit is known to hold its code"
      : "the command did not run in a git repository, so no commit holds its code";
    return { repository: here, commit: "none", dirty: true, unrebuildable: why };
  }
  let repository = here;
  try {
    const url = (await git(["remote", "get-url", "origin"])).trim();
    if (url) repository = repositoryName(url);
  } catch {
    // no origin: the project folder's name names the code
  }
  let commit = "";
  try {
    commit = (await git(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"])).trim();
  } catch {
    commit = "";
  }
  if (!commit) return { repository, commit: "none", dirty: true, unrebuildable: "the repository has no commit yet, so no commit holds the code" };
  const unknown = { repository, commit, dirty: true, unrebuildable: "git could not tell whether the files match the commit" };
  let drivers;
  try {
    drivers = await git.safeFilters();
  } catch {
    return unknown;
  }
  if (drivers === null) return unknown;
  // The watch paths (old outputs) and the work folder are not code. Each is excluded by its path from the top of
  // the repository; one outside the repository needs no exclusion.
  const realTop = realOrSelf(resolve(top));
  const realRoot = realOrSelf(plan.root);
  const excluded = [...plan.watched.map((w) => join(realRoot, w.rel)), realOrSelf(plan.workDir)]
    .map((abs) => inside(realTop, abs))
    .filter(Boolean)
    .map((fromTop) => `:(top,exclude,literal)${fromTop}`);
  let status;
  try {
    status = await git(["status", "--porcelain", "-z", "--untracked-files=all", "--ignore-submodules=dirty", "--", ":/", ...excluded]);
  } catch {
    return unknown;
  }
  return status.length > 0 ? { repository, commit, dirty: true, unrebuildable: DIRTY_UNREBUILDABLE } : { repository, commit, dirty: false };
}

const PYTHON = /^python(\d+(\.\d+)*)?(\.exe)?$/i;
const NODE = /^node(\.exe)?$/i;

// True when a bare program name would start a file in `cwd`: the name itself, or on Windows (which looks in the
// current folder first) the name with an extension from PATHEXT.
function inFolder(cwd, name, platform = process.platform, env = process.env) {
  if (isFile(join(cwd, name))) return true;
  if (platform !== "win32") return false;
  const extensions = (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean);
  return extensions.some((ext) => isFile(join(cwd, `${name}${ext}`)) || isFile(join(cwd, `${name}${ext.toLowerCase()}`)));
}

// The runtime (observed.runtime): "python <version>" or "node <version>" when the command's program is one of
// them, else the first line `<program> --version` prints, else "unknown". Any other program named by a path
// (./run.sh), or a bare name that would start a file in the folder the command runs in, is not asked, since asking
// would run the author's own program a second time. The home folder's path in the line (pip prints
// "pip 24.0 from <home>/...") is written as ~, since it would name the author.
async function runtimeOf(program, cwd, exec, platform, home) {
  const name = program.split(/[\\/]/).pop();
  const kind = PYTHON.test(name) ? "python" : NODE.test(name) ? "node" : null;
  if (kind === null && (/[\\/]/.test(program) || inFolder(cwd, program, platform))) return "unknown";
  let printed;
  try {
    printed = await exec(program, ["--version"], { cwd, timeout: PROBE_TIMEOUT_MS, input: "", windowsHide: true });
  } catch {
    return "unknown";
  }
  const line = `${printed?.stdout ?? ""}\n${printed?.stderr ?? ""}`.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  if (!line) return "unknown";
  const version = kind === "python" ? /^python\s+(\S+)/i.exec(line)?.[1] : kind === "node" ? /^v?(\d+\.\d+\.\d+\S*)/.exec(line)?.[1] : undefined;
  return withoutHome(version ? `${kind} ${version}` : line, home, platform).slice(0, RUNTIME_MAX);
}

// The first lock file of LOCK_FILES in `dir`, by name, or undefined.
function lockFileIn(dir) {
  for (const name of LOCK_FILES) {
    if (name === "pylock.<name>.toml") {
      const named = (readdirSync(dir).filter((n) => PYLOCK_NAMED.test(n) && isFile(join(dir, n))).sort())[0];
      if (named) return named;
    } else if (isFile(join(dir, name))) return name;
  }
  return undefined;
}

// The paths git ignores in the project ("/"-separated, relative to it; a folder ends in "/"), or [] outside git.
async function ignoredPaths(git) {
  try {
    return (await git(["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"])).split("\0").filter(Boolean);
  } catch {
    return [];
  }
}

// Every file under `abs` (a file or a folder) and its lstat, links not followed, .git folders and `skip`ped paths
// left out. `limit` stops the walk (returns false) once more files than it were found.
function walk(abs, visit, { skip = () => false, limit = Infinity } = {}) {
  let count = 0;
  const step = (path) => {
    let info;
    try {
      info = lstatSync(path);
    } catch {
      return true; // removed meanwhile
    }
    if (info.isFile()) {
      visit(path, info);
      return ++count <= limit;
    }
    if (!info.isDirectory()) return true; // a link or a device
    let names;
    try {
      names = readdirSync(path);
    } catch {
      return true;
    }
    for (const name of names) {
      const child = join(path, name);
      if (name === ".git" || skip(child)) continue;
      if (!step(child)) return false;
    }
    return true;
  };
  return step(abs);
}

// The project's files outside the watch paths, the environment folder, the project's .a4e folder (a4e's own work
// folders, which another a4e run may write to meanwhile) and the paths git ignored before the run, as a map of path
// to size and modification time; null past MAX_OUTSIDE_FILES.
function outsideState(plan, ignored) {
  const own = join(plan.root, ".a4e");
  const skip = (abs) => abs === own || plan.watched.some((w) => abs === w.abs || inside(w.abs, abs) !== null) || ignored.has(abs)
    || (plan.environment !== undefined && (abs === plan.environment.abs || inside(plan.environment.abs, abs) !== null));
  const files = new Map();
  const whole = walk(plan.root, (abs, info) => files.set(abs, { size: info.size, mtimeMs: info.mtimeMs }), { skip, limit: MAX_OUTSIDE_FILES });
  return whole ? files : null;
}

// What can be observed before the run, scanned now (it goes into the record), and the snapshots the outputs are
// found against.
async function observeBefore(plan, { exec, checks, safety, note, platform, home }) {
  const git = guardedGit((cmd, args, options) => exec(cmd, args, { ...options, timeout: GIT_TIMEOUT_MS }), plan.cwd);
  const code = await codeOf(plan, git);
  const runtime = await runtimeOf(plan.command[0], plan.cwd, exec, platform, home);
  let environment;
  if (plan.environment !== undefined) {
    const lock = lockFileIn(plan.cwd);
    if (lock === undefined) {
      note(`the environment will not be recorded: no lock file (${LOCK_FILES.join(", ")}) is in the folder the command runs in`);
    } else {
      const abs = join(plan.cwd, lock);
      environment = { setup_command: plan.environment.setupCommand, path: plan.environment.path, lockfile: { path: inside(plan.root, abs) ?? lock, sha256: checks.hashFile(abs) } };
    }
  }
  // A hit here refuses the run now, so the scan of the record after the run can only be tripped by an output.
  const hits = scanValue(checks, safety, "the code version, runtime and environment", { code, runtime, ...(environment ? { environment } : {}) });
  if (hits.length) throw new SafetyError(hits);

  const rootGit = guardedGit((cmd, args, options) => exec(cmd, args, { ...options, timeout: GIT_TIMEOUT_MS }), plan.root);
  const ignored = new Set((await ignoredPaths(rootGit)).map((p) => resolve(plan.root, p.replace(/\/$/, ""))));
  const watchedBefore = new Map();
  for (const w of plan.watched) walk(w.abs, (abs, info) => watchedBefore.set(abs, { size: info.size, mtimeMs: info.mtimeMs, sha256: checks.hashFile(abs) }));
  return { code, runtime, environment, ignored, rootGit, watchedBefore, outsideBefore: outsideState(plan, ignored) };
}

// ---- collect -----------------------------------------------------------------------------------------------------

// The run's outputs (read and scanned, ready to copy) and the files it changed outside the watch paths.
async function collectRun(plan, before, exitCode, { checks, safety, note }) {
  const written = new Map();
  for (const w of plan.watched) {
    walk(w.abs, (abs, info) => {
      if (written.has(abs)) return; // overlapping watch paths
      const was = before.watchedBefore.get(abs);
      if (was === undefined || was.size !== info.size || was.mtimeMs !== info.mtimeMs || was.sha256 !== checks.hashFile(abs)) {
        written.set(abs, { rel: inside(plan.root, abs), size: info.size });
      }
    });
  }
  const outputs = [...written.entries()].map(([abs, o]) => ({ abs, ...o })).sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

  let unexpected = [];
  const outsideAfter = before.outsideBefore === null ? null : outsideState(plan, before.ignored);
  if (before.outsideBefore === null || outsideAfter === null) {
    note(`the project holds more than ${MAX_OUTSIDE_FILES} files outside the watch paths, so it was not checked for files changed outside them`);
  } else {
    for (const [abs, after] of outsideAfter) {
      const was = before.outsideBefore.get(abs);
      if (was === undefined || was.size !== after.size || was.mtimeMs !== after.mtimeMs) unexpected.push(inside(plan.root, abs));
    }
    // A file the command made that git ignores (a cache such as __pycache__) is not unexpected.
    if (unexpected.length) {
      let ignoredNow = [];
      try {
        ignoredNow = (await before.rootGit(["check-ignore", "-z", "--stdin"], `${unexpected.join("\0")}\0`)).split("\0").filter(Boolean);
      } catch {
        ignoredNow = []; // exit 1: none is ignored; outside git: nothing is
      }
      const skip = new Set(ignoredNow);
      unexpected = unexpected.filter((p) => !skip.has(p));
    }
    unexpected.sort();
  }

  const watchList = plan.watched.map((w) => shown(w.rel || ".", safety)).join(", ");
  if (exitCode === 0 && outputs.length === 0) {
    throw Object.assign(new RecordError(`not recorded: the command exited with code 0 but wrote no file under the watch paths (${watchList}); `
      + "a successful run lists at least one output, so watch the paths it writes its results to and run again"), { refusal: true });
  }

  // Each output's path must be one every system can hold and unique ignoring case.
  for (const o of outputs) {
    for (const segment of o.rel.split("/")) {
      try {
        checkName(segment, safety);
      } catch {
        throw new RecordError(`the output ${shown(o.rel, safety)} has a name Windows cannot hold (< > : " | ? *, a control character, a final dot or space, or a device name such as nul); have the command write another name and run again`);
      }
    }
  }
  const clash = caseCollision(outputs.map((o) => o.rel));
  if (clash) {
    throw Object.assign(new RecordError(`not recorded: the outputs ${shown(clash[0], safety)} and ${shown(clash[1], safety)} differ only in case, so they would be one file on Windows and macOS; have the command write distinct names and run again; nothing was copied`), { refusal: true });
  }

  // Sizes, by stat and again on the bytes read; then the scan of those bytes.
  const synthetic = plan.supplied.synthetic !== undefined;
  const tooLarge = outputs.map((o) => sizeProblem(checks, shown(o.rel, safety), basename(o.abs), o.size, synthetic)).filter(Boolean);
  if (tooLarge.length) throw new TooLargeError(tooLarge, TOO_LARGE_ADVICE);
  for (const o of outputs) o.bytes = readCapped(o.abs, checks.MAX_FILE_BYTES);
  const grown = outputs.map((o) => sizeProblem(checks, shown(o.rel, safety), basename(o.abs), o.bytes.length, synthetic)).filter(Boolean);
  if (grown.length) throw new TooLargeError(grown, TOO_LARGE_ADVICE);
  const outputHits = outputs.flatMap((o) => scanOutput(o.bytes, basename(o.abs), shown(o.rel, safety), checks, safety));
  if (outputHits.length) throw new SafetyError(outputHits);
  return { outputs, unexpected, watchList };
}

// ---- run and record ----------------------------------------------------------------------------------------------

// runAndRecord({ command: string[], cwd, workDir, id?, role, inputFile?, watch: string[], setupCommand?,
// environmentPath?, exec?, now?, checks?, safety?, onNote?, platform? }) -> { record, unexpected, notes }: the record
// written, the files changed outside the watch paths ("/"-separated, relative to the project; never copied), and
// notes for the person (no run input read, an environment that could not be recorded). Each note is also passed to
// `onNote` as soon as it is known, before the command starts when it can be. `now` is a clock function; `checks` is
// the plugin's bundle and `safety` the standard's safety configuration (both loaded when not given); `platform`
// (tests) is the system the program lookup and the home-folder check follow; `home` (tests) is the home folder whose
// path neither the command nor the setup command may hold and the runtime writes as ~,
// and `lock` (tests) the write lock's { waitMs, staleMs, now }.
export async function runAndRecord({
  command, cwd = process.cwd(), workDir, id, role, inputFile, watch, setupCommand, environmentPath,
  exec = runExec, now = () => new Date(), checks, safety, onNote = () => {}, platform = process.platform, home = homedir(), lock
}) {
  if (checks === undefined) checks = await loadChecks();
  if (safety === undefined) safety = (await loadPluginStandard()).safety;
  const notes = [];
  const note = (text) => {
    notes.push(text);
    onNote(text);
  };
  const context = { exec, checks, safety, note, platform, home };

  const plan = prepareRun({ command, cwd, workDir, id, role, inputFile, watch, setupCommand, environmentPath, checks, safety, note, home, platform });
  const before = await observeBefore(plan, context);

  const started = now();
  let ended;
  let exitCode;
  try {
    exitCode = exitCodeOf(await exec(plan.command[0], plan.command.slice(1), { cwd: plan.cwd, stdio: "inherit", shell: false }));
  } catch (err) {
    const why = typeof err?.code === "string" ? err.code : "it failed to start";
    throw new RecordError(`the command could not be started (${why}): check that the program is installed and on the PATH; on Windows a .cmd or .bat program needs its shell (cmd /c ...), since a4e run uses none; nothing was recorded`);
  } finally {
    ended = now();
  }

  const { outputs, unexpected, watchList } = await collectRun(plan, before, exitCode, context);
  const record = writeRun({
    workDir: plan.workDir, id: plan.runId, checks, safety, lock,
    // Another run may have recorded this id while this one ran: without --id another is chosen; with it, the run is
    // refused and says where its outputs are.
    nextId: plan.autoId ? () => nextRunId(plan.workDir, plan.role) : undefined,
    whenTaken: (taken) => new RunExistsError(`run ${shown(taken, safety)} was recorded by another a4e command while this one ran, so this run was not recorded; `
      + `its outputs are still where the command wrote them (${watchList}) and nothing was copied; run again with another --id`),
    files: outputs.map((o) => ({ path: o.rel, bytes: o.bytes })),
    makeRecord: (copies, runId) => ({
      id: runId,
      recorded: "live",
      role: plan.role,
      ...(plan.experimentPlan ? { experiment_plan: plan.experimentPlan } : {}),
      observed: {
        command: plan.quoted,
        code: before.code,
        runtime: before.runtime,
        ...(before.environment ? { environment: before.environment } : {}),
        started: started.toISOString(),
        ended: ended.toISOString(),
        exit_code: exitCode,
        outputs: copies.map((c) => ({ path: `results/${runId}/${c.path}`, sha256: checks.hashFile(c.abs) }))
      },
      supplied: plan.supplied
    })
  });
  return { record, unexpected, notes };
}
