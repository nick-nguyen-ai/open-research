// Review sessions (spec 6.4, B03, B06, B11, B16, M11, M13, M17, M25, N01, N27, N28). `prepare` is the first
// half of a review: it checks the contribution, returns a cached round when nothing that matters changed, and
// otherwise freezes everything a clean-context reviewer and `finish` need. `finish` is the second half: it
// takes the reviewers' raw outputs, rechecks that the session still describes the contribution, the sandbox
// and the standard, and writes the scorecard (review mode) or returns the Evaluator's findings, using only
// the session's frozen values. Files:
//   ~/.a4e/sessions/<session-id>.json        the session manifest (content/schemas/session.schema.json)
//   <os.tmpdir()>/a4e-sandbox-<session-id>/   the sandbox:
//     contribution/       a copy of the fingerprint inventory's files only (never reviews/ or a4e.yaml)
//     checks.json         the applicable reviewer checks with their text
//     dimensions.json     the four dimensions with their questions and anchors
//     reviewer-prompt.md  the standard's reviewer prompt
//     previous.json       from round 2 (review mode): failed items, changed files and the index.md diff
// Calibration mode (spec 6.7, B07, B08, N17, N18) reviews a calibration case against a candidate standard. Every
// value is an explicit argument (nothing comes from the current folder or the clock's date), and the run has its own
// folder, which also holds the copy of the standard the run reads:
//   <run-root>/<standard hash prefix 12>/<session-id>/standard/     the candidate standard as copied at prepare
//   <run-root>/<standard hash prefix 12>/<session-id>/<case-id>/    scorecard.json, with "calibration": true
// Nothing is written unless every step succeeds: a refused or failed prepare leaves no session and no sandbox (and,
// in calibration mode, no run folder).
// `home` (a folder whose .a4e is used; default: a4eHome in config.mjs) and `now` are injectable for tests.
import { randomBytes } from "node:crypto";
import {
  constants, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmdirSync, rmSync, statSync, writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { a4eHome, claudeCodeVersion, defaultExec, loadChecks } from "./config.mjs";

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HANDLE = /^[A-Za-z0-9-]{1,39}$/;
const SESSION_ID = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-[0-9a-f]{6}$/;
const SESSION_LIFETIME_MS = 24 * 3600 * 1000;
const ROLES = ["author"];
const MODES = ["review", "evaluator", "calibration"];
// A calibration run is run by this handle, as an author round (its scorecard's run_by).
export const CALIBRATION_HANDLE = "calibration";
// A case id is a folder name in the run folder: the form of an id in evals/review/cases.yaml.
const CASE_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v) => typeof v === "string" && DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

// A session that cannot be prepared (or, in `finish`, used). The message is shown to the person.
export class SessionError extends Error {
  constructor(message) {
    super(message);
    this.name = "SessionError";
  }
}

const sessionsDir = (home) => join(a4eHome({ home }), "sessions");
const MAX_ID_TRIES = 5;

// The one place a sandbox path comes from: <os.tmpdir()>/a4e-sandbox-<session-id>. Anything that is not a
// session id is refused, so a path built here can never point anywhere else (check a recorded sandbox_dir
// against it before removing a folder).
export function sandboxPath(sessionId) {
  if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) throw new SessionError(`${JSON.stringify(sessionId)} is not a session id`);
  return join(tmpdir(), `a4e-sandbox-${sessionId}`);
}
const two = (n) => String(n).padStart(2, "0");
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

// <yyyymmddThhmmssZ>-<6 hex>: the time sorts, the random part (node:crypto) keeps two sessions apart.
const cryptoHex = () => randomBytes(3).toString("hex");
function newSessionId(now, randomHex = cryptoHex) {
  const stamp = now.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/[-:]/g, "");
  return `${stamp}-${randomHex()}`;
}

