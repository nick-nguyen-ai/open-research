// The live run wrapper (spec 5.4 and 7.4 "Run and record"; B04, M41, M42, N12, N13, N36, N51, N52, N55, m07): runs one
// command and writes a run record (recorded: live) of what was observed, with what the author supplied in the run
// input file (a4e-run.yaml, schema a4e/run-input@1) kept apart under `supplied`.
//
// Before the command runs, everything that can refuse the run is checked, so a long run is never lost to a mistake
// found afterwards: the role, the run id (claimed as record mode claims it, N51), the run input (scanned as text,
// then parsed and validated), the experiment plan (hashed now, N13), the command, setup command and environment
// path (scanned, since they go into the record) and the watch paths (inside the folder the command runs in). Then
// the code version (git, run guarded: lib/git.mjs), the runtime, the lock file, and a snapshot of every file under
// the watch paths (hashed) and of every other file under the working folder (size and modification time).
//
// The command runs with no shell and inherited standard input and output, so the person sees it and can answer it.
// Its outputs are the files under the watch paths that are new, or that it wrote (a changed hash or modification
// time; a file it left alone is never attributed to it). Files changed elsewhere under the working folder are
// returned as `unexpected`, never copied. Each output is size-checked, read once, scanned, and those same bytes are
// copied to evidence/results/<id>/<path relative to the working folder> through a staging folder (record mode's
// writeRun). A failing command still gets a record, with its exit code and whatever it wrote (B04). In this version
// a dirty tree is recorded as unrebuildable, and an output too large to copy refuses the record (Task 60 adds the
// patch and the summary path).
//
// No message quotes anything the person gave (a path, a key, a name) before the scan has passed it (shown).
import { spawn } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { constants as osConstants } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { defaultExec, loadChecks, loadPluginStandard } from "./config.mjs";
import { guardedGit, isOwnershipRefusal } from "./git.mjs";
import {
  RecordError, SafetyError, TooLargeError, checkName, claimRunId, readCapped, scanOutput, scanValue, sizeProblem, usedRunIds, writeRun
} from "./record.mjs";
import { shown } from "./work.mjs";

export const ROLES = ["baseline", "treatment", "other"];
export const RUN_INPUT = "a4e-run.yaml";
export const RUN_INPUT_SCHEMA = "a4e/run-input@1";
export const RUN_INPUT_MAX_BYTES = 1024 * 1024;
// The lock files a live run records, the first found in the working folder (N55).
export const LOCK_FILES = ["package-lock.json", "uv.lock", "poetry.lock", "requirements.txt"];
export const DIRTY_UNREBUILDABLE = "dirty-tree capture is not available in this version";
// A version probe, or a git call, that takes longer than this is given up (git status reads the whole tree).
const PROBE_TIMEOUT_MS = 10_000;
const GIT_TIMEOUT_MS = 60_000;
// Past this many files outside the watch paths, the working folder is not checked for unexpected changes.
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

// A remote address without the user name and password an https address may carry.
function withoutCredentials(url) {
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) {
      parsed.username = "";
      parsed.password = "";
      return parsed.toString();
    }
  } catch {
    // an scp-style address (git@host:owner/repo.git) is not a URL and carries no password
  }
  return url;
}

const realOrSelf = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

