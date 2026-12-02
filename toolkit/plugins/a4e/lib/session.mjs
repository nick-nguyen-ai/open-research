// Review sessions (spec 6.4, B06, B11, B16, M17, N01, N27). `prepare` is the first half of a review: it
// checks the contribution, returns a cached round when nothing that matters changed, and otherwise freezes
// everything a clean-context reviewer and `finish` need:
//   ~/.a4e/sessions/<session-id>.json        the session manifest (content/schemas/session.schema.json)
//   <os.tmpdir()>/a4e-sandbox-<session-id>/   the sandbox:
//     contribution/       a copy of the fingerprint inventory's files only (never reviews/ or a4e.yaml)
//     checks.json         the applicable reviewer checks with their text
//     dimensions.json     the four dimensions with their questions and anchors
//     reviewer-prompt.md  the standard's reviewer prompt
//     previous.json       from round 2 (review mode): failed items, changed files and the index.md diff
// Nothing is written unless every step succeeds: a refused or failed prepare leaves no session and no sandbox.
// `home` (default A4E_HOME, else the user's home folder) and `now` are injectable for tests.
import { randomBytes } from "node:crypto";
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { defaultHome, loadChecks } from "./config.mjs";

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

const sessionsDir = (home) => join(home, ".a4e", "sessions");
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
  const snapshot = join(home, ".a4e", "rounds", id, role, `round-${two(latest.round)}`, "index.md");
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
export async function prepare({ dir, mode, role = "author", handle, home = defaultHome(), pluginDir = PLUGIN_DIR, now = new Date(), randomHex = cryptoHex } = {}) {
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
export function cleanSessions({ home = defaultHome(), now = new Date() } = {}) {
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
