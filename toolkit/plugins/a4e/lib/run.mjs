// The live run wrapper (spec 5.4 and 7.4 "Run and record"; B04, M40, M41, M42, N12, N13, N36, N51, N52, N53, N54,
// N55, m07): runs one command and writes a run record (recorded: live) of what was observed, with what the author
// supplied in the run input file (a4e-run.yaml, schema a4e/run-input@1) and the tools given with --tool kept apart
// under `supplied`.
//
// runAndRecord runs four phases:
// - prepareRun checks everything that can refuse the run, so a long run is never lost to a mistake found
//   afterwards: the role, the run id (claimed as record mode claims it, N51), the run input (scanned as text, then
//   parsed and validated), the tools, the experiment plan (hashed now, N13), the command, setup command, environment
//   path, lock file and watch paths (scanned, since they go into the record), the home folder's path in the command,
//   the setup command, the tools and the run input's values (refused: lib/home.mjs), and the watch paths' and the lock
//   file's place (inside the project).
// - observeBefore reads the code version and the code state (git, run guarded: lib/git.mjs), the runtime, the
//   platform and the lock file, scans what it read, and snapshots every file under the watch paths (hashed) and every
//   other file of the project (size and modification time; .git, git-ignored paths and the environment folder left
//   out). The code state is what a dirty tree adds to the commit (M40, N54): `git diff HEAD`, saved as
//   evidence/runs/<id>.patch, and the untracked files, each listed with its hash and copied to
//   evidence/code/untracked/<id>/<path> (a file byte for byte the work folder's evidence/code/ copy is listed, not
//   copied). Both are read before the command starts and scanned; a patch or an untracked file that fails the scan,
//   holds the home folder's path, is not text or passes 5 MB is not saved, and the record says why (unrebuildable).
// - The command runs with no shell and inherited standard input and output, so the person sees it and can answer it.
// - collectRun finds the outputs: the files under the watch paths that are new, or that the command wrote (a changed
//   hash, size or modification time; a file it left alone is never attributed to it). Files changed elsewhere in the
//   project are returned as `unexpected`, never copied. Each output is size-checked, read once and scanned (the home
//   folder's path in it refuses the record as a scan finding does), and those
//   same bytes are copied to evidence/results/<id>/<path relative to the project> by record mode's writeRun, which
//   checks the id again under the work folder's write lock (another run may have taken it meanwhile).
//
// An output over 5 MB, or a data output over 200 KB without a synthetic declaration (N53), is never copied: the run
// is left pending (<work folder>/.pending/<id>.json, with everything observed) and TooLargeError names the files.
// finishRun (`a4e run finish`) then records it with a summary of each, which names its original's path, hash and size
// and the method that made it (derived_from).
//
// The project is the folder holding the work folder (<project>/.a4e/work/<id>), else the folder the command runs in.
// The record names no absolute local path: outputs, the lock file and the environment are named relative to the
// project, the patch and the untracked files relative to the repository's top, and without a remote address the
// repository is named by the project folder's name. A failing command still gets a record, with its exit code and
// whatever it wrote (B04).
//
// No message quotes anything the person gave (a path, a key, a name) before the scan has passed it (shown).
import { spawn } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir, constants as osConstants, release as osRelease, type as osType } from "node:os";
import { basename, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { defaultExec, loadChecks, loadPluginStandard } from "./config.mjs";
import { isTextContent } from "./fetch.mjs";
import { guardedGit, isOwnershipRefusal } from "./git.mjs";
import { HOME_KIND, holdsHome, homeLines, realOrSelf, valueHoldsHome, withoutHome } from "./home.mjs";
import {
  PENDING_DIR, RecordError, RunExistsError, SafetyError, TooLargeError, checkName, checkRunId, claimRunId, outputText, pendingFile, projectOf, readCapped, scanOutput,
  scanValue, sizeProblem, usedRunIds, writePending, writeRun
} from "./record.mjs";
import { shown } from "./work.mjs";

export const ROLES = ["baseline", "treatment", "other"];
export const RUN_INPUT = "a4e-run.yaml";
export const RUN_INPUT_SCHEMA = "a4e/run-input@1";
export const RUN_INPUT_MAX_BYTES = 1024 * 1024;
export { PENDING_DIR };
export const PENDING_SCHEMA = "a4e/pending-run@1";
// The lock files a live run records, the first found in the folder the command runs in (N55): the spec's four, then
// the other lock files U3 accepts (npm, pnpm and yarn's own; a PEP 751 pylock; a conda environment or lock file).
// "pylock.<name>.toml" stands for any such file, the first by name. --lock names one instead (Stage 2 review T9).
export const LOCK_FILES = [
  "package-lock.json", "uv.lock", "poetry.lock", "requirements.txt",
  "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "pylock.toml", "pylock.<name>.toml", "environment.yml", "environment.yaml", "conda-lock.yml"
];
const PYLOCK_NAMED = /^pylock\.[^.]+\.toml$/;
// An environment made from no lock file is recorded with this in place of the lock file.
export const NO_LOCK = "none";
// Untracked files whose name marks them as credentials or settings are never captured (ruling S3-14).
export const CREDENTIAL_NAMES = ".env*, *.pem, id_*, credentials*, settings.local.json";
const CREDENTIAL_NAME = [/^\.env/i, /\.pem$/i, /^id_/i, /^credentials/i, /^settings\.local\.json$/i];
// Folders whose untracked files are never code: a4e's own (.a4e), and Claude Code's and its harness's local state.
const NOT_CODE_FOLDERS = new Set([".a4e", ".claude", ".harness"]);
// git's own files, which say what git tracks, not what the command computes: a4e work init adds .a4e/ to the
// project's .gitignore, which would otherwise make every new project's first run unrebuildable (a contribution
// cannot hold a file so named).
const GIT_FILES = new Set([".gitignore", ".gitattributes"]);
// The folder clean runs are made in (skills/implement/references/clean-run.md): only the run's own is code.
export const CLEAN_RUNS = "a4e-clean-runs";
const BINARY_PATCH = /^(?:Binary files .* differ|GIT binary patch)$/m;
// A version probe, or a git call, that takes longer than this is given up (git status reads the whole tree).
const PROBE_TIMEOUT_MS = 10_000;
const GIT_TIMEOUT_MS = 60_000;
// Past this many files outside the watch paths, the project is not checked for unexpected changes.
const MAX_OUTSIDE_FILES = 100_000;
const RUNTIME_MAX = 200;

// The home-folder check lives in lib/home.mjs; run's tests and callers import it from here too.
export { holdsHome, withoutHome };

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

// The tools the author gives (--tool <name>=<version>, recorded under supplied.tools): each a name and a version,
// each name once. Never inferred.
function checkTools(tools, safety) {
  if (tools === undefined) return undefined;
  const text = (v) => typeof v === "string" && v.trim() !== "";
  if (!Array.isArray(tools) || tools.some((t) => !text(t?.name) || !text(t?.version))) {
    throw new RecordError("each tool is a name and its version (--tool <name>=<version>, such as --tool gh=2.96.0)");
  }
  const seen = new Set();
  for (const { name } of tools) {
    if (seen.has(name.toLowerCase())) throw new RecordError(`the tool ${shown(name, safety)} is given more than once; give each tool once, with the version that ran`);
    seen.add(name.toLowerCase());
  }
  return tools.length ? tools.map(({ name, version }) => ({ name, version })) : undefined;
}

// Checks the request and everything given; nothing runs and nothing is written. Returns the plan of the run.
function prepareRun({ command, cwd, workDir, id, role, inputFile, watch, setupCommand, environmentPath, lockFile, tools, checks, safety, note, home, platform }) {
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
  if (lockFile !== undefined && (typeof lockFile !== "string" || lockFile === "")) throw new RecordError("--lock names a lock file");
  if (lockFile !== undefined && setupCommand === undefined) {
    throw new RecordError("--lock names the lock file the environment was made from: give it with the setup command (--setup) and the environment's path (--env-path)");
  }
  tools = checkTools(tools, safety);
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
  // The run input's values go into the record as given (a generator's path, a data source's access, the hardware):
  // the home folder's path in any of them is refused as in the command, by the field's name (a schema field) only.
  const homeFields = Object.entries(supplied).filter(([, value]) => valueHoldsHome(value, home, platform)).map(([k]) => k);
  if (homeFields.length) {
    throw Object.assign(new RecordError(`the run input ${inputLabel} holds the path of your home folder in ${homeFields.join(", ")}, which the record would name; `
      + "give paths relative to the folder the command runs in, or leave the path out; nothing was run"), { refusal: true });
  }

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
    ...(lockFile === undefined ? [] : scanValue(checks, safety, "the lock file's path", lockFile)),
    ...(tools === undefined ? [] : scanValue(checks, safety, "the tools", tools)),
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
  if (tools !== undefined && valueHoldsHome(tools, home, platform)) throw homeless("a tool given with --tool");
  if (tools !== undefined) supplied.tools = tools;

  // The environment folder, named relative to the project; an absolute path outside it would name the author's
  // own folders, and a relative one outside it is named from the project too (Stage 2 review T8).
  let environment;
  if (environmentPath !== undefined) {
    const abs = resolve(cwd, environmentPath);
    const rel = inside(root, abs);
    if (rel === null && isAbsolute(environmentPath)) {
      throw new RecordError("the environment path is outside the project, and a record names no absolute local path; give it relative to the project, or by the environment's name (a conda environment, say)");
    }
    environment = { setupCommand, abs, path: rel === null ? relative(root, abs).split(sep).join("/") : rel || "." };
  }

  // The lock file --lock names (Stage 2 review T9), inside the project like every path the record names.
  let lock;
  if (lockFile !== undefined) {
    const abs = resolve(cwd, lockFile);
    if (!isFile(abs)) throw new RecordError(`the lock file ${shown(lockFile, safety)} (--lock) is not a file`);
    const rel = inside(root, abs);
    if (rel === null) throw new RecordError("the lock file (--lock) is outside the project, and a record names no absolute local path; copy it into the project and name the copy");
    lock = { abs, rel };
  }

  // The watch paths, inside the project (outputs keep their path relative to it).
  const watched = watch.map((w) => {
    const abs = resolve(cwd, w);
    const rel = inside(root, abs);
    if (rel === null) throw new RecordError(`the watch path ${shown(w, safety)} is outside the project; watch a path inside it, where the command writes its results`);
    return { abs, rel };
  });

  return { command, quoted, cwd, root, workDir, runId, autoId: id === undefined, role, supplied, experimentPlan, environment, lock, watched };
}

// ---- observe -----------------------------------------------------------------------------------------------------

// The first scan finding, or the first line holding the home folder's path, in `text`: by kind and line, never the text.
function textProblem(text, { checks, safety, home, platform }) {
  const hit = checks.scanText(text, safety)[0];
  if (hit) return `the safety scan flags ${hit.kind} on line ${hit.line}`;
  const line = homeLines(text, home, platform)[0];
  return line === undefined ? null : `line ${line} holds the path of your home folder`;
}

// The patch of a dirty tree (`git diff HEAD`, at most 5 MB, or null when git printed more): { text } to save, or
// { reason } it is not saved.
function patchOf(diff, context) {
  const not = "the uncommitted changes (git diff HEAD) were not saved";
  if (diff === null || diff.length > context.checks.MAX_FILE_BYTES) return { reason: `${not}: they are over the 5 MB limit for a patch` };
  if (!isTextContent(diff)) return { reason: `${not}: they are not UTF-8 text` };
  const text = diff.toString("utf8");
  if (BINARY_PATCH.test(text)) return { reason: `${not}: they change a binary file, which a text patch cannot hold` };
  const problem = textProblem(text, context);
  return problem ? { reason: `${not}: ${problem} of the patch` } : { text };
}

// The fresh folder of a clean run that the command runs in, "/"-separated from the repository's top: the folder two
// levels below an a4e-clean-runs folder that holds the working folder (a4e-clean-runs/<work id>/<run id>), or the
// working folder itself when it is less deep; null when the command runs in no such folder.
function ownCleanRun(cwdFromTop) {
  const segments = cwdFromTop ? cwdFromTop.split("/") : [];
  const at = segments.indexOf(CLEAN_RUNS);
  return at < 0 ? null : segments.slice(0, at + 3).join("/");
}

// Why the untracked file at `path` ("/"-separated from the repository's top) is left out of the capture: "folder"
// (a4e's, Claude Code's or the harness's own, or another clean run's), "git" (git's own .gitignore or
// .gitattributes), "credential" (its name marks a credential or settings file), or null.
function leftOut(path, ownRun) {
  const segments = path.split("/");
  const folders = segments.slice(0, -1);
  if (folders.some((s) => NOT_CODE_FOLDERS.has(s))) return "folder";
  if (GIT_FILES.has(segments.at(-1))) return "git";
  if (folders.includes(CLEAN_RUNS) && !(ownRun !== null && path.startsWith(`${ownRun}/`))) return "folder";
  if (CREDENTIAL_NAME.some((pattern) => pattern.test(segments.at(-1)))) return "credential";
  return null;
}

// The work folder's evidence/code/ file the untracked file at `abs` is a copy of, byte for byte, or null: the one at
// its path relative to the folder the command runs in, or, for a file under that folder's evidence/code/, at its
// path below it (a clean run's fresh folder holds the work folder's evidence/code/ and copies of its script and lock
// file at the top: skills/implement/references/clean-run.md, section 3).
function twinOf(abs, size, plan) {
  const rel = inside(realOrSelf(plan.cwd), abs);
  if (rel === null || rel === "") return null;
  const below = "evidence/code/";
  for (const candidate of rel.startsWith(below) ? [rel, rel.slice(below.length)] : [rel]) {
    const twin = join(plan.workDir, "evidence", "code", ...candidate.split("/"));
    const info = statSync(twin, { throwIfNoEntry: false });
    if (info?.isFile() && info.size === size && readFileSync(twin).equals(readFileSync(abs))) return twin;
  }
  return null;
}

// The untracked files of the capture (N54, bounded by ruling S3-14): `paths` (git's untracked, not ignored files,
// "/"-separated from the top) less the paths `skipped` (the watch paths, the work folder, the environment) and what
// leftOut leaves out. Returns { listed: [{ path, sha256 }] (twins of the work folder's evidence/code/, not copied),
// copies: [{ path, text }], kept (how many files the capture covers), credentials (how many were left out by name),
// reason (why none is saved) }. Each file to copy must be a regular file with a name every system can hold and of a
// type a contribution holds as text, UTF-8, free of scan findings and of the home folder's path, and all of them
// together at most 5 MB, else nothing untracked is saved and `reason` says which file failed.
function untrackedOf(paths, realTop, skipped, plan, context) {
  const { checks, safety } = context;
  const cwdFromTop = inside(realTop, realOrSelf(plan.cwd));
  const ownRun = cwdFromTop === null ? null : ownCleanRun(cwdFromTop);
  const kept = [];
  let credentials = 0;
  for (const path of [...paths].sort()) {
    const abs = join(realTop, ...path.replace(/\/$/, "").split("/"));
    if (skipped.some((s) => abs === s || inside(s, abs) !== null)) continue;
    const why = leftOut(path, ownRun);
    if (why === "credential") credentials++;
    if (why === null) kept.push({ path, abs });
  }
  const named = (path) => (scanValue(checks, safety, "", path).length ? "an untracked file whose name the safety scan flags" : `the untracked file ${path}`);
  const failed = (reason) => ({ listed: [], copies: [], kept: kept.length, credentials, reason: `${reason}, so no untracked file was saved` });
  const listed = [];
  const copies = [];
  let total = 0;
  for (const { path, abs } of kept) {
    if (path.endsWith("/")) return failed(`${named(path.slice(0, -1))} is a git repository of its own, whose files the capture does not read`);
    // The path goes into the record (listed, or in a reason): a flagged name is never written.
    if (scanValue(checks, safety, "", path).length) return failed("an untracked file whose name the safety scan flags cannot be named in the record");
    const info = lstatSync(abs, { throwIfNoEntry: false });
    if (!info?.isFile()) return failed(`${named(path)} is not a regular file (a link, say)`);
    const twin = twinOf(abs, info.size, plan);
    if (twin !== null) {
      listed.push({ path, sha256: checks.hashFile(twin) });
      continue;
    }
    try {
      for (const segment of path.split("/")) checkName(segment, safety);
    } catch {
      return failed(`${named(path)} has a name Windows cannot hold`);
    }
    if (!checks.isText(path)) return failed(`${named(path)} is not text (a contribution holds Markdown, YAML, JSON, CSV, source code and the like as text)`);
    total += info.size;
    if (total > checks.MAX_FILE_BYTES) return failed("the untracked files come to more than 5 MB, the limit for the capture");
    copies.push({ path, abs });
  }
  const clash = caseCollision(copies.map((c) => c.path));
  if (clash) return failed(`${named(clash[0])} and ${named(clash[1])} differ only in case`);
  for (const c of copies) {
    const bytes = readCapped(c.abs, checks.MAX_FILE_BYTES);
    if (!isTextContent(bytes)) return failed(`${named(c.path)} is not UTF-8 text`);
    c.text = bytes.toString("utf8");
    const problem = textProblem(c.text, context);
    if (problem) return failed(`${named(c.path)} was not saved: ${problem}`);
  }
  return { listed, copies: copies.map(({ path, text }) => ({ path, text })), kept: kept.length, credentials, reason: null };
}

// The code version and state (observed.code): the origin's address (else the project folder's name), HEAD, and
// whether any file outside the watch paths, the work folder and the environment differs from it, with what makes the
// tree dirty: the patch (`git diff HEAD`) and the untracked files (untrackedOf). Outside a repository, in one with no
// commit, or where git cannot tell, the code cannot be rebuilt from a commit, and the record says so. Returns
// { state, notes }: `state` is JSON (a pending run keeps it) holding repository, commit, dirty, unrebuildable when the
// code cannot be rebuilt, `patch` (the text to save), `copies` and `listed` (untrackedOf); `notes` are for the person.
async function codeOf(plan, git, context) {
  const here = basename(plan.root);
  const bare = (repository, commit, unrebuildable) => ({ state: { repository, commit, dirty: true, unrebuildable, copies: [], listed: [] }, notes: [] });
  let top;
  try {
    top = (await git(["rev-parse", "--show-toplevel"])).trim();
  } catch (err) {
    const why = isOwnershipRefusal(err?.stderr)
      ? "git refused to read the repository the command ran in (another user owns it), so no commit is known to hold its code"
      : "the command did not run in a git repository, so no commit holds its code";
    return bare(here, "none", why);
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
  if (!commit) return bare(repository, "none", "the repository has no commit yet, so no commit holds the code");
  const unknown = bare(repository, commit, "git could not tell whether the files match the commit");
  let drivers;
  try {
    drivers = await git.safeFilters();
  } catch {
    return unknown;
  }
  if (drivers === null) return unknown;
  // The watch paths (old outputs), the work folder and the environment are not code. Each is excluded by its path
  // from the top of the repository; one outside the repository needs no exclusion.
  const realTop = realOrSelf(resolve(top));
  const realRoot = realOrSelf(plan.root);
  const skipped = [...plan.watched.map((w) => join(realRoot, w.rel)), realOrSelf(plan.workDir), ...(plan.environment ? [realOrSelf(plan.environment.abs)] : [])];
  const excluded = skipped.map((abs) => inside(realTop, abs)).filter(Boolean).map((fromTop) => `:(top,exclude,literal)${fromTop}`);
  let diff;
  let paths;
  try {
    diff = await git.bytes(["diff", "HEAD", "--no-ext-diff", "--no-textconv", "--no-color", "--src-prefix=a/", "--dst-prefix=b/", "--ignore-submodules=dirty",
      "--", ":/", ...excluded], context.checks.MAX_FILE_BYTES);
  } catch (err) {
    if (!err?.tooLarge) return unknown;
    diff = null;
  }
  try {
    paths = (await git(["ls-files", "-z", "--others", "--exclude-standard", "--full-name", "--", ":/", ...excluded])).split("\0").filter(Boolean);
  } catch {
    return unknown;
  }
  const untracked = untrackedOf(paths, realTop, skipped, plan, context);
  const notes = untracked.credentials === 0 ? [] : [`${untracked.credentials} untracked file${untracked.credentials === 1 ? " was" : "s were"} left out of the code capture because `
    + `${untracked.credentials === 1 ? "its name marks it" : "their names mark them"} as a credential or settings file (${CREDENTIAL_NAMES}); if the command reads one, the record does not hold it`];
  const changed = diff === null || diff.length > 0;
  if (!changed && untracked.kept === 0) return { state: { repository, commit, dirty: false, copies: [], listed: [] }, notes };
  const reasons = [];
  let patch;
  if (changed) {
    const saved = patchOf(diff, context);
    if (saved.reason) reasons.push(saved.reason);
    else patch = saved.text;
  }
  if (untracked.reason) {
    reasons.push(untracked.reason);
    // A saved patch says the code can be rebuilt from it, which the untracked files now prevent.
    if (patch !== undefined) reasons.push("the uncommitted changes (git diff HEAD) were not saved either, since a saved patch says the code can be rebuilt");
    patch = undefined;
  }
  const state = { repository, commit, dirty: true, ...(reasons.length ? { unrebuildable: reasons.join("; ") } : {}), ...(patch === undefined ? {} : { patch }),
    copies: untracked.copies, listed: untracked.listed };
  if (reasons.length) notes.push(`the code will be recorded as not rebuildable: ${state.unrebuildable}`);
  return { state, notes };
}

// observed.code from the code state and what writeRun saved ({ patch: abs, untracked: [{ path, abs }] }).
function codeRecord(state, runId, saved, checks) {
  const code = { repository: state.repository, commit: state.commit, dirty: state.dirty };
  if (saved.patch !== undefined) Object.assign(code, { patch: `runs/${runId}.patch`, patch_sha256: checks.hashFile(saved.patch) });
  const untracked = [...state.listed, ...saved.untracked.map((u) => ({ path: u.path, sha256: checks.hashFile(u.abs) }))]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (untracked.length) code.untracked = untracked;
  if (state.unrebuildable !== undefined) code.unrebuildable = state.unrebuildable;
  return code;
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
  const { state: code, notes } = await codeOf(plan, git, { checks, safety, home, platform });
  const runtime = await runtimeOf(plan.command[0], plan.cwd, exec, platform, home);
  const system = `${osType()} ${osRelease()}`;
  let environment;
  if (plan.environment !== undefined) {
    let lockfile;
    if (plan.lock !== undefined) lockfile = { path: plan.lock.rel, sha256: checks.hashFile(plan.lock.abs) };
    else {
      const lock = lockFileIn(plan.cwd);
      if (lock === undefined) {
        note(`no lock file (${LOCK_FILES.join(", ")}) is in the folder the command runs in, so the environment is recorded with lockfile: ${NO_LOCK}; `
          + "name the lock file with --lock if it is elsewhere");
        lockfile = NO_LOCK;
      } else {
        const abs = join(plan.cwd, lock);
        lockfile = { path: inside(plan.root, abs) ?? lock, sha256: checks.hashFile(abs) };
      }
    }
    environment = { setup_command: plan.environment.setupCommand, path: plan.environment.path, lockfile };
  }
  // A hit here refuses the run now, so the scan of the record after the run can only be tripped by an output. The
  // patch and the untracked files were scanned on their own (codeOf); their paths and the reasons are scanned here.
  const { patch: _patch, copies, ...named } = code;
  const hits = scanValue(checks, safety, "the code version, runtime, platform and environment",
    { code: { ...named, copies: copies.map((c) => c.path) }, runtime, platform: system, ...(environment ? { environment } : {}) });
  if (hits.length) throw new SafetyError(hits);
  for (const text of notes) note(text);

  const rootGit = guardedGit((cmd, args, options) => exec(cmd, args, { ...options, timeout: GIT_TIMEOUT_MS }), plan.root);
  const ignored = new Set((await ignoredPaths(rootGit)).map((p) => resolve(plan.root, p.replace(/\/$/, ""))));
  const watchedBefore = new Map();
  for (const w of plan.watched) walk(w.abs, (abs, info) => watchedBefore.set(abs, { size: info.size, mtimeMs: info.mtimeMs, sha256: checks.hashFile(abs) }));
  return { code, runtime, platform: system, environment, ignored, rootGit, watchedBefore, outsideBefore: outsideState(plan, ignored) };
}

// ---- collect -----------------------------------------------------------------------------------------------------

// Scan hits for one output's bytes: the safety scan, and the home folder's path (by file and line, never the path).
function outputHits(o, label, { checks, safety, home, platform }) {
  const hits = scanOutput(o.bytes, basename(o.abs), label, checks, safety);
  const { text, numbered } = outputText(o.bytes, basename(o.abs));
  const lines = homeLines(text, home, platform);
  if (lines.length) hits.push(...(numbered ? lines : [null]).map((line) => ({ path: label, kind: HOME_KIND, line })));
  return hits;
}

// The run's outputs (read and scanned, ready to copy), the outputs too large to copy (`large`, each with its size
// problem: they make the run pending) and the files it changed outside the watch paths.
async function collectRun(plan, before, exitCode, context) {
  const { checks, safety, note } = context;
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

  // Sizes, by stat and again on the bytes read; an output over a limit is large (N53), the rest are read and scanned.
  // The home folder's path in an output (an error message, a tool that prints where it is installed) would be
  // published with it, and a Tutorial shows its outputs verbatim (U4): refused like a scan finding, by file and line,
  // never the path. The run happened; nothing is recorded or copied.
  const synthetic = plan.supplied.synthetic !== undefined;
  const large = [];
  const small = [];
  for (const o of outputs) {
    const label = shown(o.rel, safety);
    const problem = sizeProblem(checks, label, basename(o.abs), o.size, synthetic);
    if (problem === null) o.bytes = readCapped(o.abs, checks.MAX_FILE_BYTES);
    const grown = problem ?? sizeProblem(checks, label, basename(o.abs), o.bytes.length, synthetic);
    if (grown) large.push({ ...o, problem: grown });
    else small.push(o);
  }
  const hits = small.flatMap((o) => outputHits(o, shown(o.rel, safety), context));
  if (hits.length) throw new SafetyError(hits);
  return { outputs: small, large, unexpected, watchList };
}

// ---- run and record ----------------------------------------------------------------------------------------------

// The live record from what was observed (`base`: id, recorded, role, experiment_plan, supplied and observed without
// code and outputs), the code and the outputs, with observed's fields in the schema's order.
function liveRecord(base, code, outputs) {
  const { command, runtime, platform, environment, started, ended, exit_code: exitCode } = base.observed;
  return {
    ...base,
    observed: { command, code, runtime, platform, ...(environment ? { environment } : {}), started, ended, exit_code: exitCode, outputs },
    supplied: base.supplied
  };
}

const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

// What TooLargeError advises for a pending run.
const pendingAdvice = (id) => `run ${id} is pending: nothing was recorded or copied yet. For each file above, write a summary file holding the numbers `
  + "you report, inside the work folder, then finish the run with a4e run finish --work-dir <work folder> "
  + `${id} --summary <large file>=<summary file> --method "<how the summary was made>"; a large file is never copied, the record names it by its path, hash and size`;

// runAndRecord({ command: string[], cwd, workDir, id?, role, inputFile?, watch: string[], setupCommand?,
// environmentPath?, lockFile?, tools?, exec?, now?, checks?, safety?, onNote?, platform? }) -> { record, unexpected,
// notes }: the record written, the files changed outside the watch paths ("/"-separated, relative to the project;
// never copied), and notes for the person (no run input read, no lock file, code that will not be rebuildable,
// untracked files left out by name). Each note is also passed to `onNote` as soon as it is known, before the command
// starts when it can be. `lockFile` names the environment's lock file (--lock); `tools` is [{ name, version }]
// (--tool). An output too large to copy leaves the run pending and throws TooLargeError with `pending` (the run id).
// `now` is a clock function; `checks` is the plugin's bundle and `safety` the standard's safety configuration (both
// loaded when not given); `platform` (tests) is the system the program lookup and the home-folder check follow; `home`
// (tests) is the home folder whose path neither the command, the setup command, the tools, the run input's values, the
// code state nor an output may hold and the runtime writes as ~, and `lock` (tests) the write lock's
// { waitMs, staleMs, now }.
export async function runAndRecord({
  command, cwd = process.cwd(), workDir, id, role, inputFile, watch, setupCommand, environmentPath, lockFile, tools,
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

  const plan = prepareRun({ command, cwd, workDir, id, role, inputFile, watch, setupCommand, environmentPath, lockFile, tools, checks, safety, note, home, platform });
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

  const { outputs, large, unexpected, watchList } = await collectRun(plan, before, exitCode, context);
  const base = (runId) => ({
    id: runId,
    recorded: "live",
    role: plan.role,
    ...(plan.experimentPlan ? { experiment_plan: plan.experimentPlan } : {}),
    observed: {
      command: plan.quoted, runtime: before.runtime, platform: before.platform, ...(before.environment ? { environment: before.environment } : {}),
      started: started.toISOString(), ended: ended.toISOString(), exit_code: exitCode
    },
    supplied: plan.supplied
  });
  // Another run may have recorded this id while this one ran: without --id another is chosen; with it, the run is
  // refused and says where its outputs are.
  const nextId = plan.autoId ? () => nextRunId(plan.workDir, plan.role) : undefined;
  const whenTaken = (taken) => new RunExistsError(`run ${shown(taken, safety)} was recorded by another a4e command while this one ran, so this run was not recorded; `
    + `its outputs are still where the command wrote them (${watchList}) and nothing was copied; run again with another --id`);

  if (large.length) {
    const pending = writePending({
      workDir: plan.workDir, id: plan.runId, nextId, whenTaken, safety, lock,
      makePending: (runId) => ({
        schema: PENDING_SCHEMA,
        id: runId,
        // The project, relative to the work folder: the pending record names no absolute local path.
        root: relative(plan.workDir, plan.root).split(sep).join("/") || ".",
        record: base(runId),
        code: before.code,
        outputs: outputs.map((o) => ({ path: o.rel, sha256: checks.hashFile(o.abs) })),
        large: large.map((o) => ({ path: o.rel, sha256: checks.hashFile(o.abs), size: statSync(o.abs).size }))
      })
    });
    throw Object.assign(new TooLargeError(large.map((o) => o.problem), pendingAdvice(pending)), { pending });
  }

  const record = writeRun({
    workDir: plan.workDir, id: plan.runId, checks, safety, lock, nextId, whenTaken,
    files: outputs.map((o) => ({ path: o.rel, bytes: o.bytes })),
    code: { patch: before.code.patch, untracked: before.code.copies },
    makeRecord: (copies, runId, saved) => liveRecord(base(runId), codeRecord(before.code, runId, saved, checks),
      copies.map((c) => ({ path: `results/${runId}/${c.path}`, sha256: checks.hashFile(c.abs) })))
  });
  return { record, unexpected, notes };
}

// ---- finish a pending run (N53) ----------------------------------------------------------------------------------

// The pending record of run `id` in the work folder, or a RecordError when there is none.
function readPending(workDir, id, checks, safety) {
  checkRunId(id, checks, safety);
  const file = pendingFile(workDir, id);
  let pending;
  try {
    pending = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    if (err?.code === "ENOENT") {
      throw new RecordError(`there is no pending run ${id} in this work folder (${PENDING_DIR}/${id}.json); a4e run finish records a run that a4e run left pending because an output was too large to copy`);
    }
    throw new RecordError(`the pending run ${id} (${PENDING_DIR}/${id}.json) cannot be read as JSON; run the command again with a4e run`);
  }
  if (pending?.schema !== PENDING_SCHEMA || pending.id !== id || !Array.isArray(pending.large) || !Array.isArray(pending.outputs) || typeof pending.root !== "string") {
    throw new RecordError(`${PENDING_DIR}/${id}.json is not a pending run a4e run wrote (schema: ${PENDING_SCHEMA}); run the command again with a4e run`);
  }
  return pending;
}

// finishRun({ workDir, id, summaries: [{ original, summary }], method, cwd?, checks?, safety?, home?, platform?, lock? })
// -> the record written. Records the run `a4e run` left pending (N53): each large output's summary is checked, scanned
// and copied as an output beside where the original would have been (results/<id>/<original's folder>/<summary's
// name>), with derived_from naming the original's path, hash and size (taken right after the run) and `method`; the
// original is never copied. The other outputs are copied as the run left them (a change since refuses), and the code
// state as observed before the run. Paths are read from `cwd`; every summary must be inside the work folder. The
// pending record is removed once the run is written.
export async function finishRun({
  workDir, id, summaries, method, cwd = process.cwd(), checks, safety, home = homedir(), platform = process.platform, lock
}) {
  if (checks === undefined) checks = await loadChecks();
  if (safety === undefined) safety = (await loadPluginStandard()).safety;
  const context = { checks, safety, home, platform };
  workDir = resolve(workDir);
  const pending = readPending(workDir, id, checks, safety);
  if (typeof method !== "string" || method.trim() === "") throw new RecordError("--method is required: say how each summary was made from its original (the command or the procedure)");
  const methodHits = [...scanValue(checks, safety, "the method", method),
    ...(holdsHome(method, home, platform) ? [{ path: "the method", kind: HOME_KIND, line: null }] : [])];
  if (methodHits.length) throw new SafetyError(methodHits);
  const root = resolve(workDir, pending.root);
  const largeList = pending.large.map((l) => shown(l.path, safety)).join(", ");

  // Each summary names one large output, read from the current folder; every large output needs one.
  if (!Array.isArray(summaries) || summaries.length === 0) throw new RecordError(`give a summary of each large output with --summary <large file>=<summary file>: ${largeList}`);
  const planned = [];
  for (const { original, summary } of summaries) {
    const rel = inside(root, resolve(cwd, original));
    const large = pending.large.find((l) => l.path === rel);
    if (large === undefined) throw new RecordError(`${shown(original, safety)} is not one of the outputs run ${id} left too large to copy (${largeList})`);
    if (planned.some((p) => p.large === large)) throw new RecordError(`${shown(large.path, safety)} is given more than one summary; give each large output one`);
    const abs = resolve(cwd, summary);
    if (inside(workDir, abs) === null) {
      throw new RecordError(`the summary ${shown(summary, safety)} must be inside the work folder: write it there (anywhere but evidence/results/) and finish the run again`);
    }
    if (!isFile(abs)) throw new RecordError(`the summary ${shown(summary, safety)} is not a file`);
    const name = basename(abs);
    try {
      checkName(name, safety);
    } catch {
      throw new RecordError(`the summary ${shown(summary, safety)} has a name Windows cannot hold; give it another name`);
    }
    const folder = posix.dirname(large.path);
    planned.push({ large, abs, rel: folder === "." ? name : `${folder}/${name}` });
  }
  const missing = pending.large.filter((l) => !planned.some((p) => p.large === l));
  if (missing.length) throw new RecordError(`give a summary of each large output with --summary <large file>=<summary file>; missing: ${missing.map((l) => shown(l.path, safety)).join(", ")}`);
  const clash = caseCollision([...pending.outputs.map((o) => o.path), ...planned.map((p) => p.rel)]);
  if (clash) throw new RecordError(`the summary would be recorded as ${shown(clash[1], safety)}, which another output of the run already is (${shown(clash[0], safety)}); give the summary another name`);

  // The originals and the other outputs must be as the run left them.
  const changed = (path, why) => Object.assign(new RecordError(`not recorded: ${shown(path, safety)} ${why} since the run, so it is not the file the run wrote; `
    + "run the command again with a4e run; the pending run is kept"), { refusal: true });
  for (const { large } of planned) {
    const abs = join(root, ...large.path.split("/"));
    if (!isFile(abs)) throw changed(large.path, "is gone");
    if (statSync(abs).size !== large.size || checks.hashFile(abs) !== large.sha256) throw changed(large.path, "changed");
  }
  const outputs = pending.outputs.map((o) => {
    const abs = join(root, ...o.path.split("/"));
    if (!isFile(abs)) throw changed(o.path, "is gone");
    if (checks.hashFile(abs) !== o.sha256) throw changed(o.path, "changed");
    return { abs, rel: o.path, bytes: readCapped(abs, checks.MAX_FILE_BYTES) };
  });
  // Sizes, then the scan, of the summaries and (again) of the outputs.
  const synthetic = pending.record?.supplied?.synthetic !== undefined;
  const tooLarge = planned.map((p) => sizeProblem(checks, shown(p.rel, safety), basename(p.abs), statSync(p.abs).size, synthetic)).filter(Boolean);
  if (tooLarge.length) throw new TooLargeError(tooLarge, "a summary must itself fit: make it smaller (the numbers you report, not the data) and finish the run again; nothing was copied");
  for (const p of planned) p.bytes = readCapped(p.abs, checks.MAX_FILE_BYTES);
  const grown = [...planned, ...outputs].map((o) => sizeProblem(checks, shown(o.rel, safety), basename(o.abs), o.bytes.length, synthetic)).filter(Boolean);
  if (grown.length) throw new TooLargeError(grown, "a file grew while it was read; finish the run again; nothing was copied");
  const hits = [...planned.map((p) => ({ ...p, label: `the summary ${shown(p.rel, safety)}` })), ...outputs.map((o) => ({ ...o, label: shown(o.rel, safety) }))]
    .flatMap((o) => outputHits(o, o.label, context));
  if (hits.length) throw new SafetyError(hits);

  // The code state was scanned before the run; the pending file sits in the work folder and could have been edited
  // since, so its patch and untracked texts are scanned again before they are saved.
  const code = pending.code;
  const codeTexts = [
    ...(code?.patch === undefined ? [] : [{ label: `the patch in ${PENDING_DIR}/${id}.json`, text: code.patch }]),
    ...(code?.copies ?? []).map((c) => ({ label: `the untracked ${shown(String(c?.path), safety)} in ${PENDING_DIR}/${id}.json`, text: c?.text }))
  ];
  if (code === null || typeof code !== "object" || codeTexts.some((t) => typeof t.text !== "string")) {
    throw new RecordError(`${PENDING_DIR}/${id}.json is not a pending run a4e run wrote (its code state is malformed); run the command again with a4e run`);
  }
  const codeHits = codeTexts.flatMap((t) => [
    ...checks.scanText(t.text, safety).map((h) => ({ path: t.label, kind: h.kind, line: h.line })),
    ...homeLines(t.text, home, platform).map((line) => ({ path: t.label, kind: HOME_KIND, line }))
  ]);
  if (codeHits.length) throw new SafetyError(codeHits);
  return writeRun({
    workDir, id, own: id, checks, safety, lock,
    files: [...outputs.map((o) => ({ path: o.rel, bytes: o.bytes })), ...planned.map((p) => ({ path: p.rel, bytes: p.bytes }))],
    code: { patch: code.patch, untracked: code.copies },
    makeRecord: (copies, runId, saved) => {
      const derived = new Map(planned.map((p) => [p.rel, { path: p.large.path, sha256: p.large.sha256, size: p.large.size, method }]));
      const recorded = copies.map((c) => ({
        path: `results/${runId}/${c.path}`, sha256: checks.hashFile(c.abs), ...(derived.has(c.path) ? { derived_from: derived.get(c.path) } : {})
      })).sort(byPath);
      return liveRecord({ ...pending.record, id: runId }, codeRecord(code, runId, saved, checks), recorded);
    }
  });
}