function sessionTime(sessionId) {
  const m = SESSION_ID.exec(sessionId);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

// The script checks, run exactly as `a4e check` runs them (no scope: scorecards are verified in CI, not here). `today`
// is the date the checks use (calibration: the case's as_of date); without it they use the clock's.
const scriptFindings = (checks, dir, standardDir, today) => checks.runValidation(null, { contributionDir: dir, standardDir, ...(today === undefined ? {} : { today }) });

// The cache key (B11) plus the standard's hash: a change in the standard allows a new round (spec 6.4).
function isCacheHit(card, { id, role, handle, fingerprint, standard }) {
  return card.contribution === id && card.run_by?.role === role && card.run_by?.handle === handle &&
    card.fingerprint === fingerprint && card.criteria_version === standard.version.criteria_version &&
    card.reviewer_version?.prompt_sha256 === standard.promptSha256 &&
    card.reviewer_version?.requested_model_id === standard.version.model_id &&
    card.standard_sha256 === standard.sha256;
}

// Paths whose hashes differ between two manifests, including paths that are only in one of them.
function changedFiles(before, after) {
  const was = new Map(before.map((e) => [e.path, e.sha256]));
  const now = new Map(after.map((e) => [e.path, e.sha256]));
  const paths = new Set([...was.keys(), ...now.keys()]);
  return [...paths].filter((p) => was.get(p) !== now.get(p)).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

const lines = (text) => {
  const all = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
  if (all[all.length - 1] === "") all.pop();
  return all;
};

// The largest comparison the diff makes (lines of one text times lines of the other); a Note is far below it.
const MAX_DIFF_CELLS = 4_000_000;

// A unified diff (3 lines of context) of two texts, by longest common subsequence. Line endings are
// normalised first, as the fingerprint does. Returns "" when the texts are the same, and null when they
// are too long to compare.
export function unifiedDiff(oldText, newText, { from = "a", to = "b", context = 3 } = {}) {
  const a = lines(oldText);
  const b = lines(newText);
  const n = a.length;
  const m = b.length;
  if ((n + 1) * (m + 1) > MAX_DIFF_CELLS) return null;
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  // Removed lines are listed before added ones, as diff -u writes them.
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      ops.push({ t: " ", line: a[i] });
      i += 1;
      j += 1;
    } else if (i < n && (j === m || lcs[i + 1][j] >= lcs[i][j + 1])) {
      ops.push({ t: "-", line: a[i] });
      i += 1;
    } else {
      ops.push({ t: "+", line: b[j] });
      j += 1;
    }
  }
  const changes = ops.map((op, k) => (op.t === " " ? -1 : k)).filter((k) => k >= 0);
  if (changes.length === 0) return "";
  const hunks = [];
  for (const k of changes) {
    const last = hunks[hunks.length - 1];
    if (last && k - last.end <= 2 * context + 1) last.end = k;
    else hunks.push({ start: k, end: k });
  }
  let out = `--- ${from}\n+++ ${to}\n`;
  for (const h of hunks) {
    const slice = ops.slice(Math.max(0, h.start - context), Math.min(ops.length, h.end + context + 1));
    // Line numbers are 1-based; an empty side starts at the line before it, as diff -u writes it.
    const before = ops.slice(0, Math.max(0, h.start - context));
    const aStart = before.filter((o) => o.t !== "+").length;
    const bStart = before.filter((o) => o.t !== "-").length;
    const aLen = slice.filter((o) => o.t !== "+").length;
    const bLen = slice.filter((o) => o.t !== "-").length;
    out += `@@ -${aLen ? aStart + 1 : aStart},${aLen} +${bLen ? bStart + 1 : bStart},${bLen} @@\n`;
    for (const o of slice) out += `${o.t}${o.line}\n`;
  }
  return out;
}

// What a round-2-or-later reviewer is told about the round before (M17). The index.md diff uses the local
// snapshot only when it is the very file that round reviewed; there is no cross-machine diff.
function previousRound(checks, latest, { dir, home, id, role, manifest }) {
  const card = latest.data;
  const failed = card.failed.map(({ id: fid, kind, what, where, fix }) => ({ id: fid, kind, what, where, fix }));
  const snapshot = join(a4eHome({ home }), "rounds", id, role, `round-${two(latest.round)}`, "index.md");
  const reviewed = card.manifest.find((e) => e.path === "index.md")?.sha256;
  let indexDiff = "unknown";
  if (reviewed && existsSync(snapshot) && statSync(snapshot).isFile() && checks.hashFile(snapshot) === reviewed) {
    const diff = unifiedDiff(readFileSync(snapshot, "utf8"), readFileSync(join(dir, "index.md"), "utf8"), { from: `round-${two(latest.round)}/index.md`, to: "index.md" });
    if (diff !== null) indexDiff = diff;
  }
  return {
    file: { failed, changed_files: changedFiles(card.manifest, manifest), index_diff: indexDiff },
    session: { round: latest.round, failed, diff: indexDiff === "unknown" ? "unknown" : "available" }
  };
}

// Copies the fingerprint inventory's files, each through resolveInside, never following a link, then proves
// the copy is the content the session records.
function copyContribution(checks, dir, target, manifest) {
  for (const file of checks.inventories(dir).fingerprint) {
    if (file.symlink) throw new SessionError(`${file.path} is a symbolic link; a contribution cannot hold one, so it was not copied`);
    const inside = checks.resolveInside(dir, file.path);
    if (!inside.ok) throw new SessionError(`${file.path} cannot be copied into the sandbox (${inside.reason})`);
    if (!lstatSync(inside.abs).isFile()) throw new SessionError(`${file.path} is not a regular file, so it was not copied`);
    const dest = join(target, ...file.path.split("/"));
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(inside.abs, dest, constants.COPYFILE_EXCL);
  }
  if (!isDeepStrictEqual(checks.manifest(target), manifest)) {
    throw new SessionError("the contribution changed while it was being copied for review; prepare again");
  }
}

// The folder's manifest and fingerprint, or null when it cannot be fingerprinted (the checks report why).
function contentNow(checks, dir) {
  try {
    return { manifest: checks.manifest(dir), fingerprint: checks.fingerprint(dir) };
  } catch (err) {
    if (err instanceof checks.FingerprintError) return null;
    throw err;
  }
}

// A new session id whose sandbox folder this call created (mode 0o700) and whose session file does not exist
// yet. A taken id (EEXIST) is replaced by a fresh one, at most MAX_ID_TRIES times.
function claimSession(home, now, randomHex) {
  for (let attempt = 0; attempt < MAX_ID_TRIES; attempt++) {
    const sessionId = newSessionId(now, randomHex);
    if (existsSync(join(sessionsDir(home), `${sessionId}.json`))) continue;
    try {
      mkdirSync(sandboxPath(sessionId), { mode: 0o700 });
      return sessionId;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    }
  }
  throw new SessionError(`no unused session id after ${MAX_ID_TRIES} tries; prepare again`);
}

function finding(file, message, fix) {
  return { file, rule: "scorecard", message, fix };
}

const isFolder = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

