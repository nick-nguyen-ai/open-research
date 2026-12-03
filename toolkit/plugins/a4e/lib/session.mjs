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
// Nothing is written unless every step succeeds: a refused or failed prepare leaves no session and no sandbox.
// `home` (a folder whose .a4e is used; default: a4eHome in config.mjs) and `now` are injectable for tests.
import { randomBytes } from "node:crypto";
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { a4eHome, claudeCodeVersion, defaultExec, loadChecks } from "./config.mjs";

const PLUGIN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HANDLE = /^[A-Za-z0-9-]{1,39}$/;
const SESSION_ID = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-[0-9a-f]{6}$/;
const SESSION_LIFETIME_MS = 24 * 3600 * 1000;
const ROLES = ["author"];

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

// The script checks, run exactly as `a4e check` runs them (no scope: scorecards are verified in CI, not here).
const scriptFindings = (checks, dir, standardDir) => checks.runValidation(null, { contributionDir: dir, standardDir });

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

// prepare({ dir, mode, role?, handle, home?, pluginDir?, now?, randomHex? }) -> one of (randomHex is for tests;
// the default draws the id's random part from node:crypto)
//   { status: "unavailable-type", message } | { status: "script-findings", findings }
//   | { status: "cached", scorecard, file } | { status: "ready", sessionId, sandboxDir, promptPath, reviewers }
export async function prepare({ dir, mode, role = "author", handle, home, pluginDir = PLUGIN_DIR, now = new Date(), randomHex = cryptoHex } = {}) {
  if (mode !== "review" && mode !== "evaluator") throw new SessionError(`mode ${JSON.stringify(mode)} is not available; use review or evaluator`);
  if (mode === "review" && !ROLES.includes(role)) throw new SessionError(`role ${JSON.stringify(role)} is not available yet; reviews run as author`);
  if (typeof handle !== "string" || !HANDLE.test(handle)) {
    throw new SessionError(`${JSON.stringify(handle)} is not a handle: use your GitHub login (letters, digits and hyphens, at most 39)`);
  }
  const contributionDir = resolve(String(dir ?? ""));
  if (dir === undefined || !existsSync(contributionDir) || !statSync(contributionDir).isDirectory()) {
    throw new SessionError(`${dir}: ${contributionDir} is not a folder`);
  }

  const checks = await loadChecks(pluginDir);
  const pluginRoot = resolve(pluginDir);
  const standardDir = join(pluginRoot, "standard");
  const standard = checks.loadStandard(standardDir);

  const loaded = checks.loadContribution(contributionDir).contributions[0];
  const type = loaded?.frontmatter?.type;
  if (typeof type === "string" && !checks.typeConfig(standard, type)) {
    return { status: "unavailable-type", message: checks.unavailableTypeMessage(standard, type) };
  }
  // The content is fixed before the checks and compared after them, so what is frozen is what was checked.
  const before = contentNow(checks, contributionDir);
  const findings = scriptFindings(checks, contributionDir, standardDir);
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
  const sessionRole = mode === "review" ? role : null;
  const { manifest, fingerprint } = after;

  let round = null;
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

  const reviewers = mode === "review" ? typeCfg.reviewers : 1;
  const applicable = checks.applicableChecks(standard, loaded.frontmatter);
  // The sandbox folder is created without `recursive` (and only for the user), so an existing folder is never reused.
  const sessionId = claimSession(home, now, randomHex);
  const sandboxDir = sandboxPath(sessionId);
  try {
    const session = {
      session_id: sessionId, mode, role: sessionRole, handle, contribution_id: id, contribution_dir: contributionDir,
      manifest, fingerprint,
      criteria_version: standard.version.criteria_version, standard_sha256: standard.sha256, prompt_sha256: standard.promptSha256,
      requested_model_id: standard.version.model_id, plugin_dir: pluginRoot, standard_dir: standardDir,
      applicable: applicable.map((c) => ({ id: c.id, kind: c.kind, must_pass: c.must_pass })),
      reviewers, round, previous: previous?.session ?? null, type, dimension_minimums: typeCfg.dimension_minimums ?? null,
      sandbox_dir: sandboxDir, created: now.toISOString()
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
  return { status: "ready", sessionId, sandboxDir, promptPath: join(sandboxDir, "reviewer-prompt.md"), reviewers };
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
const FINISH_COMMAND = { review: "review finish", evaluator: "evaluate finish" };
const MAX_LISTED_ERRORS = 5;

const isFolder = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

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
  if (session.mode === "review" && (!ROLES.includes(session.role) || !Number.isInteger(session.round))) {
    throw refuse("is a review session without an author role and a round");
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

function standardHashNow(checks, pluginDir) {
  try {
    return checks.standardHash(join(resolve(pluginDir), "standard"));
  } catch (err) {
    if (err instanceof checks.ConfigError) return null;
    throw err;
  }
}

// Each raw output (JSON text, or an object) as a reviewer object numbered by its place in the list (R3: any
// `n` the agent wrote is ignored), valid against `reviewer-output`, every evidence locator's path part
// (before `#`) a path of the session's manifest exactly. Anything else is a ReviewOutputError.
function readOutputs(checks, session, outputs) {
  const fail = (message) => new checks.ReviewOutputError(message);
  if (!Array.isArray(outputs) || outputs.length === 0) throw fail("no reviewer output was given");
  const files = new Set(session.manifest.map((e) => e.path));
  const validate = checks.getValidator("reviewer-output");
  return outputs.map((raw, i) => {
    const label = `reviewer output ${i + 1}`;
    let value = raw;
    if (typeof raw === "string" && Buffer.byteLength(raw) > MAX_OUTPUT_BYTES) throw fail(outputTooLarge(i + 1));
    if (typeof raw !== "string" && Buffer.byteLength(JSON.stringify(raw) ?? "") > MAX_OUTPUT_BYTES) throw fail(outputTooLarge(i + 1));
    if (typeof raw === "string") {
      try {
        value = JSON.parse(raw);
      } catch (err) {
        throw fail(`${label} is not valid JSON (${String(err.message).split(/\r?\n/)[0]})`);
      }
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
}

// finish({ sessionId, outputs, mode?, home?, pluginDir?, now?, exec?, beforeOutputs?, beforeDiscard? }) -> (exec
// answers `claude --version`; mode, when given, must be the session's; beforeOutputs(session) runs once the session is
// verified; in evaluator mode beforeDiscard(session, findings) runs before the session is removed, and a throw from
// either keeps the session)
//   { mode: "review", scorecard, file }
//   | { mode: "evaluator", findings: { checks, dimensions, failed, ready_by_checks, ready, reviewer } }
// Uses only the session's frozen values (N01). Throws SessionError when the session cannot be used (it is then
// removed with its sandbox, except for a mode mismatch or a reviews/ that is not a folder) and ReviewOutputError
// when an output is not usable (nothing is written and the session stays for a retry).
export async function finish({ sessionId, outputs, mode, home, pluginDir = PLUGIN_DIR, now = new Date(), exec = defaultExec, beforeOutputs, beforeDiscard } = {}) {
  const checks = await loadChecks(pluginDir);
  const found = readSessionFile(checks, home, sessionId);
  const { session, sandbox } = found;
  if (!Object.hasOwn(FINISH_COMMAND, session.mode)) throw new SessionError(`session ${sessionId} is a ${session.mode} session, which finish does not handle`);
  if (mode !== undefined && mode !== session.mode) {
    throw new SessionError(`session ${sessionId} was prepared for ${session.mode === "review" ? "a review" : "the Evaluator"}; finish it with ${FINISH_COMMAND[session.mode]}`);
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
  if (standardHashNow(checks, pluginDir) !== session.standard_sha256) {
    throw stale("the plugin's standard changed since the review was prepared");
  }
  if (!isDeepStrictEqual(sandboxManifest(checks, sandbox), session.manifest) ||
    !sandboxQuestionsIntact(checks, sandbox, session, join(resolve(pluginDir), "standard"))) {
    throw stale("the sandbox changed during the review, so the reviewers may not have read what was frozen");
  }

  // The caller may check its own arguments against the verified session (the a4e command checks a --save path is
  // outside the contribution and the sandbox); a throw here leaves the session open.
  if (beforeOutputs) beforeOutputs(session);
  const reviewers = readOutputs(checks, session, outputs);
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
    return { mode: "evaluator", findings };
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
    calibration: false, reviewers, combined: { checks: result.checks, dimensions: result.dimensions }, failed: result.failed, decision: result.decision
  };
  const validate = checks.getValidator("scorecard");
  if (!validate(scorecard)) throw new checks.ReviewOutputError(`the scorecard cannot be written: ${schemaErrors(validate.errors)}`);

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
  return { mode: "review", scorecard, file };
}
