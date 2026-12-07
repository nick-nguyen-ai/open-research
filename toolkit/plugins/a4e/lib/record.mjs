// Record mode (spec 5.4 "After the fact", N50, N51, N53): a run record for work done before the plugin was used,
// built from result files that already exist. The record's `observed` part holds only what is observed now (the
// outputs' hashes and recorded_at); everything else is the author's statement, kept under `supplied` exactly as
// given (`role` sits at the top level, as in every run record). A field that was not given is left out, never
// filled in.
//
// Order: the run id is checked and refused if it exists (a record, a results folder or an entry in a4e.yaml)
// before any output is read; then the run input, which is also scanned; then the outputs' names and sizes (by
// stat). Each output is then read into memory (at most 5 MB, so its length is checked again) and scanned there.
// Only when every output and the whole record have passed the scan is anything written under the work folder:
// the outputs go into a staging folder in evidence/results/, which is renamed to evidence/results/<id>/, the record
// goes to evidence/runs/<id>.yaml through a renamed temporary file, and the run id goes into a4e.yaml. A thrown
// error removes what this call created. A process killed part way (Ctrl-C) can leave a staging folder or a
// temporary record, which hold only scanned bytes; the next record in the same work folder removes them (see
// removeLeftovers).
//
// The live run wrapper (lib/run.mjs) shares the run id check (claimRunId), the size limits, the scan of an output
// and the write path (writeRun), which also saves a live run's code state (a patch in evidence/runs/<id>.patch and
// untracked files in evidence/code/untracked/<id>/), and a run left pending by a large output (writePending).
//
// No message quotes anything the person gave (an id, a key, a name, a path) before the scan has passed it (shown).
import { randomBytes } from "node:crypto";
import { checkFolderWay, checkWritable, makeFolder } from "./contained.mjs";
import { closeSync, existsSync, lstatSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { HOME_KIND, valueHoldsHome } from "./home.mjs";
import { isWindowsDeviceName, readWork, shown, updateWork, yamlText } from "./work.mjs";

// A run-record problem the person can fix (a malformed request or input): the a4e command exits 2. A refusal of a
// well-formed request (`refusal` true) exits 1.
export class RecordError extends Error {}

// The run id is already used in this work folder (N51).
export class RunExistsError extends RecordError {
  refusal = true;
}

// The safety scan found something in an output or in the run input. `hits` is [{ path, kind, line }], `line` null
// when there is no line of a file to name; never the matched text. Nothing was written.
export class SafetyError extends RecordError {
  refusal = true;
  constructor(hits) {
    const home = hits.some((h) => h.kind === HOME_KIND)
      ? "the path of your home folder names you: have the command print paths relative to the folder it runs in (an error message often holds one), or give such a path relative to that folder; "
      : "";
    super(`not recorded, the safety scan found:\n${hits.map((h) => `  ${h.path}: ${h.kind}${h.line == null ? "" : ` on line ${h.line}`}`).join("\n")}\n`
      + `${home}remove the value (and revoke it, if it is a real secret), then record again; nothing was copied`);
    this.hits = hits;
  }
}

// An output too large to copy. `files` is [{ path, size, limit }]. Nothing was written. `advice` says what to do
// instead; the default is record mode's.
export class TooLargeError extends RecordError {
  refusal = true;
  constructor(problems, advice = "write a summary file holding the numbers you report and record it instead, naming the original and how the "
      + "summary was made (a4e record --derived-from <summary>=<original> --method <text>); nothing was copied") {
    super(`not recorded:\n${problems.map((p) => `  ${p.path}: ${p.reason}`).join("\n")}\n${advice}`);
    this.files = problems.map(({ path, size, limit }) => ({ path, size, limit }));
  }
}

const REQUIRED = ["command", "exit_code", "role"];
// The fields the literal `unknown` may stand for (N50). The schema would take "unknown" as text elsewhere too
// (hardware, models), but that would read as a value, so the library refuses it there.
const UNKNOWN_ALLOWED = ["command", "exit_code", "code", "runtime", "started", "ended"];
const RUN_ID = /^[a-z0-9][a-z0-9-]*$/;
// A staging folder or temporary record older than this belongs to no running record.
const LEFTOVER_AGE_MS = 60 * 60 * 1000;
// In an image, only runs of at least this many printable ASCII characters are scanned (see scanOutput).
const IMAGE_TEXT_RUN = 20;

const extension = (name) => (/\.[^.]+$/.exec(name)?.[0] ?? "").toLowerCase();
const IMAGE_TYPE = { ".png": "PNG", ".jpg": "JPEG", ".jpeg": "JPEG", ".gif": "GIF", ".webp": "WebP" };

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

// The run input's keys: `role` and the after-the-fact `supplied` fields of the run-record schema.
const inputKeys = (checks) => ["role", ...Object.keys(checks.getValidator("run-record").schema.definitions.afterSupplied.properties)];

// A plain file name that every system can hold: no folder part, nothing that could leave the results folder, and
// nothing Windows refuses (the characters < > : " / \ | ? *, a control character, a final dot or space, or a device
// name such as nul or com1), since a contribution must check out on Windows too.
export function checkName(name, safety) {
  if (typeof name !== "string" || name === "" || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /[. ]$/.test(name) || isWindowsDeviceName(name)) {
    throw new RecordError(`"${shown(name, safety)}" is not a file name an output can be given: use a plain name without a folder, `
      + "without < > : \" / \\ | ? * or a control character, not ending in a dot or a space, and not a device name such as nul");
  }
}

// True when `path` is a relative, "/"-separated path that stays below the folder it is joined to: no empty, "." or
// ".." segment, no "\", and every segment a name checkName accepts.
export function isPlainRelPath(path, safety) {
  if (typeof path !== "string" || path === "" || path.includes("\\")) return false;
  return path.split("/").every((segment) => {
    if (segment === "" || segment === "." || segment === "..") return false;
    try {
      checkName(segment, safety);
      return true;
    } catch {
      return false;
    }
  });
}

// The project the work folder belongs to, when it sits at <project>/.a4e/work/<id>; otherwise null.
export function projectOf(workDir) {
  const work = dirname(resolve(workDir));
  return basename(work) === "work" && basename(dirname(work)) === ".a4e" ? dirname(dirname(work)) : null;
}

// How the original of a summary is named in the record: its path relative to the project with forward slashes
// when it lies inside the project, else its file name. Never an absolute path, which would name the author's
// own folders.
function originalPath(workDir, abs) {
  const project = projectOf(workDir);
  if (project !== null) {
    const rel = relative(project, abs);
    if (rel !== "" && !rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel)) return rel.split(sep).join("/");
  }
  return basename(abs);
}