// True when `path` is a folder itself, not a link (or junction) to one.
const isRealFolder = (path) => {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
};

// True when `path` is `folder` or inside it (paths compared as the platform compares them).
function isWithin(path, folder) {
  const rel = relative(folder, path);
  return rel === "" || (rel.split(sep)[0] !== ".." && !isAbsolute(rel));
}

// The path with every link resolved and, where the file system ignores case, each name as it is on disk; or the path
// itself when it does not exist.
const realOrSelf = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};

// The `content/` folder of a repository (a folder named content beside a .git) that holds `path`, or null. Where the
// file system ignores case (Windows, macOS), CONTENT/ is the same folder, so the name is compared without case there.
const IGNORES_CASE = process.platform === "win32" || process.platform === "darwin";
function contentTreeOf(path) {
  for (let at = path; ; at = dirname(at)) {
    const name = IGNORES_CASE ? basename(at).toLowerCase() : basename(at);
    if (name === "content" && existsSync(join(dirname(at), ".git"))) return at;
    if (dirname(at) === at) return null;
  }
}

// Refuses a folder a calibration run writes in (`what` names it in the message) that is, by its own path or by its real
// path, inside the case folder, inside one of `standards` (the candidate and the plugin's own standard/), or inside a
// content/ tree of a repository, so a calibration run never writes into a contribution or a standard.
function refuseRunPlace(what, path, { caseDir, standards }) {
  for (const real of [false, true]) {
    const at = real ? realOrSelf(path) : path;
    const inCase = real ? realOrSelf(caseDir) : caseDir;
    if (isWithin(at, inCase)) throw new SessionError(`${what} ${path} is inside the case folder ${caseDir}; give a run root outside it`);
    for (const standard of standards) {
      if (isWithin(at, real ? realOrSelf(standard) : standard)) {
        throw new SessionError(`${what} ${path} is inside the standard folder ${standard}; give a run root outside it`);
      }
    }
    const content = contentTreeOf(at);
    if (content !== null) throw new SessionError(`${what} ${path} is inside ${content}, a content/ tree of a repository; calibration output never goes there`);
  }
}

// The calibration arguments, checked and resolved to absolute paths once (N17: each is explicit; nothing is derived
// from the current folder, and `today` never falls back to the clock). The run root must already be a folder, apart
// from the case folder, from the candidate standard, from the plugin's own standard/ and from any content/ tree of a
// repository, so a calibration run can never write into a contribution or a standard.
function calibrationArgs(contributionDir, pluginStandard, { standardDir, caseId, runRoot, today }) {
  // "standard" is the copy's folder beside the run folder, so it cannot name a case.
  if (typeof caseId !== "string" || !CASE_ID.test(caseId) || caseId === "standard") {
    throw new SessionError(`${JSON.stringify(caseId)} is not a case id: use the case's id from cases.yaml (lower-case letters, digits and hyphens, at most 80)`);
  }
  if (!isDate(today)) {
    throw new SessionError(`today ${JSON.stringify(today)} is not a date written YYYY-MM-DD: give the case's as_of date, which the script checks use as today`);
  }
  if (typeof standardDir !== "string" || standardDir === "") throw new SessionError("a calibration run needs the standard folder to calibrate (standardDir)");
  if (typeof runRoot !== "string" || runRoot === "") throw new SessionError("a calibration run needs a run root, the folder its run folders go in (runRoot)");
  const standard = resolve(standardDir);
  const root = resolve(runRoot);
  refuseRunPlace("the run root", root, { caseDir: contributionDir, standards: [standard, pluginStandard] });
  for (const real of [false, true]) {
    const caseDir = real ? realOrSelf(contributionDir) : contributionDir;
    const standardFolder = real ? realOrSelf(standard) : standard;
    if (isWithin(standardFolder, caseDir) || isWithin(caseDir, standardFolder)) {
      throw new SessionError(`the standard folder ${standard} and the case folder ${contributionDir} hold one another; keep them apart`);
    }
  }
  if (!isFolder(standard)) throw new SessionError(`the standard folder ${standard} is not a folder`);
  if (!isFolder(root)) throw new SessionError(`the run root ${root} is not a folder; create it first`);
  return { candidate: standard, runRoot: root, caseId, today, places: { caseDir: contributionDir, standards: [standard, pluginStandard] } };
}