// The code version (observed.code): the origin's address (else the working folder), HEAD, and whether any file
// outside the watch paths and the work folder differs from it, untracked files included. Outside a repository, in
// one with no commit, or where git cannot tell, the code cannot be rebuilt from a commit, and the record says so.
async function codeOf({ cwd, watchRel, workDir, exec }) {
  const git = guardedGit((cmd, args, options) => exec(cmd, args, { ...options, timeout: GIT_TIMEOUT_MS }), cwd);
  let top;
  try {
    top = (await git(["rev-parse", "--show-toplevel"])).trim();
  } catch (err) {
    const why = isOwnershipRefusal(err?.stderr)
      ? "git refused to read the repository the command ran in (another user owns it), so no commit is known to hold its code"
      : "the command did not run in a git repository, so no commit holds its code";
    return { repository: cwd, commit: "none", dirty: true, unrebuildable: why };
  }
  let repository = cwd;
  try {
    const url = (await git(["remote", "get-url", "origin"])).trim();
    if (url) repository = withoutCredentials(url);
  } catch {
    // no origin: the working folder names the code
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
  const cwdFromTop = inside(realOrSelf(resolve(top)), realOrSelf(cwd));
  const excluded = [];
  if (cwdFromTop !== null) {
    for (const rel of watchRel) {
      const fromTop = [cwdFromTop, rel].filter(Boolean).join("/");
      if (fromTop) excluded.push(`:(top,exclude,literal)${fromTop}`);
    }
  }
  const work = inside(realOrSelf(resolve(top)), realOrSelf(workDir));
  if (work) excluded.push(`:(top,exclude,literal)${work}`);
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

// The runtime (observed.runtime): "python <version>" or "node <version>" when the command's program is one of
// them, else the first line `<program> --version` prints, else "unknown". A program named by a path that is not
// python or node (./run.sh) is not asked, since asking would run the script a second time.
async function runtimeOf(program, cwd, exec) {
  const name = program.split(/[\\/]/).pop();
  const kind = PYTHON.test(name) ? "python" : NODE.test(name) ? "node" : null;
  if (kind === null && /[\\/]/.test(program)) return "unknown";
  let printed;
  try {
    printed = await exec(program, ["--version"], { cwd, timeout: PROBE_TIMEOUT_MS, input: "", windowsHide: true });
  } catch {
    return "unknown";
  }
  const line = `${printed?.stdout ?? ""}\n${printed?.stderr ?? ""}`.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  if (!line) return "unknown";
  const version = kind === "python" ? /^python\s+(\S+)/i.exec(line)?.[1] : kind === "node" ? /^v?(\d+\.\d+\.\d+\S*)/.exec(line)?.[1] : undefined;
  return (version ? `${kind} ${version}` : line).slice(0, RUNTIME_MAX);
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

// runAndRecord({ command: string[], cwd, workDir, id?, role, inputFile?, watch: string[], setupCommand?,
// environmentPath?, exec?, now?, checks?, safety? }) -> { record, unexpected, notes }: the record written,
// the files changed outside the watch paths ("/"-separated, relative to cwd; never copied), and notes for the
// person (no run input read, an environment that could not be recorded). `now` is a clock function; `checks` is the
// plugin's bundle and `safety` the standard's safety configuration (both loaded when not given).
export async function runAndRecord({
  command, cwd = process.cwd(), workDir, id, role, inputFile, watch, setupCommand, environmentPath,
  exec = runExec, now = () => new Date(), checks, safety
}) {
  if (checks === undefined) checks = await loadChecks();
  if (safety === undefined) safety = (await loadPluginStandard()).safety;
  const notes = [];

  // The request itself.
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

  // The run id (N51).
  const runId = id ?? nextRunId(workDir, role);
  const manifest = claimRunId(workDir, runId, checks, safety);

  // The run input (N13).
  const inputPath = inputFile === undefined ? join(cwd, RUN_INPUT) : resolve(cwd, inputFile);
  const inputLabel = shown(inside(cwd, inputPath) ?? inputPath, safety);
  let input = { schema: RUN_INPUT_SCHEMA };
  if (existsSync(inputPath)) input = readRunInput(inputPath, inputLabel, checks, safety);
  else if (inputFile !== undefined) throw new RecordError(`the run input ${inputLabel} does not exist`);
  else notes.push(`no run input was read (${RUN_INPUT} is not in the folder the command ran in), so the record supplies nothing; write one with schema: ${RUN_INPUT_SCHEMA} to declare models, seeds, environment_clean and the rest`);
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

  // The watch paths, inside the working folder (outputs keep their path relative to it).
  const watched = watch.map((w) => {
    const abs = resolve(cwd, w);
    const rel = inside(cwd, abs);
    if (rel === null) throw new RecordError(`the watch path ${shown(w, safety)} is outside the folder the command runs in; watch a path inside it, where the command writes its results`);
    return { abs, rel };
  });
  const isWatched = (abs) => watched.some((w) => abs === w.abs || inside(w.abs, abs) !== null);

  // What can be observed before the run.
  const code = await codeOf({ cwd, watchRel: watched.map((w) => w.rel), workDir, exec });
  const runtime = await runtimeOf(command[0], cwd, exec);
  let environment;
  if (setupCommand !== undefined) {
    const lock = LOCK_FILES.find((name) => statSync(join(cwd, name), { throwIfNoEntry: false })?.isFile());
    if (lock === undefined) {
      notes.push(`the environment was not recorded: no lock file (${LOCK_FILES.join(", ")}) is in the folder the command ran in`);
    } else {
      environment = { setup_command: setupCommand, path: environmentPath, lockfile: { path: lock, sha256: checks.hashFile(join(cwd, lock)) } };
    }
  }
  // The observed values read from git and the runtime go into the record too: a hit refuses the run now, so the
  // scan of the record after the run can only be tripped by what the run wrote.
  const observedHits = scanValue(checks, safety, "the code version and runtime", { code, runtime });
  if (observedHits.length) throw new SafetyError(observedHits);

  const watchedBefore = new Map();
  for (const w of watched) walk(w.abs, (abs, info) => watchedBefore.set(abs, { size: info.size, mtimeMs: info.mtimeMs, sha256: checks.hashFile(abs) }));
  const outsideState = () => {
    const files = new Map();
    const whole = walk(cwd, (abs, info) => files.set(abs, { size: info.size, mtimeMs: info.mtimeMs }), { skip: isWatched, limit: MAX_OUTSIDE_FILES });
    return whole ? files : null;
  };
  const outsideBefore = outsideState();

  // The run.
  const started = now();
  let ended;
  let exitCode;
  try {
    exitCode = exitCodeOf(await exec(command[0], command.slice(1), { cwd, stdio: "inherit", shell: false }));
  } catch (err) {
    const why = typeof err?.code === "string" ? err.code : "it failed to start";
    throw new RecordError(`the command could not be started (${why}): check that the program is installed and on the PATH; on Windows a .cmd or .bat program needs its shell (cmd /c ...), since a4e run uses none; nothing was recorded`);
  } finally {
    ended = now();
  }

  // What it wrote, before anything is written to the work folder.
  const written = new Map();
  for (const w of watched) {
    walk(w.abs, (abs, info) => {
      if (written.has(abs)) return; // overlapping watch paths
      const before = watchedBefore.get(abs);
      if (before === undefined || before.size !== info.size || before.mtimeMs !== info.mtimeMs || before.sha256 !== checks.hashFile(abs)) {
        written.set(abs, { rel: inside(cwd, abs), size: info.size });
      }
    });
  }
  const outputs = [...written.entries()].map(([abs, o]) => ({ abs, ...o })).sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const unexpected = [];
  const outsideAfter = outsideBefore === null ? null : outsideState();
  if (outsideBefore === null || outsideAfter === null) {
    notes.push(`the folder the command ran in holds more than ${MAX_OUTSIDE_FILES} files outside the watch paths, so it was not checked for files changed outside them`);
  } else {
    for (const [abs, after] of outsideAfter) {
      const before = outsideBefore.get(abs);
      if (before === undefined || before.size !== after.size || before.mtimeMs !== after.mtimeMs) unexpected.push(inside(cwd, abs));
    }
    unexpected.sort();
  }

  const watchList = watched.map((w) => shown(w.rel || ".", safety)).join(", ");
  if (exitCode === 0 && outputs.length === 0) {
    const err = new RecordError(`not recorded: the command exited with code 0 but wrote no file under the watch paths (${watchList}); `
      + "a successful run lists at least one output, so watch the paths it writes its results to and run again");
    err.refusal = true;
    throw err;
  }

  // Each output's path must be one every system can hold and unique ignoring case.
  const seen = new Map();
  for (const o of outputs) {
    for (const segment of o.rel.split("/")) {
      try {
        checkName(segment, safety);
      } catch {
        throw new RecordError(`the output ${shown(o.rel, safety)} has a name Windows cannot hold (< > : " | ? *, a control character, a final dot or space, or a device name such as nul); have the command write another name and run again`);
      }
    }
    const folded = o.rel.toLowerCase();
    if (seen.has(folded)) {
      const err = new RecordError(`not recorded: the outputs ${shown(seen.get(folded), safety)} and ${shown(o.rel, safety)} differ only in case, so they would be one file on Windows and macOS; have the command write distinct names and run again; nothing was copied`);
      err.refusal = true;
      throw err;
    }
    seen.set(folded, o.rel);
  }

  // Sizes, by stat and again on the bytes read; then the scan of those bytes.
  const synthetic = supplied.synthetic !== undefined;
  const tooLarge = outputs.map((o) => sizeProblem(checks, shown(o.rel, safety), basename(o.abs), o.size, synthetic)).filter(Boolean);
  if (tooLarge.length) throw new TooLargeError(tooLarge, TOO_LARGE_ADVICE);
  for (const o of outputs) o.bytes = readCapped(o.abs, checks.MAX_FILE_BYTES);
  const grown = outputs.map((o) => sizeProblem(checks, shown(o.rel, safety), basename(o.abs), o.bytes.length, synthetic)).filter(Boolean);
  if (grown.length) throw new TooLargeError(grown, TOO_LARGE_ADVICE);
  const outputHits = outputs.flatMap((o) => scanOutput(o.bytes, basename(o.abs), shown(o.rel, safety), checks, safety));
  if (outputHits.length) throw new SafetyError(outputHits);

  const record = writeRun({
    workDir, id: runId, manifest, checks, safety,
    files: outputs.map((o) => ({ path: o.rel, bytes: o.bytes })),
    makeRecord: (copies) => ({
      id: runId,
      recorded: "live",
      role,
      ...(experimentPlan ? { experiment_plan: experimentPlan } : {}),
      observed: {
        command: quoted,
        code,
        runtime,
        ...(environment ? { environment } : {}),
        started: started.toISOString(),
        ended: ended.toISOString(),
        exit_code: exitCode,
        outputs: copies.map((c) => ({ path: `results/${runId}/${c.path}`, sha256: checks.hashFile(c.abs) }))
      },
      supplied
    })
  });
  return { record, unexpected, notes };
}