// Hits for one value, by label and kind only.
export const scanValue = (checks, safety, label, value) => checks.scanText(typeof value === "string" ? value : yamlText(value), safety)
  .map((h) => ({ path: label, kind: h.kind, line: null }));

// Hits for the home folder's path in one value (every string it holds, keys too), by label only.
const homeHits = (label, value, home, platform) => (valueHoldsHome(value, home, platform) ? [{ path: label, kind: HOME_KIND, line: null }] : []);

function checkInput(input, checks, safety, home, platform) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw new RecordError("the run input must be a mapping of fields (command, exit_code, role, ...)");
  const keys = inputKeys(checks);
  const unknown = Object.keys(input).filter((k) => !keys.includes(k));
  if (unknown.length) {
    throw new RecordError(`the run input has ${unknown.map((k) => `"${shown(k, safety)}"`).join(", ")}, which a run record does not hold; the fields are ${keys.join(", ")}`);
  }
  for (const field of REQUIRED) {
    if (input[field] === undefined || input[field] === null || input[field] === "") {
      throw new RecordError(`the run input has no ${field}; give it${field === "role" ? " (baseline, treatment or other)" : `, or write ${field}: unknown if it cannot be recovered`}`);
    }
  }
  for (const [field, value] of Object.entries(input)) {
    if (value === null || value === "") throw new RecordError(`the run input's ${field} is empty; remove the field, or give it a value`);
    const saysUnknown = value === "unknown" || (Array.isArray(value) && value.includes("unknown"));
    if (saysUnknown && !UNKNOWN_ALLOWED.includes(field)) {
      throw new RecordError(`unknown can be written only for ${UNKNOWN_ALLOWED.join(", ")}; leave ${field} out of the run input if it cannot be recovered`);
    }
  }
  const hits = Object.entries(input).flatMap(([field, value]) => scanValue(checks, safety, `run input field ${field}`, value));
  if (hits.length) throw new SafetyError(hits);
  // Every field goes into the record as given: the home folder's path in one would name the author (ruling N1).
  const inHome = Object.entries(input).flatMap(([field, value]) => homeHits(`run input field ${field}`, value, home, platform));
  if (inHome.length) throw new SafetyError(inHome);
}