// prepare({ dir, mode, role?, handle, home?, pluginDir?, now?, randomHex? }) -> one of (randomHex is for tests;
// the default draws the id's random part from node:crypto)
//   { status: "unavailable-type", message } | { status: "script-findings", findings }
//   | { status: "cached", scorecard, file } | { status: "ready", sessionId, sandboxDir, promptPath, reviewers }
// prepare({ mode: "calibration", dir, standardDir, caseId, runRoot, today, home?, pluginDir?, now?, randomHex? }):
// no handle (the run is by CALIBRATION_HANDLE) and no cache. It copies standardDir into the run's own folder, loads the
// standard from that copy only and records the copy's hash, runs the script checks with the copy and `today`, and asks
// for the number of reviewers the copy's type file sets. Returns the same statuses except cached; ready adds runDir.
export async function prepare({
  dir, mode, role = "author", handle, home, pluginDir = PLUGIN_DIR, now = new Date(), randomHex = cryptoHex, standardDir, caseId, runRoot, today
} = {}) {
  if (!MODES.includes(mode)) throw new SessionError(`mode ${JSON.stringify(mode)} is not available; use review, evaluator or calibration`);
  if (mode === "review" && !ROLES.includes(role)) throw new SessionError(`role ${JSON.stringify(role)} is not available yet; reviews run as author`);
  if (mode === "calibration") {
    if (handle !== undefined) throw new SessionError(`a calibration run takes no handle: it is run by the handle ${CALIBRATION_HANDLE}`);
  } else if (typeof handle !== "string" || !HANDLE.test(handle)) {
    throw new SessionError(`${JSON.stringify(handle)} is not a handle: use your GitHub login (letters, digits and hyphens, at most 39)`);
  }
  const contributionDir = resolve(String(dir ?? ""));
  if (dir === undefined || !existsSync(contributionDir) || !statSync(contributionDir).isDirectory()) {
    throw new SessionError(`${dir}: ${contributionDir} is not a folder`);
  }
  const checks = await loadChecks(pluginDir);
  const pluginRoot = resolve(pluginDir);
  const common = { checks, mode, home, pluginRoot, contributionDir, now };
  if (mode !== "calibration") {
    return freeze({ ...common, role, handle, standardDir: join(pluginRoot, "standard"), claim: () => claimSession(home, now, randomHex) });
  }

  // Calibration: the candidate is checked to be a standard, then copied into the run's own folder under its hash.
  const cal = calibrationArgs(contributionDir, join(pluginRoot, "standard"), { standardDir, caseId, runRoot, today });
  const hash = checks.loadStandard(cal.candidate).sha256;
  const hashDir = join(cal.runRoot, hash.slice(0, 12));
  const sessionId = claimSession(home, now, randomHex);
  const sessionFolder = join(hashDir, sessionId);
  // Removes everything this call made: the sandbox, the session's folder and, when empty, its hash folder (never a
  // link found in its place, which this call did not make).
  const undo = () => {
    rmSync(sandboxPath(sessionId), { recursive: true, force: true });
    if (isRealFolder(hashDir)) {
      rmSync(sessionFolder, { recursive: true, force: true });
      try {
        rmdirSync(hashDir);
      } catch {
        // another run's folder is in it, or it is gone
      }
    }
  };
  let result;
  try {
    mkdirSync(hashDir, { recursive: true });
    // The hash folder may already exist (an earlier run of the same standard); it must be a real folder, not a link or
    // junction that leads elsewhere, and the session folder is checked again where it really is.
    if (!isRealFolder(hashDir)) throw new SessionError(`${hashDir} is not a folder (it is a link or a file); remove it and prepare again`);
    // Created without `recursive`, so a run folder is never reused.
    mkdirSync(sessionFolder);
    refuseRunPlace("the run folder", sessionFolder, cal.places);
    const copy = join(sessionFolder, "standard");
    cpSync(cal.candidate, copy, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });
    // The copy is the standard (N18): it is what is hashed, loaded and checked from here on.
    if (checks.standardHash(copy) !== hash) throw new SessionError(`the standard folder ${cal.candidate} changed while it was being copied; prepare again`);
    const runDir = join(sessionFolder, cal.caseId);
    mkdirSync(runDir);
    result = await freeze({
      ...common, role: "author", handle: CALIBRATION_HANDLE, standardDir: copy, today: cal.today, runDir, claim: () => sessionId
    });
  } catch (err) {
    undo();
    throw err;
  }
  if (result.status !== "ready") undo();
  return result;
}