// Removes what an interrupted record left: a staging folder (.<id>.partial-<hex>) in evidence/results/ or
// evidence/code/untracked/, a temporary record or patch (<id>.yaml.<hex>.partial, <id>.patch.<hex>.partial) in
// evidence/runs/ and a temporary pending record (<id>.json.<hex>.partial) in .pending/, when it is this run id's (this call owns the id)
// or older than an hour (no record takes that long). A fresh one of another id may be a record still running.
// Only names this module makes match: a run id, the exact suffix, and the right kind of entry (a folder in
// results/, a file in runs/), so a person's ".my notes.partial-..." is never touched. An entry another process
// removes meanwhile is skipped. A folder reached through a link (or a junction) is never swept (Task 61 fix round 4):
// what is removed is always the work folder's own. `readdir` is for tests.
export function removeLeftovers(evidence, id, now, readdir = readdirSync) {
  const workDir = dirname(evidence);
  const sweep = (dir, pattern, wantFolder) => {
    try {
      checkFolderWay({ workDir, root: dir, dir, refuse: (message) => new Error(message) });
    } catch {
      return;
    }
    if (!existsSync(dir)) return;
    for (const name of readdir(dir)) {
      const m = pattern.exec(name);
      if (!m) continue;
      const path = join(dir, name);
      let info;
      try {
        info = lstatSync(path);
      } catch {
        continue; // removed meanwhile
      }
      if (wantFolder ? !info.isDirectory() : !info.isFile()) continue;
      if (m[1] === id || now - info.mtimeMs > LEFTOVER_AGE_MS) rmSync(path, { recursive: true, force: true });
    }
  };
  sweep(join(evidence, "results"), /^\.([a-z0-9][a-z0-9-]*)\.partial-[0-9a-f]{12}$/, true);
  sweep(join(evidence, "code", "untracked"), /^\.([a-z0-9][a-z0-9-]*)\.partial-[0-9a-f]{12}$/, true);
  sweep(join(evidence, "runs"), /^([a-z0-9][a-z0-9-]*)\.(?:yaml|patch)\.[0-9a-f]{12}\.partial$/, false);
  sweep(join(workDir, PENDING_DIR), /^([a-z0-9][a-z0-9-]*)\.json\.[0-9a-f]{12}\.partial$/, false);
}

// The first `cap` + 1 bytes of a file at most: a result longer than `cap` means the file is over the limit.
export function readCapped(abs, cap) {
  const buffer = Buffer.allocUnsafe(cap + 1);
  const fd = openSync(abs, "r");
  try {
    let n = 0;
    for (let got; n < buffer.length && (got = readSync(fd, buffer, n, buffer.length - n, null)) > 0;) n += got;
    return buffer.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}

// Scans one output's bytes as they will be written under `name`. A name of an image type (.png, .jpg, .jpeg,
// .gif, .webp) is taken only for content that starts with that type's signature; anything else is refused, so a
// text file cannot pass as an image. An image's bytes are scanned too: every run of at least IMAGE_TEXT_RUN
// printable ASCII characters (text a file holds after or inside the image data), one run per line, with no line
// number. Scanning an image's compressed data as text would report e-mail addresses that are not there. Every
// other file is scanned as UTF-8 text, with line numbers.
export function scanOutput(bytes, name, label, checks, safety) {
  const type = IMAGE_TYPE[extension(name)];
  if (type !== undefined && !checks.imageHeaderMatches(name.toLowerCase(), bytes)) {
    throw new RecordError(`${label} is not a ${type} image, so it cannot be recorded under a ${extension(name)} name; give it a name that matches its content`);
  }
  const { text, numbered } = outputText(bytes, name);
  return checks.scanText(text, safety).map((h) => ({ path: label, kind: h.kind, line: numbered ? h.line : null }));
}

// The text of an output as the scan reads it (scanOutput): for an image, its runs of printable ASCII characters, one
// per line and not numbered as the file's lines; for any other file, its UTF-8 text, line by line.
export function outputText(bytes, name) {
  if (IMAGE_TYPE[extension(name)] === undefined) return { text: bytes.toString("utf8"), numbered: true };
  const runs = bytes.toString("latin1").match(new RegExp(`[\\x20-\\x7e\\t]{${IMAGE_TEXT_RUN},}`, "g")) ?? [];
  return { text: runs.join("\n"), numbered: false };
}

// The run id names a folder and a file and appears in messages, so it is scanned before any of that and before any
// other check: a flagged id is a refusal (SafetyError, exit 1, the kind only) even when it is also malformed, as in
// work init. The a4e command calls this before its own option checks too.
export function refuseFlaggedRunId(id, checks, safety) {
  if (id === undefined) return;
  const hits = scanValue(checks, safety, "the run id", String(id));
  if (hits.length) throw new SafetyError(hits);
}

const takenError = (id, safety) => new RunExistsError(`run ${shown(id, safety)} already exists in this work folder; run ids are never reused, so choose another id`);

// A live run left pending by an output too large to copy (N53) is held in <work folder>/.pending/<id>.json until
// `a4e run finish` records it; its id is taken meanwhile.
export const PENDING_DIR = ".pending";
export const pendingFile = (workDir, id) => join(workDir, PENDING_DIR, `${id}.json`);

// Checks that `id` is well formed: scanned first, then the pattern, then not a Windows device name.
export function checkRunId(id, checks, safety) {
  refuseFlaggedRunId(id, checks, safety);
  if (typeof id !== "string" || !RUN_ID.test(id)) throw new RecordError(`"${shown(id, safety)}" is not a run id: use lower-case letters, digits and hyphens, starting with a letter or digit`);
  if (isWindowsDeviceName(id)) throw new RecordError(`"${id}" is a Windows device name, which cannot be a file name on Windows; choose another run id`);
}

// Checks that `id` is a run id this work folder can take (N51): well formed (checkRunId) and not used by a record, a
// results folder, a saved patch or untracked copy, a pending run or an entry in a4e.yaml. Returns the work folder's
// manifest.
export function claimRunId(workDir, id, checks, safety) {
  checkRunId(id, checks, safety);
  if (idTaken(workDir, id)) throw takenError(id, safety);
  return readWork(workDir);
}

// The ids a work folder already uses: in a4e.yaml, as records in evidence/runs/, as folders in evidence/results/ and
// as pending runs.
export function usedRunIds(workDir) {
  const evidence = join(workDir, "evidence");
  const names = (dir) => (existsSync(dir) ? readdirSync(dir) : []);
  return new Set([
    ...readWork(workDir).runs,
    ...names(join(evidence, "runs")).filter((n) => n.endsWith(".yaml")).map((n) => n.slice(0, -".yaml".length)),
    ...names(join(evidence, "results")),
    ...names(join(workDir, PENDING_DIR)).filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -".json".length))
  ]);
}

// The size problem of one output (`label` names it in the message, `name` decides whether it is data), or null:
// over 5 MB, or a data file over 200 KB that the run input does not declare synthetic.
export function sizeProblem(checks, label, name, size, synthetic) {
  if (size > checks.MAX_FILE_BYTES) {
    return { path: label, size, limit: checks.MAX_FILE_BYTES, reason: `${size} bytes, over the limit of ${checks.MAX_FILE_BYTES} bytes (5 MB) for an output` };
  }
  if (!synthetic && checks.DATA_EXTENSIONS.includes(extension(name)) && size > checks.DATA_FILE_BYTES) {
    return { path: label, size, limit: checks.DATA_FILE_BYTES,
      reason: `a data file of ${size} bytes, over the limit of ${checks.DATA_FILE_BYTES} bytes (200 KB) for data that is not declared synthetic (synthetic: { generator }) in the run input` };
  }
  return null;
}

// The work folder's write lock: a file created exclusively beside a4e.yaml and held only while a run is written (a
// few milliseconds), so two a4e commands writing to one work folder (a baseline and a treatment run side by side) can
// neither take one run id nor drop each other's entry in a4e.yaml. The lock holds a random token of its holder's. A
// lock is stale when it is older than WRITE_LOCK_STALE_MS (no write takes that long), whoever made it; a waiter waits
// longer than that, so a lock left by a writer that died can never refuse a finished run.
export const WRITE_LOCK = ".a4e-write.lock";
export const WRITE_LOCK_STALE_MS = 20_000;
export const WRITE_LOCK_WAIT_MS = 30_000;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const readText = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

// What a lock put back in place of a set-aside lock that could not be read holds: no holder's token, so no holder
// removes it; it expires by age like any lock.
const PLACEHOLDER_LOCK = "a set-aside lock that could not be read was put back as this placeholder";