// The second half of prepare, shared by every mode: check the contribution with the standard at `standardDir`, use
// the cache (review mode only) and freeze the session and its sandbox. `claim` gives the session id (and makes its
// sandbox folder); a calibration session's id is claimed before, as its run folder is named by it.
async function freeze({ checks, mode, role, handle, home, pluginRoot, contributionDir, standardDir, today, runDir, now, claim }) {
  const standard = checks.loadStandard(standardDir);

  const loaded = checks.loadContribution(contributionDir).contributions[0];
  const type = loaded?.frontmatter?.type;
  if (typeof type === "string" && !checks.typeConfig(standard, type)) {
    return { status: "unavailable-type", message: checks.unavailableTypeMessage(standard, type) };
  }
  // The content is fixed before the checks and compared after them, so what is frozen is what was checked.
  const before = contentNow(checks, contributionDir);
  const findings = scriptFindings(checks, contributionDir, standardDir, today);
  if (findings.length > 0) return { status: "script-findings", findings };
  const after = contentNow(checks, contributionDir);
  if (before === null || after === null || !isDeepStrictEqual(before, after)) {
    return {
      status: "script-findings",
      findings: [{
        file: contributionDir, rule: "prepare",
        message: "the contribution changed while the checks ran, so what was checked is not what would be reviewed",
        fix: "wait until nothing is editing the folder, then prepare again"
      }]
    };
  }

  const typeCfg = checks.typeConfig(standard, type);
  const id = loaded.dirName;
  const sessionRole = mode === "evaluator" ? null : role;
  const { manifest, fingerprint } = after;

  // A calibration run is always round 1 and never reads the case's reviews/ (no cache, no previous round).
  let round = mode === "calibration" ? 1 : null;
  let previous = null;
  if (mode === "review") {
    const latest = loaded.reviews.author.at(-1);
    round = 1;
    if (latest) {
      const validate = checks.getValidator("scorecard");
      if (!validate(latest.data)) {
        return {
          status: "script-findings",
          findings: [finding(latest.file, `the latest scorecard (round ${latest.round}) is not valid, so it can be neither reused nor built on`,
            "a scorecard is written by the Review skill and never edited; restore it from the platform repository or your work folder")]
        };
      }
      if (isCacheHit(latest.data, { id, role, handle, fingerprint, standard })) {
        return { status: "cached", scorecard: latest.data, file: latest.file };
      }
      round = latest.round + 1;
      previous = previousRound(checks, latest, { dir: contributionDir, home, id, role, manifest });
    }
  }

  // The number the type file sets (calibration: the copied standard's), so a Technical report asks for two.
  const reviewers = mode === "evaluator" ? 1 : typeCfg.reviewers;
  const applicable = checks.applicableChecks(standard, loaded.frontmatter);
  // The sandbox folder is created without `recursive` (and only for the user), so an existing folder is never reused.
  const sessionId = claim();
  const sandboxDir = sandboxPath(sessionId);
  try {
    const session = {
      session_id: sessionId, mode, role: sessionRole, handle, contribution_id: id, contribution_dir: contributionDir,
      manifest, fingerprint,
      criteria_version: standard.version.criteria_version, standard_sha256: standard.sha256, prompt_sha256: standard.promptSha256,
      requested_model_id: standard.version.model_id, plugin_dir: pluginRoot, standard_dir: standardDir,
      applicable: applicable.map((c) => ({ id: c.id, kind: c.kind, must_pass: c.must_pass })),
      reviewers, round, previous: previous?.session ?? null, type, dimension_minimums: typeCfg.dimension_minimums ?? null,
      sandbox_dir: sandboxDir, created: now.toISOString(), ...(runDir === undefined ? {} : { run_dir: runDir })
    };
    const validate = checks.getValidator("session");
    if (!validate(session)) throw new SessionError(`the session cannot be written: ${JSON.stringify(validate.errors)}`);
    copyContribution(checks, contributionDir, join(sandboxDir, "contribution"), manifest);
    if (checks.fingerprint(join(sandboxDir, "contribution")) !== fingerprint) {
      throw new SessionError("the contribution changed while it was being copied for review; prepare again");
    }
    const reviewerChecks = applicable.filter((c) => c.kind === "reviewer").map((c) => ({ id: c.id, text: c.text }));
    writeFileSync(join(sandboxDir, "checks.json"), json(reviewerChecks));
    writeFileSync(join(sandboxDir, "dimensions.json"), json(standard.dimensions));
    copyFileSync(join(standardDir, "reviewer-prompt.md"), join(sandboxDir, "reviewer-prompt.md"));
    if (previous) writeFileSync(join(sandboxDir, "previous.json"), json(previous.file));
    mkdirSync(sessionsDir(home), { recursive: true, mode: 0o700 });
    writeFileSync(join(sessionsDir(home), `${sessionId}.json`), json(session), { flag: "wx", mode: 0o600 });
  } catch (err) {
    rmSync(sandboxDir, { recursive: true, force: true });
    throw err;
  }
  return {
    status: "ready", sessionId, sandboxDir, promptPath: join(sandboxDir, "reviewer-prompt.md"), reviewers,
    ...(runDir === undefined ? {} : { runDir })
  };
}

// Removes every session older than 24 hours with its sandbox; returns how many were removed. The age comes
// from the session id and the sandbox path is derived from it, so no path read from a session file is ever
// removed; an entry whose name is not a session id, or that is not a file, is left alone, and an entry that
// cannot be removed is skipped and not counted.
export function cleanSessions({ home, now = new Date() } = {}) {
  const folder = sessionsDir(home);
  if (!existsSync(folder)) return 0;
  let removed = 0;
  for (const name of readdirSync(folder)) {
    const sessionId = name.endsWith(".json") ? name.slice(0, -".json".length) : null;
    const created = sessionId === null ? null : sessionTime(sessionId);
    if (created === null || now.getTime() - created <= SESSION_LIFETIME_MS) continue;
    const file = join(folder, name);
    try {
      if (!lstatSync(file).isFile()) continue;
      rmSync(sandboxPath(sessionId), { recursive: true, force: true });
      rmSync(file, { force: true });
      removed += 1;
    } catch {
      // removed by another process meanwhile, or not removable: leave it for a later clean
    }
  }
  return removed;
}

// ---- finish ------------------------------------------------------------------------------------------

// What the scorecard says about how the reviewers were isolated (spec 6.4).
const ISOLATION = "read-only reviewer subagent (Read, Glob, Grep) given only a temporary sandbox copy of the contribution";
// The command that finishes each mode; a calibration session is finished by review finish.
const FINISH_COMMAND = { review: "review finish", evaluator: "evaluate finish", calibration: "review finish" };
const PREPARED_FOR = { review: "a review", evaluator: "the Evaluator", calibration: "a calibration run" };
const MAX_LISTED_ERRORS = 5;

const schemaErrors = (errors) => (errors ?? []).slice(0, MAX_LISTED_ERRORS).map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ");