// Removes the lock at `lock` only if it still holds `content` (the stale lock a waiter judged), so of two waiters that
// both judged one lock stale only one removes it, and neither removes the lock one of them took meanwhile. The lock is
// renamed aside first (only one waiter's rename succeeds). A lock that turns out to be another one is put back by an
// exclusive create, which works without hard links and never overwrites a lock taken meanwhile; if that fails, the
// set-aside file is left in place, deleted only once it is older than the stale limit (removeStaleAsides). A
// set-aside file that is gone (ENOENT) was swept as an old one, so nothing is put back; one that exists but cannot be
// read now (a sharing violation, say: Stage 2 review T6) may be another waiter's live lock, so a placeholder lock is
// put back, which keeps the writers apart at the cost of a wait. `beforePutBack` and `read` are for tests. Returns
// true if it removed the lock.
export function removeStaleLock(lock, content, { beforePutBack = () => {}, read = (path) => readFileSync(path, "utf8") } = {}) {
  const aside = `${lock}.${randomBytes(6).toString("hex")}.stale`;
  try {
    renameSync(lock, aside);
  } catch {
    return false; // another waiter moved it first, or it was released
  }
  let moved;
  try {
    moved = read(aside);
  } catch (err) {
    if (err?.code === "ENOENT") return false; // swept meanwhile as an old set-aside lock (removeStaleAsides): nothing to put back
    moved = null; // there, but unreadable now
  }
  if (moved === content) {
    rmSync(aside, { force: true });
    return true;
  }
  beforePutBack();
  try {
    writeFileSync(lock, moved ?? PLACEHOLDER_LOCK, { flag: "wx" });
  } catch {
    // another lock was taken meanwhile: the set-aside one stays where it is, and its holder, finding its token gone
    // from the lock, removes nothing when it releases
    return false;
  }
  try {
    rmSync(aside, { force: true });
  } catch {
    // held open, or not a file: left for removeStaleAsides
  }
  return false;
}

// Removes the set-aside locks (<lock>.<12 hex>.stale files) in `workDir` older than `staleMs`: what a put-back that
// failed left (removeStaleLock), which would otherwise stay in the work folder. Renaming keeps a file's modification
// time, so the age is the lock's own; no write takes that long, so no holder still counts on one. An entry another
// process removes meanwhile, or one that cannot be removed now, is skipped: a stray file never costs a run its record.
function removeStaleAsides(workDir, now, staleMs) {
  const pattern = new RegExp(`^${WRITE_LOCK.replaceAll(".", "\\.")}\\.[0-9a-f]{12}\\.stale$`);
  for (const name of readdirSync(workDir)) {
    if (!pattern.test(name)) continue;
    const path = join(workDir, name);
    try {
      const info = lstatSync(path);
      if (info.isFile() && now - info.mtimeMs > staleMs) rmSync(path, { force: true });
    } catch {
      // removed meanwhile, or held open elsewhere: left for a later sweep
    }
  }
}

// Runs fn() holding the lock, after sweeping old set-aside locks. `waitMs`, `staleMs` and `now` (a clock in
// milliseconds) are for tests.
function withWriteLock(workDir, busy, fn, { waitMs = WRITE_LOCK_WAIT_MS, staleMs = WRITE_LOCK_STALE_MS, now = Date.now } = {}) {
  const lock = join(workDir, WRITE_LOCK);
  const mine = randomBytes(16).toString("hex");
  const deadline = now() + waitMs;
  for (;;) {
    try {
      writeFileSync(lock, mine, { flag: "wx" });
      break;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      let age;
      try {
        age = now() - statSync(lock).mtimeMs;
      } catch {
        continue; // released meanwhile
      }
      const content = readText(lock);
      if (content !== null && age > staleMs && removeStaleLock(lock, content)) continue;
      if (now() > deadline) throw busy();
      pause(50);
    }
  }
  try {
    removeStaleAsides(workDir, now(), staleMs);
    return fn();
  } finally {
    // Only this holder's own lock is removed.
    if (readText(lock) === mine) rmSync(lock, { force: true });
  }
}

// True when a record, a results folder, a saved patch or untracked copy, a pending run (other than `own`, the pending
// run being finished) or an entry in a4e.yaml (read now) has the id.
function idTaken(workDir, id, own) {
  const evidence = join(workDir, "evidence");
  return existsSync(join(evidence, "runs", `${id}.yaml`)) || existsSync(join(evidence, "results", id)) || existsSync(join(evidence, "runs", `${id}.patch`))
    || existsSync(join(evidence, "code", "untracked", id)) || (id !== own && existsSync(pendingFile(workDir, id))) || readWork(workDir).runs.includes(id);
}

// Picks the id to write under the lock: `id` when it is free, else `nextId()` (when given), else `whenTaken(id)` is thrown.
function freeId(workDir, id, { nextId, whenTaken, own }) {
  if (!idTaken(workDir, id, own)) return id;
  if (nextId === undefined) throw whenTaken(id);
  const next = nextId();
  if (idTaken(workDir, next, own)) throw whenTaken(next);
  return next;
}

// A write into the work folder that would go through a link (lib/contained.mjs) is refused, exit 1.
const linkRefusal = (message) => Object.assign(new RecordError(message), { refusal: true });

// Checks that the folders a run writes into, and removeLeftovers sweeps, are reached with no link on the way: refused
// with exit 1 otherwise (fix rounds 2 and 4).
function checkSweptFolders(workDir) {
  const evidence = join(workDir, "evidence");
  for (const root of [join(evidence, "results"), join(evidence, "code", "untracked"), join(evidence, "runs"), join(workDir, PENDING_DIR)]) {
    checkFolderWay({ workDir, root, dir: root, refuse: linkRefusal });
  }
}

// Writes `text` to `file` through a renamed temporary file, refusing (whenTaken) if `file` exists by then. Nothing is
// written through a link: the folder is made and checked inside the work folder first.
function placeFile(workDir, file, text, taken) {
  const root = dirname(file);
  makeFolder({ workDir, root, dir: root, refuse: linkRefusal });
  const partial = `${file}.${randomBytes(6).toString("hex")}.partial`;
  checkWritable({ workDir, root, dest: partial, refuse: linkRefusal });
  checkWritable({ workDir, root, dest: file, refuse: linkRefusal });
  writeFileSync(partial, text, { flag: "wx" });
  try {
    if (existsSync(file)) throw taken();
    renameSync(partial, file);
  } finally {
    rmSync(partial, { force: true });
  }
}

const busyError = () => Object.assign(new RecordError("another a4e command has held this work folder's write lock for longer than a write takes, so nothing was written; "
  + `if none is running, remove ${WRITE_LOCK} from the work folder and try again`), { refusal: true });

// Refuses (exit 1) a pending folder reached through a link (fix rounds 4 and 5): checked before anything looks for a
// pending run in it, so the answer is the same whether or not the folder the link leads to holds one.
export function checkPendingWay(workDir) {
  checkFolderWay({ workDir, root: join(workDir, PENDING_DIR), dir: join(workDir, PENDING_DIR), refuse: linkRefusal });
}

// Removes the pending run `id` (.pending/<id>.json, nothing else) under the work folder's write lock, so it cannot
// race a run finish. Returns false when there is none. The id must have passed checkRunId.
export function discardPending(workDir, id, lock) {
  return withWriteLock(workDir, busyError, () => {
    const file = pendingFile(workDir, id);
    // Nothing is removed through a link (fix round 4): a linked .pending/ is refused with exit 1.
    checkPendingWay(workDir);
    if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return false;
    rmSync(file);
    return true;
  }, lock);
}

// Writes a pending run (N53) under the work folder's write lock: the id is checked as writeRun checks it (`nextId`,
// `whenTaken`), then `makePending(id)` is written to .pending/<id>.json, its whole text scanned first as a record's
// is. Returns the id.
export function writePending({ workDir, id, makePending, checks, nextId, whenTaken, safety, lock }) {
  return withWriteLock(workDir, busyError, () => {
    const runId = freeId(workDir, id, { nextId, whenTaken: whenTaken ?? ((taken) => takenError(taken, safety)) });
    // The folders the sweep below reads, and the pending folder written, are checked first (fix round 4): a link on
    // the way is refused with exit 1, before anything is removed or written.
    checkSweptFolders(workDir);
    removeLeftovers(join(workDir, "evidence"), runId, Date.now());
    const text = `${JSON.stringify(makePending(runId), null, 2)}\n`;
    const hits = scanValue(checks, safety, "the pending run", text);
    if (hits.length) throw new SafetyError(hits);
    placeFile(workDir, pendingFile(workDir, runId), text, () => takenError(runId, safety));
    return runId;
  }, lock);
}