// The session file named by a session id, read and checked. A missing file, or a file that is not a usable
// session of this id, is refused: the file and the sandbox `sandboxPath(id)` (derived from the pattern-checked
// id, never a recorded path) are removed. A recorded path is never removed or written.
function readSessionFile(checks, home, sessionId) {
  const sandbox = sandboxPath(sessionId);
  const file = join(sessionsDir(home), `${sessionId}.json`);
  let info = null;
  try {
    info = lstatSync(file);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  if (info === null) {
    rmSync(sandbox, { recursive: true, force: true });
    throw new SessionError(`no session ${sessionId}: it was finished, removed after 24 hours or never prepared; prepare again`);
  }
  if (!info.isFile()) throw new SessionError(`${file} is not a session file; remove it and prepare again`);
  const refuse = (why) => {
    discard({ file, sandbox });
    return new SessionError(`the session file ${file} ${why}; it was removed with its sandbox, prepare again`);
  };
  let session;
  try {
    session = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw refuse("is not valid JSON");
  }
  if (!checks.getValidator("session")(session)) throw refuse("is not a valid session");
  if (session.session_id !== sessionId) throw refuse(`holds session ${session.session_id}, not ${sessionId}`);
  if (session.sandbox_dir !== sandbox) throw refuse("names a sandbox that is not this session's");
  if ((session.mode === "review" || session.mode === "calibration") && (!ROLES.includes(session.role) || !Number.isInteger(session.round))) {
    throw refuse(`is a ${session.mode} session without an author role and a round`);
  }
  // A calibration session's run folder and standard copy are <run-root>/<hash prefix>/<session-id>/<case-id> and
  // .../standard, under this session's own folder.
  if (session.mode === "calibration") {
    const runDir = session.run_dir;
    const own = typeof runDir === "string" && isAbsolute(runDir) && resolve(runDir) === runDir && basename(dirname(runDir)) === sessionId &&
      basename(dirname(dirname(runDir))) === session.standard_sha256.slice(0, 12) && session.standard_dir === join(dirname(runDir), "standard") &&
      session.handle === CALIBRATION_HANDLE;
    if (!own) throw refuse("is a calibration session whose run folder or standard copy is not its own");
  }
  return { file, session, sandbox };
}

// Removes a session that is finished or can no longer be used: its sandbox (always `sandboxPath(id)`, the path
// derived from the pattern-checked id) and its file.
function discard({ file, sandbox }) {
  rmSync(sandbox, { recursive: true, force: true });
  rmSync(file, { force: true });
}

// The manifest of the sandbox's contribution copy, or null when it is missing or cannot be read.
function sandboxManifest(checks, sandbox) {
  try {
    return checks.manifest(join(sandbox, "contribution"));
  } catch {
    return null;
  }
}

const readOrNull = (path) => {
  try {
    return lstatSync(path).isFile() ? readFileSync(path) : null;
  } catch {
    return null;
  }
};

// True when the sandbox holds exactly what prepare put beside the contribution copy, so the reviewers read the
// questions that were frozen: checks.json rebuilt from the session's applicable checks with their text from the
// standard (whose hash the caller has verified), dimensions.json and reviewer-prompt.md from the standard, and
// previous.json present exactly when the session has a previous round (its content is the session's own record).
function sandboxQuestionsIntact(checks, sandbox, session, standardDir) {
  const standard = checks.loadStandard(standardDir);
  const text = new Map([...standard.common, ...(checks.typeConfig(standard, session.type)?.checks ?? [])].map((c) => [c.id, c.text]));
  const reviewerChecks = session.applicable.filter((c) => c.kind === "reviewer").map((c) => ({ id: c.id, text: text.get(c.id) }));
  const expected = {
    "checks.json": Buffer.from(json(reviewerChecks)),
    "dimensions.json": Buffer.from(json(standard.dimensions)),
    "reviewer-prompt.md": readFileSync(join(standardDir, "reviewer-prompt.md"))
  };
  const names = ["contribution", ...Object.keys(expected), ...(session.previous ? ["previous.json"] : [])].sort();
  let present;
  try {
    present = readdirSync(sandbox).sort();
  } catch {
    return false;
  }
  if (!isDeepStrictEqual(present, names)) return false;
  if (session.previous && readOrNull(join(sandbox, "previous.json")) === null) return false;
  return Object.entries(expected).every(([name, bytes]) => readOrNull(join(sandbox, name))?.equals(bytes) === true);
}

// The largest reviewer output accepted, in bytes (UTF-8), checked before it is parsed. An honest review of a
// Note is a few tens of KB; the limit keeps a scorecard small enough to check quickly.
export const MAX_OUTPUT_BYTES = 256 * 1024;
export const outputTooLarge = (n) => `reviewer output ${n} is larger than the 256 KB limit for one reviewer output`;

function standardHashNow(checks, standardDir) {
  try {
    return checks.standardHash(standardDir);
  } catch (err) {
    if (err instanceof checks.ConfigError) return null;
    throw err;
  }
}

// A reply's JSON text, with the one exception to "nothing before the object" (owner decision 41, Q1(a)): when the
// whole text is not JSON, a lead-in that holds no `{`, followed by exactly one JSON object running to the end of the
// text (JSON white space after it allowed, nothing else), gives that object. The lead-in is cut at the first `{`, so
// it holds none by construction. Any lead-in with no `{` counts: prose, an opening code fence on its own, a bare `[` or
// quote mark. Text after the object (a code fence closed after it included), a second object, a `{` in the lead-in or
// a cut object leaves the rest unparseable, and the reply is refused with the strict parse's own error, as before.
// -> { value, leadIn } (leadIn: the dropped text, or null); throws the strict parse's SyntaxError.
function parseReply(raw) {
  try {
    return { value: JSON.parse(raw), leadIn: null };
  } catch (strict) {
    const start = raw.indexOf("{");
    if (start > 0) {
      try {
        return { value: JSON.parse(raw.slice(start)), leadIn: raw.slice(0, start) };
      } catch {
        // Not one object running to the end: refused as the whole text.
      }
    }
    throw strict;
  }
}

// Each raw output (JSON text, or an object) as a reviewer object numbered by its place in the list (R3: any
// `n` the agent wrote is ignored), valid against `reviewer-output`, every evidence locator's path part
// (before `#`) a path of the session's manifest exactly. Anything else is a ReviewOutputError. The text is never
// changed: a dropped lead-in (parseReply) is reported, by output number and length, in `leadIns`.
// -> { reviewers, leadIns: [{ output, characters }] }
function readOutputs(checks, session, outputs) {
  const fail = (message) => new checks.ReviewOutputError(message);
  if (!Array.isArray(outputs) || outputs.length === 0) throw fail("no reviewer output was given");
  const files = new Set(session.manifest.map((e) => e.path));
  const validate = checks.getValidator("reviewer-output");
  const leadIns = [];
  const reviewers = outputs.map((raw, i) => {
    const label = `reviewer output ${i + 1}`;
    let value = raw;
    if (typeof raw === "string" && Buffer.byteLength(raw) > MAX_OUTPUT_BYTES) throw fail(outputTooLarge(i + 1));
    if (typeof raw !== "string" && Buffer.byteLength(JSON.stringify(raw) ?? "") > MAX_OUTPUT_BYTES) throw fail(outputTooLarge(i + 1));
    if (typeof raw === "string") {
      let parsed;
      try {
        parsed = parseReply(raw);
      } catch (err) {
        throw fail(`${label} is not valid JSON (${String(err.message).split(/\r?\n/)[0]})`);
      }
      value = parsed.value;
      if (parsed.leadIn !== null) leadIns.push({ output: i + 1, characters: parsed.leadIn.length });
    }
    if (value === null || typeof value !== "object" || Array.isArray(value)) throw fail(`${label} is not a JSON object`);
    const { n: _written, ...answers } = value;
    const reviewer = { n: i + 1, ...answers };
    if (!validate(reviewer)) throw fail(`${label} does not have the reviewer output shape: ${schemaErrors(validate.errors)}`);
    for (const answer of reviewer.checks) {
      for (const locator of answer.evidence) {
        const path = locator.split("#")[0];
        if (!files.has(path)) {
          throw fail(`${label} cites ${JSON.stringify(locator)} as evidence for ${answer.id}, but ${JSON.stringify(path)} is not a file of the contribution under review (a locator is a path from the contribution folder, optionally followed by #section)`);
        }
      }
    }
    return reviewer;
  });
  return { reviewers, leadIns };
}

// finish({ sessionId, outputs, mode?, home?, pluginDir?, now?, exec?, beforeOutputs?, beforeDiscard? }) -> (exec
// answers `claude --version`; mode, when given, must be finished by the same command as the session's mode, so
// "review" also finishes a calibration session; beforeOutputs(session) runs once the session is verified; in evaluator
// mode beforeDiscard(session, findings) runs before the session is removed, and a throw from either keeps the session)
//   { mode: "review", scorecard, file }
//   | { mode: "calibration", scorecard, file }   (file: <run_dir>/scorecard.json; the scorecard has calibration: true)
//   | { mode: "evaluator", findings: { checks, dimensions, failed, ready_by_checks, ready, reviewer } }
// each with `lead_ins_dropped: [{ output, characters }]` added when a reply's lead-in was dropped (readOutputs), so the
// one exception to "nothing before the object" is always said; the replies themselves are never changed.
// Uses only the session's frozen values (N01). Throws SessionError when the session cannot be used (it is then
// removed with its sandbox, except for a mode mismatch or a reviews/ that is not a folder) and ReviewOutputError
// when an output is not usable (nothing is written and the session stays for a retry).
export async function finish({ sessionId, outputs, mode, home, pluginDir = PLUGIN_DIR, now = new Date(), exec = defaultExec, beforeOutputs, beforeDiscard } = {}) {
  const checks = await loadChecks(pluginDir);
  const found = readSessionFile(checks, home, sessionId);
  const { session, sandbox } = found;
  if (!Object.hasOwn(FINISH_COMMAND, session.mode)) throw new SessionError(`session ${sessionId} is a ${session.mode} session, which finish does not handle`);
  if (mode !== undefined && FINISH_COMMAND[mode] !== FINISH_COMMAND[session.mode]) {
    throw new SessionError(`session ${sessionId} was prepared for ${PREPARED_FOR[session.mode]}; finish it with ${FINISH_COMMAND[session.mode]}`);
  }
  const stale = (why) => {
    discard(found);
    return new SessionError(`${why}; prepare again`);
  };

  if (now.getTime() - sessionTime(sessionId) > SESSION_LIFETIME_MS) throw stale(`session ${sessionId} is older than 24 hours`);
  const dir = session.contribution_dir;
  if (!isAbsolute(dir) || resolve(dir) !== dir || basename(dir) !== session.contribution_id || !isFolder(dir)) {
    throw stale(`the contribution folder ${dir} of session ${sessionId} is not there any more`);
  }
  const content = contentNow(checks, dir);
  if (content === null || content.fingerprint !== session.fingerprint || !isDeepStrictEqual(content.manifest, session.manifest)) {
    throw stale("the contribution changed during the review, so the review is not of its current content");
  }
  // The standard the session read: the plugin's, or in calibration mode the run folder's copy (whose hash is the
  // session's, so the copy cannot have changed since prepare).
  const calibration = session.mode === "calibration";
  const standardDir = calibration ? session.standard_dir : join(resolve(pluginDir), "standard");
  if (standardHashNow(checks, standardDir) !== session.standard_sha256) {
    throw stale(calibration
      ? `the standard copy ${standardDir} changed since the calibration run was prepared, so nothing was written`
      : "the plugin's standard changed since the review was prepared");
  }
  if (!isDeepStrictEqual(sandboxManifest(checks, sandbox), session.manifest) ||
    !sandboxQuestionsIntact(checks, sandbox, session, standardDir)) {
    throw stale("the sandbox changed during the review, so the reviewers may not have read what was frozen");
  }

  // The caller may check its own arguments against the verified session (the a4e command checks a --save path is
  // outside the contribution and the sandbox); a throw here leaves the session open.
  if (beforeOutputs) beforeOutputs(session);
  const { reviewers, leadIns } = readOutputs(checks, session, outputs);
  const dropped = leadIns.length ? { lead_ins_dropped: leadIns } : {};
  // The type's configuration as frozen: combine and evaluate read only these two fields.
  const typeCfg = { reviewers: session.reviewers, dimension_minimums: session.dimension_minimums };

  if (session.mode === "evaluator") {
    if (reviewers.length !== 1) throw new checks.ReviewOutputError(`expected 1 reviewer output, got ${reviewers.length}`);
    const result = checks.evaluate(typeCfg, session.applicable, reviewers[0]);
    // Ready: no must-pass check failed and no dimension is below its minimum (ready_by_checks covers checks only).
    const ready = result.ready_by_checks && !result.failed.some((f) => f.kind === "dimension");
    const findings = { ...result, ready, reviewer: reviewers[0] };
    // The caller keeps what it needs (the a4e command saves the round's record) while the session still exists.
    if (beforeDiscard) beforeDiscard(session, findings);
    discard(found);
    return { mode: "evaluator", findings, ...dropped };
  }

  const result = checks.combine(typeCfg, session.applicable, reviewers);
  const { running } = await claudeCodeVersion({ exec });
  const nn = two(session.round);
  const scorecard = {
    schema: "a4e/scorecard@1", contribution: session.contribution_id, type: session.type, round: session.round,
    fingerprint: session.fingerprint, manifest: session.manifest,
    standard_sha256: session.standard_sha256, criteria_version: session.criteria_version,
    reviewer_version: { requested_model_id: session.requested_model_id, prompt_sha256: session.prompt_sha256, claude_code_version: running },
    run_by: { handle: session.handle, role: session.role }, session: sessionId, isolation: ISOLATION, created: now.toISOString(),
    ...(session.previous ? { previous_round: { round: session.previous.round, failed: session.previous.failed.map((f) => f.id), diff: session.previous.diff } } : {}),
    calibration, reviewers, combined: { checks: result.checks, dimensions: result.dimensions }, failed: result.failed, decision: result.decision
  };
  // Everything but `calibration` is held to the scorecard schema; the schema allows only `calibration: false`, so a
  // calibration scorecard can never pass it and never be published (B08).
  const validate = checks.getValidator("scorecard");
  if (!validate({ ...scorecard, calibration: false })) throw new checks.ReviewOutputError(`the scorecard cannot be written: ${schemaErrors(validate.errors)}`);

  // Calibration: the one file written is <run_dir>/scorecard.json, created only if it does not exist; the case's
  // reviews/ and the local round snapshots are never touched.
  if (calibration) {
    const runDir = session.run_dir;
    let runInfo = null;
    try {
      runInfo = lstatSync(runDir);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
    if (runInfo === null || !runInfo.isDirectory()) throw stale(`the run folder ${runDir} is not a folder any more`);
    const file = join(runDir, "scorecard.json");
    try {
      writeFileSync(file, json(scorecard), { flag: "wx" });
    } catch (err) {
      if (err.code === "EEXIST") throw stale(`${file} already exists`);
      throw err;
    }
    discard(found);
    return { mode: "calibration", scorecard, file, ...dropped };
  }

  // The one file written in the contribution: reviews/round-NN.json, created only if it does not exist (N27).
  const reviewsDir = join(dir, "reviews");
  let reviewsInfo = null;
  try {
    reviewsInfo = lstatSync(reviewsDir);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  if (reviewsInfo !== null && !reviewsInfo.isDirectory()) {
    throw new SessionError(`${reviewsDir} is not a folder (it is a link or a file), so no scorecard is written through it; replace it with a folder and finish again`);
  }
  if (reviewsInfo === null) {
    try {
      mkdirSync(reviewsDir);
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    }
  }
  const file = join(reviewsDir, `round-${nn}.json`);
  try {
    writeFileSync(file, json(scorecard), { flag: "wx" });
  } catch (err) {
    if (err.code === "EEXIST") throw stale(`round ${nn} already exists`);
    throw err;
  }

  // The local snapshot the next round's index.md diff is made from (M17), copied from the verified sandbox.
  if (session.manifest.some((e) => e.path === "index.md")) {
    const snapshotDir = join(a4eHome({ home }), "rounds", session.contribution_id, session.role, `round-${nn}`);
    mkdirSync(snapshotDir, { recursive: true, mode: 0o700 });
    copyFileSync(join(sandbox, "contribution", "index.md"), join(snapshotDir, "index.md"));
  }
  discard(found);
  return { mode: "review", scorecard, file, ...dropped };
}