// Writes a run whose every part has passed the scan, under the work folder's write lock. The id is checked again
// there, against the folder and a4e.yaml as they are now: when another command took it meanwhile, `nextId()` (when
// given) picks another, else `whenTaken(id)` is thrown (a RunExistsError by default); `own` names the pending run
// this write finishes, whose pending record does not count as taking the id and is removed once the run is written.
// Then `files` ([{ path, bytes }], `path` relative and "/"-separated) go into a staging folder in
// evidence/results/, and `code.untracked` ([{ path, text } or { path, bytes }]) into one in evidence/code/untracked/; `code.patch`
// (text) is written beside the record as evidence/runs/<id>.patch. The record `makeRecord(copies, id, saved)`
// builds from the copies ([{ path, abs }]) and what was saved ({ patch: abs or undefined, untracked: [{ path, abs }] })
// is validated and scanned as written; then the staging folders are renamed to evidence/results/<id>/ and
// evidence/code/untracked/<id>/, the patch and the record are put in place through renamed temporary files, and the
// id is added to a4e.yaml as read under the lock. A thrown error removes what this call created. Returns the record.
// `lock` ({ waitMs, staleMs, now }) is for tests.
export function writeRun({
  workDir, id, files, code = {}, makeRecord, checks, safety, nextId, whenTaken = (taken) => takenError(taken, safety), own, lock
}) {
  return withWriteLock(workDir, busyError, () => {
    const runId = freeId(workDir, id, { nextId, whenTaken, own });
    const evidence = join(workDir, "evidence");
    const resultsDir = join(evidence, "results", runId);
    const untrackedDir = join(evidence, "code", "untracked", runId);
    const recordFile = join(evidence, "runs", `${runId}.yaml`);
    const patchFile = join(evidence, "runs", `${runId}.patch`);
    const untracked = code.untracked ?? [];
    // Nothing is written or removed through a link (lib/contained.mjs): every folder is made, and every file written,
    // only after the way to it from the work folder is checked; a link on the way is refused with exit 1. Each folder
    // the run writes into or sweeps (the pending folder: the pending run this write finishes is removed) is checked
    // first, before the sweep (fix round 4), so a link found late leaves nothing half written or removed.
    const resultsRoot = join(evidence, "results");
    const untrackedRoot = join(evidence, "code", "untracked");
    const runsRoot = join(evidence, "runs");
    checkSweptFolders(workDir);
    removeLeftovers(evidence, runId, Date.now());
    makeFolder({ workDir, root: resultsRoot, dir: resultsRoot, refuse: linkRefusal });
    const hex = () => randomBytes(6).toString("hex");
    const stage = join(evidence, "results", `.${runId}.partial-${hex()}`);
    const untrackedStage = join(evidence, "code", "untracked", `.${runId}.partial-${hex()}`);
    const patchStage = `${patchFile}.${hex()}.partial`;
    const created = [];
    try {
      const stageFiles = (root, dir, list) => {
        makeFolder({ workDir, root, dir, refuse: linkRefusal });
        return list.map((f) => {
          const abs = join(dir, ...f.path.split("/"));
          // A last guard: nothing is ever written outside the staging folder, whatever a path says.
          const rel = relative(dir, abs);
          if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
            throw new RecordError(`the path ${shown(f.path, safety)} would leave the folder it is saved in; nothing was written`);
          }
          makeFolder({ workDir, root: dir, dir: dirname(abs), refuse: linkRefusal });
          checkWritable({ workDir, root: dir, dest: abs, refuse: linkRefusal });
          writeFileSync(abs, f.bytes, { flag: "wx" });
          return { path: f.path, abs };
        });
      };
      const copies = stageFiles(resultsRoot, stage, files);
      const saved = { patch: undefined, untracked: [] };
      if (untracked.length) saved.untracked = stageFiles(untrackedRoot, untrackedStage, untracked.map((u) => ({ path: u.path, bytes: u.bytes ?? Buffer.from(u.text, "utf8") })));
      if (code.patch !== undefined) {
        makeFolder({ workDir, root: runsRoot, dir: runsRoot, refuse: linkRefusal });
        checkWritable({ workDir, root: runsRoot, dest: patchStage, refuse: linkRefusal });
        writeFileSync(patchStage, Buffer.from(code.patch, "utf8"), { flag: "wx" });
        saved.patch = patchStage;
      }
      const record = makeRecord(copies, runId, saved);
      const validate = checks.getValidator("run-record");
      if (!validate(record)) {
        throw new RecordError(`the run record would not be valid: ${(validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ")}`);
      }
      const text = yamlText(record);
      // Every part was scanned before; this is a last check of the text as written, with no line of an unwritten file.
      const recordHits = scanValue(checks, safety, "the run record", text);
      if (recordHits.length) throw new SafetyError(recordHits);

      const taken = () => whenTaken(runId);
      checkWritable({ workDir, root: resultsRoot, dest: resultsDir, refuse: linkRefusal });
      if (untracked.length) checkWritable({ workDir, root: untrackedRoot, dest: untrackedDir, refuse: linkRefusal });
      if (saved.patch !== undefined) checkWritable({ workDir, root: runsRoot, dest: patchFile, refuse: linkRefusal });
      renameSync(stage, resultsDir);
      created.push(resultsDir);
      if (untracked.length) {
        renameSync(untrackedStage, untrackedDir);
        created.push(untrackedDir);
      }
      if (saved.patch !== undefined) {
        if (existsSync(patchFile)) throw taken();
        renameSync(patchStage, patchFile);
        created.push(patchFile);
      }
      placeFile(workDir, recordFile, text, taken);
      try {
        updateWork(workDir, { runs: [...readWork(workDir).runs, runId] });
      } catch (err) {
        rmSync(recordFile, { force: true });
        throw err;
      }
      if (own !== undefined) rmSync(pendingFile(workDir, own), { force: true });
      return record;
    } catch (err) {
      for (const path of [stage, untrackedStage, patchStage]) rmSync(path, { recursive: true, force: true });
      if (!existsSync(recordFile)) for (const path of created) rmSync(path, { recursive: true, force: true });
      throw err;
    }
  }, lock);
}

// recordAfterTheFact({ workDir, id, input, outputs: [{ from, name?, derivedFrom?: { from, method } }], checks,
// safety?, now?, home?, platform? }) -> the run record written. `checks` is the plugin's bundle; `safety` is the
// standard's safety configuration (its restricted-data markers), so the scan here finds what C-S7 would. `home` and
// `platform` (tests) are the home folder whose path no field of the run input and no method may hold, and the system
// its forms follow. The outputs' content is not checked for that path (only a live run's is).
export async function recordAfterTheFact({ workDir, id, input, outputs, checks, safety, now = new Date(), home = homedir(), platform = process.platform }) {
  claimRunId(workDir, id, checks, safety);

  checkInput(input, checks, safety, home, platform);
  const synthetic = input.synthetic !== undefined;
  if (!Array.isArray(outputs)) throw new RecordError("outputs must be a list");
  if (outputs.length === 0 && input.exit_code === 0) throw new RecordError("a run with exit code 0 needs at least one output; name the files it wrote");

  const planned = [];
  const names = new Set();
  for (const [i, output] of outputs.entries()) {
    const abs = resolve(String(output?.from ?? ""));
    const label = shown(output?.from, safety);
    if (!isFile(abs)) throw new RecordError(`output ${i + 1}: ${shown(abs, safety)} is not a file`);
    const name = output.name ?? basename(abs);
    checkName(name, safety);
    const nameHits = scanValue(checks, safety, `the name of output ${i + 1}`, name);
    if (nameHits.length) throw new SafetyError(nameHits);
    if (names.has(name.toLowerCase())) throw new RecordError(`the output name ${name} is given more than once; each output of a run needs its own name (give one another name)`);
    names.add(name.toLowerCase());
    let derived;
    if (output.derivedFrom !== undefined) {
      const original = resolve(String(output.derivedFrom?.from ?? ""));
      if (!isFile(original)) throw new RecordError(`the original of output ${i + 1}, ${shown(original, safety)}, is not a file`);
      const method = output.derivedFrom.method;
      if (typeof method !== "string" || method.trim() === "") throw new RecordError(`the summary ${label} needs the method that produced it from its original`);
      derived = { abs: original, method, path: originalPath(workDir, original) };
      const hits = [...scanValue(checks, safety, `the method of output ${i + 1}`, method), ...scanValue(checks, safety, `the original's path of output ${i + 1}`, derived.path),
        ...homeHits(`the method of output ${i + 1}`, method, home, platform)];
      if (hits.length) throw new SafetyError(hits);
    }
    planned.push({ label, abs, name, derived, size: statSync(abs).size });
  }

  // Sizes come from stat, before anything is read: a large file is refused without loading it. They are checked
  // again on the bytes read, which can differ if a file changed meanwhile.
  const limits = (p, size) => sizeProblem(checks, p.label, p.name, size, synthetic);
  const tooLarge = planned.map((p) => limits(p, p.size)).filter(Boolean);
  if (tooLarge.length) throw new TooLargeError(tooLarge);
  for (const p of planned) p.bytes = readCapped(p.abs, checks.MAX_FILE_BYTES);
  const grown = planned.map((p) => limits(p, p.bytes.length)).filter(Boolean);
  if (grown.length) throw new TooLargeError(grown);

  const hits = planned.flatMap((p) => scanOutput(p.bytes, p.name, p.label, checks, safety));
  if (hits.length) throw new SafetyError(hits);

  // Every output and the run input have passed the scan: from here on, files are written.
  const supplied = Object.fromEntries(Object.entries(input).filter(([k]) => k !== "role"));
  return writeRun({
    workDir, id, checks, safety,
    files: planned.map((p) => ({ path: p.name, bytes: p.bytes })),
    makeRecord: (copies) => ({
      id,
      recorded: "after-the-fact",
      role: input.role,
      observed: {
        outputs: planned.map((p, i) => ({
          path: `results/${id}/${p.name}`,
          sha256: checks.hashFile(copies[i].abs),
          ...(p.derived ? { derived_from: { path: p.derived.path, sha256: checks.hashFile(p.derived.abs), size: statSync(p.derived.abs).size, method: p.derived.method } } : {})
        })),
        recorded_at: now.toISOString()
      },
      supplied
    })
  });
}
