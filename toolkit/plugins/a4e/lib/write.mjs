// The Write skill's mechanics (spec 7.3; M26, M27, N11): whether a revision is kept, whether a draft is ready, the
// evaluation record each round leaves, and the snapshot a discarded revision is restored from. The skill decides
// none of these by impression: it runs `a4e revision` and `a4e work snapshot|restore`, which call this file.
//
// An Evaluation is what one round of the Write skill found (ruling C4: the script failures, then the bundle's
// `evaluate` result as `evaluate finish` returns it):
//   { scriptFailures: string[], scriptFindings?: finding[], checks?, dimensions?, failed: [{ id, kind, fix? }], ... }
// `scriptFailures` holds the id of every script finding (its check, or its rule when it has no check). `checks` and
// `dimensions` are present only when the Evaluator ran: when a script check fails, `evaluate prepare` refuses and no
// reviewer check is answered, so an Evaluation without `checks` says nothing about the reviewer checks.
//
// A saved record also says which draft and which standard it is about: `contribution`, `type`, `fingerprint` (the
// work folder's content fingerprint when it was evaluated), `draft` (the hash of each draft file then) and `rest` (one
// hash of everything else the fingerprint covers: runs, results, figures, other evidence), `standard`
// ({ criteria_version, sha256 }) and, when the Evaluator ran, `applicable` (the reviewer checks it was asked).
// `bindRecord` checks these against the work folder and the plugin's standard as they are now. `draft` binds a
// snapshot to the round it belongs to; `rest` tells `revision` that the evidence changed between two rounds, when
// the rounds cannot be compared. That ties a record to a draft and a standard; it cannot prove that an Evaluator
// wrote the answers in it, which is the same limit a scorecard has.
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

export const EVALUATION_SCHEMA = "a4e/evaluation@1";
export const SNAPSHOT_MANIFEST = ".a4e-snapshot.json";
const SNAPSHOT_SCHEMA = "a4e/snapshot@1";
const FINGERPRINT = /^v1:[0-9a-f]{64}$/;

// The files of a work folder the Write skill edits: the draft. A snapshot holds these and nothing else, so a restore
// never touches what Implement or the person put in the folder (a4e.yaml, evidence/runs/, evidence/results/,
// figures/, artifacts), even when it was added after the snapshot.
export const DRAFT_FILES = ["index.md", "evidence/claims.yaml", "evidence/references.yaml"];

// A problem the person (or the skill) can fix: the a4e command prints the message and exits 2.
export class WriteError extends Error {}
// A refusal of a well-formed request (a value the safety scan flags, a snapshot of another work folder): exit 1.
export class WriteRefusal extends WriteError {
  refusal = true;
}

const unique = (list) => [...new Set(list)];
const failingIds = (e) => new Set([...(e.scriptFailures ?? []), ...(e.failed ?? []).map((f) => f.id)]);
// The reviewer checks and dimensions the Evaluator answered in `e`, or null when it did not run.
const answered = (e) => (Array.isArray(e.checks) ? new Set([...e.checks.map((c) => c.id), ...Object.keys(e.dimensions ?? {})]) : null);

// Whether a revision is kept (M26). `before` is the evaluation of the draft as last kept, `after` that of the
// revision; `mustPass` the must-pass ids of the type (its must-pass checks, and its dimensions when the type has
// minimums). Kept when no must-pass id that passed in `before` fails in `after`, and at least one id failing in
// `before` passes in `after`. Two readings make "passed" and "passes" exact:
// - a reviewer check or dimension passed or passes only in an evaluation where the Evaluator answered it, so a
//   revision that clears a script failure and lets the Evaluator run for the first time is not blamed for the
//   reviewer checks it now fails, and a revision that breaks a script check cannot claim reviewer checks it never
//   had answered;
// - every script check is must-pass (spec 8: all listed checks are, unless marked advisory), so a script finding in
//   `after` that `before` did not have is a regression even when its id is a rule's name rather than a check's.
// Returns { keep, reason }; the reason names the regressed ids, or the unchanged ones when nothing was resolved.
export function keepRevision(before, after, mustPass) {
  const reviewerIds = new Set([...(answered(before) ?? []), ...(answered(after) ?? []), ...[before, after].flatMap((e) => (e.failed ?? []).map((f) => f.id))]);
  const known = (e, id) => !reviewerIds.has(id) || answered(e)?.has(id) === true;
  const failedBefore = failingIds(before);
  const failedAfter = failingIds(after);
  const blocking = new Set([...mustPass, ...(after.scriptFailures ?? [])]);
  const regressed = [...blocking].filter((id) => known(before, id) && !failedBefore.has(id) && failedAfter.has(id));
  const resolved = [...failedBefore].filter((id) => known(after, id) && !failedAfter.has(id));
  const list = (ids) => ids.join(", ");
  if (regressed.length) {
    const also = resolved.length ? `, although it resolves ${list(resolved)}` : "";
    return { keep: false, reason: `${list(regressed)} passed before and ${regressed.length === 1 ? "fails" : "fail"} now${also}` };
  }
  if (!resolved.length) {
    if (!failedBefore.size) return { keep: false, reason: "the draft before had no failed item for a revision to resolve" };
    const unanswered = [...failedBefore].filter((id) => !known(after, id));
    const still = [...failedBefore].filter((id) => known(after, id));
    const parts = [...(still.length ? [`still failing: ${list(still)}`] : []), ...(unanswered.length ? [`not answered this round: ${list(unanswered)}`] : [])];
    return { keep: false, reason: `no failed item is resolved; ${parts.join("; ")}` };
  }
  return { keep: true, reason: `resolves ${list(resolved)}, and nothing that passed before fails now` };
}

// Whether a draft is ready (M27), from an Evaluation and the type's configuration: no script failure, the Evaluator
// ran, no must-pass check failed and, when `dimension_minimums` is not null, no dimension below its minimum. A failed
// item of kind `dimension` in the evaluation counts whatever the configuration says, since `evaluate` lists one only
// against a minimum. Never reads a scorecard or `combine`'s decision. Returns { ready, missing: [{ id, kind, fix }] },
// `missing` in the order: script findings, the Evaluator, failed checks, dimensions.
export function ready(evaluation, typeConfig) {
  const missing = [];
  const add = (item) => {
    if (!missing.some((m) => m.id === item.id && m.kind === item.kind)) missing.push(item);
  };
  for (const id of evaluation.scriptFailures ?? []) {
    const finding = (evaluation.scriptFindings ?? []).find((f) => (f.check ?? f.rule) === id);
    add({ id, kind: "script", fix: finding?.fix ?? `fix what the script checks report for ${id}` });
  }
  if (!Array.isArray(evaluation.checks)) {
    add({ id: "evaluator", kind: "evaluator", fix: "the Evaluator has not answered the reviewer checks: it runs once every script check passes" });
  }
  for (const f of evaluation.failed ?? []) add({ id: f.id, kind: f.kind === "dimension" ? "dimension" : "check", fix: f.fix });
  for (const c of evaluation.checks ?? []) if (c.must_pass && c.result === "fail") add({ id: c.id, kind: "check", fix: "see the Evaluator's answer for this check" });
  const minimums = typeConfig?.dimension_minimums;
  if (minimums) {
    for (const [name, minimum] of Object.entries(minimums)) {
      const score = evaluation.dimensions?.[name];
      if (Number.isInteger(score) && minimum != null && score < minimum) add({ id: name, kind: "dimension", fix: `raise ${name} from ${score} to at least ${minimum}` });
    }
  }
  return { ready: missing.length === 0, missing };
}

// The must-pass ids of a type in a loaded standard: every must-pass check of every type and of the type, and the
// dimensions with a minimum. Includes checks that apply only in some cases (compares_items): an id that does not
// apply is never answered, so it never passes or fails.
export function mustPassIds(standard, typeCfg) {
  const checks = [...standard.common, ...typeCfg.checks].filter((c) => c.must_pass).map((c) => c.id);
  return new Set([...checks, ...Object.keys(typeCfg.dimension_minimums ?? {})]);
}

const standardOf = (standard) => ({ criteria_version: standard.version.criteria_version, sha256: standard.sha256 });
const HEX64 = /^[0-9a-f]{64}$/;

// The draft and the rest of a folder's content manifest (the bundle's `manifest`: [{ path, sha256 }], the hashes the
// fingerprint is made of): { draft: { path: sha256 } for each draft file present, rest: sha256 of the other entries }.
export function contentOf(manifest) {
  const isDraft = (e) => DRAFT_FILES.includes(e.path);
  return {
    draft: Object.fromEntries(manifest.filter(isDraft).map((e) => [e.path, e.sha256])),
    rest: createHash("sha256").update(JSON.stringify(manifest.filter((e) => !isDraft(e)))).digest("hex")
  };
}

// True when two { path: sha256 } maps of draft files are the same files with the same hashes.
export const sameDraft = (a, b) => {
  const keys = Object.keys(a).sort();
  return JSON.stringify(keys) === JSON.stringify(Object.keys(b).sort()) && keys.every((k) => a[k] === b[k]);
};

// The evaluation record of a round whose script checks failed (`evaluate prepare` returned script-findings).
// `manifest` is the folder's content manifest when `fingerprint` was taken.
export function evaluationFromFindings({ contribution, type, fingerprint, manifest, standard, findings }) {
  return {
    schema: EVALUATION_SCHEMA, contribution, type, fingerprint, ...contentOf(manifest), standard: standardOf(standard), evaluated: false,
    scriptFailures: unique(findings.map((f) => f.check ?? f.rule)),
    scriptFindings: findings.map(({ file, rule, check, line, message, fix }) => ({ file, rule, ...(check ? { check } : {}), ...(line ? { line } : {}), message, fix })),
    failed: []
  };
}

// The evaluation record of a round the Evaluator answered (`evaluate finish` in evaluator mode), from its session.
export function evaluationFromEvaluator({ session, findings }) {
  const { checks, dimensions, failed, ready_by_checks: readyByChecks, ready: isReady, reviewer } = findings;
  return {
    schema: EVALUATION_SCHEMA, contribution: session.contribution_id, type: session.type, fingerprint: session.fingerprint,
    ...contentOf(session.manifest), standard: { criteria_version: session.criteria_version, sha256: session.standard_sha256 }, evaluated: true,
    applicable: session.applicable.filter((c) => c.kind === "reviewer").map((c) => c.id),
    scriptFailures: [], scriptFindings: [], checks, dimensions, failed, ready_by_checks: readyByChecks, ready: isReady, reviewer
  };
}

// Reads an evaluation record a round saved. Throws WriteError naming what is wrong with the file.
export function readEvaluation(file, label = file) {
  const refuse = (why) => new WriteError(`${label} ${why}`);
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw refuse("cannot be read: name a file that --save wrote");
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw refuse("is not JSON, so it is not an evaluation record: save one with --save on evaluate prepare or evaluate finish");
  }
  if (data === null || typeof data !== "object" || Array.isArray(data) || data.schema !== EVALUATION_SCHEMA) {
    throw refuse(`is not an evaluation record (no "schema": "${EVALUATION_SCHEMA}"): save one with --save on evaluate prepare or evaluate finish`);
  }
  const problems = [];
  if (typeof data.contribution !== "string" || data.contribution === "") problems.push("no contribution");
  if (typeof data.type !== "string" || data.type === "") problems.push("no type");
  if (typeof data.fingerprint !== "string" || !FINGERPRINT.test(data.fingerprint)) problems.push("no fingerprint of the draft");
  if (data.draft === undefined && data.rest === undefined && !problems.length) {
    throw refuse("was saved by an earlier version of a4e (it has no hashes of the draft files and the evidence); evaluate the work folder again with --save and start from that record as the kept round");
  }
  const draft = data.draft;
  if (draft === null || typeof draft !== "object" || Array.isArray(draft) || !Object.entries(draft).every(([k, v]) => DRAFT_FILES.includes(k) && HEX64.test(v))) problems.push("no hashes of the draft files");
  if (typeof data.rest !== "string" || !HEX64.test(data.rest)) problems.push("no hash of the evidence");
  if (typeof data.standard?.criteria_version !== "string" || typeof data.standard?.sha256 !== "string") problems.push("no standard version and hash");
  if (!Array.isArray(data.scriptFailures) || !data.scriptFailures.every((id) => typeof id === "string")) problems.push("no list of script failures");
  if (!Array.isArray(data.failed) || !data.failed.every((f) => typeof f?.id === "string" && typeof f?.kind === "string")) problems.push("no list of failed items");
  if (typeof data.evaluated !== "boolean") problems.push("no evaluated field");
  else if (data.evaluated) {
    if (!Array.isArray(data.checks) || !data.checks.every((c) => typeof c?.id === "string")) problems.push("evaluated is true but there is no list of answered checks");
    if (!Array.isArray(data.applicable) || !data.applicable.every((id) => typeof id === "string")) problems.push("evaluated is true but there is no list of the checks the Evaluator was asked");
    if (data.scriptFailures?.length) problems.push("evaluated is true but script failures are listed");
  } else if (data.checks !== undefined) problems.push("evaluated is false but checks are listed");
  if (problems.length) throw refuse(`is not a usable evaluation record: ${problems.join("; ")}; evaluate the work folder again with --save and start from that record as the kept round`);
  return data;
}

// Checks that a record is about this draft and this standard. `now` is { contribution, type, fingerprint (or null
// when the record need not be the folder's current content), standard, applicable (the reviewer check ids that
// apply now, or null), typeReviewerIds, alwaysReviewerIds }. Throws WriteError with the true cause.
export function bindRecord(record, label, now) {
  if (record.contribution !== now.contribution) {
    throw new WriteError(`${label} is an evaluation of ${record.contribution}, not of the work folder ${now.contribution}; name a record of this draft`);
  }
  if (record.standard.criteria_version !== now.standard.criteria_version || record.standard.sha256 !== now.standard.sha256) {
    throw new WriteError(`${label} was evaluated under version ${record.standard.criteria_version} of the standard (hash ${record.standard.sha256.slice(0, 12)}), and the plugin now has version ${now.standard.criteria_version} (hash ${now.standard.sha256.slice(0, 12)}); evaluate the draft again`);
  }
  if (now.type !== undefined && record.type !== now.type) {
    throw new WriteError(`${label} is an evaluation of a ${record.type}, and the draft is now a ${now.type}; evaluate the draft again`);
  }
  if (now.fingerprint !== null && now.fingerprint !== undefined && record.fingerprint !== now.fingerprint) {
    throw new WriteError(`${label} is not an evaluation of the work folder as it is now: the folder changed after it was evaluated (its fingerprint differs); evaluate the draft again`);
  }
  if (record.evaluated) {
    const asked = new Set(record.applicable);
    const strange = record.applicable.filter((id) => !now.typeReviewerIds.has(id));
    if (strange.length) throw new WriteError(`${label} lists ${strange.join(", ")} among the checks asked, which are not reviewer checks of a ${record.type}; evaluate the draft again`);
    const left = [...now.alwaysReviewerIds].filter((id) => !asked.has(id));
    if (left.length) throw new WriteError(`${label} does not cover the reviewer checks every ${record.type} is asked: ${left.join(", ")} missing; evaluate the draft again`);
    if (now.applicable) {
      const missing = now.applicable.filter((id) => !asked.has(id));
      const extra = record.applicable.filter((id) => !now.applicable.includes(id));
      if (missing.length || extra.length) throw new WriteError(`${label} was asked other reviewer checks than apply to the draft now (${[...missing.map((id) => `${id} not asked`), ...extra.map((id) => `${id} does not apply`)].join(", ")}); evaluate the draft again`);
    }
    const answeredIds = new Set(record.checks.map((c) => c.id));
    const unanswered = record.applicable.filter((id) => !answeredIds.has(id));
    if (unanswered.length) throw new WriteError(`${label} has no answer for ${unanswered.join(", ")}; evaluate the draft again`);
  }
}

// `path` with every folder that exists resolved through links and junctions (realpath), the rest joined on, so an
// inside check cannot be got past with a junction or a link.
export function realPath(path) {
  let at = resolve(path);
  const rest = [];
  for (;;) {
    try {
      return join(realpathSync.native(at), ...rest);
    } catch {
      const up = dirname(at);
      if (up === at) return join(at, ...rest);
      rest.unshift(basename(at));
      at = up;
    }
  }
}

// True when `inner` is `outer` or inside it, both read through realPath.
export const isInside = (inner, outer) => {
  const rel = relative(realPath(outer), realPath(inner));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

// Checks a --save path before anything runs: a new file, not inside any of `forbidden` folders. Returns it resolved.
export function checkSavePath(path, forbidden, label = path) {
  const file = resolve(path);
  for (const dir of forbidden) {
    if (isInside(file, dir)) throw new WriteError(`--save ${label} is inside the work folder or the sandbox; save the evaluation outside them, for example under .a4e/write/<id>/`);
  }
  if (existsSync(file)) throw new WriteError(`--save ${label} already exists; each round saves to a new file`);
  return file;
}

// Writes an evaluation record to a path checkSavePath accepted (exclusive create; parent folders made). A failure is
// a WriteError naming only the file label and the error code, never the raw message.
export function saveEvaluation(file, record, label = file) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
  } catch (err) {
    throw new WriteError(`the evaluation record could not be written to ${label} (${err?.code ?? "write failed"})`);
  }
}

// ---- snapshots ----------------------------------------------------------------------------------------------------

// The next step for a file the system would not let the command read or write: most often another program has it
// open (on Windows, an editor or a sync tool can hold a file with no sharing).
export const HELD_OPEN = "if another program has it open, close it and run the command again";
const fsFailure = (what, err, next = HELD_OPEN) => new WriteError(`${what} (${err?.code ?? "file system error"}); ${next}`);
// A file system error met while reading `label`, as a WriteError with the error code and the next step, never the
// raw message (which quotes the full path). A WriteError passes through.
export const unreadable = (label, err) => (err instanceof WriteError ? err : new WriteError(`${label} could not be read (${err?.code ?? "file system error"}); ${HELD_OPEN}`));
const sha256 = (file, label = basename(file)) => {
  try {
    return createHash("sha256").update(readFileSync(file)).digest("hex");
  } catch (err) {
    throw unreadable(label, err);
  }
};

// Every file under `dir` as [{ path (with /), sha256 of the raw bytes }], sorted, and every folder as a list of
// paths; `skip` names top-level entries to leave out. A symbolic link anywhere is refused: a work folder holds plain
// files only.
function treeOf(dir, skip = []) {
  const files = [];
  const folders = [];
  const walk = (sub) => {
    let names;
    try {
      names = readdirSync(join(dir, sub)).sort();
    } catch (err) {
      throw unreadable(sub || "the folder", err);
    }
    for (const name of names) {
      const rel = sub ? `${sub}/${name}` : name;
      if (!sub && skip.includes(name)) continue;
      let info;
      try {
        info = lstatSync(join(dir, rel));
      } catch (err) {
        throw unreadable(rel, err);
      }
      if (info.isSymbolicLink()) throw new WriteError(`${rel} in the folder is a symbolic link; a work folder holds plain files only: replace it with the file itself and run the command again`);
      if (info.isDirectory()) {
        folders.push(rel);
        walk(rel);
      } else if (info.isFile()) files.push({ path: rel, sha256: sha256(join(dir, rel), rel) });
      else throw new WriteError(`${rel} in the folder is not a file or folder: remove it and run the command again`);
    }
  };
  walk("");
  const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return { files: files.sort((a, b) => order(a.path, b.path)), folders: folders.sort(order) };
}

const isWorkFolder = (dir) => {
  try {
    return lstatSync(dir).isDirectory() && lstatSync(join(dir, "a4e.yaml")).isFile();
  } catch {
    return false;
  }
};

// The draft files of a work folder as [{ path, sha256 }], each a plain file.
function draftOf(dir) {
  const out = [];
  for (const path of DRAFT_FILES) {
    let info;
    try {
      info = lstatSync(join(dir, path));
    } catch {
      continue;
    }
    if (!info.isFile()) throw new WriteError(`${path} in the work folder is not a plain file: replace it with the file itself and run the command again`);
    out.push({ path, sha256: sha256(join(dir, path), path) });
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

// Copies the draft files of a work folder (DRAFT_FILES) to `to`, a new folder outside it, byte for byte, with a
// manifest naming the contribution and every file's hash. A snapshot is bound to its work folder and to the draft
// files it holds, never to the whole folder, so evidence added later does not make it unusable. Returns { to, files }.
export function snapshotWork(workDir, to, { contribution }) {
  const from = resolve(workDir);
  const dest = resolve(to);
  if (!isWorkFolder(from)) throw new WriteError(`the work folder is not one (no a4e.yaml in it): name the folder work init printed`);
  if (isInside(dest, from) || isInside(from, dest)) throw new WriteError(`--to must be outside the work folder, for example .a4e/write/<id>/round-<n>/snapshot`);
  if (existsSync(dest)) throw new WriteError(`--to names a folder that already exists; each snapshot goes to a new folder`);
  const files = draftOf(from);
  const staging = `${dest}.${randomBytes(6).toString("hex")}.partial`;
  try {
    mkdirSync(staging, { recursive: true });
    for (const f of files) {
      mkdirSync(dirname(join(staging, f.path)), { recursive: true });
      copyFileSync(join(from, f.path), join(staging, f.path));
    }
    writeFileSync(join(staging, SNAPSHOT_MANIFEST), `${JSON.stringify({ schema: SNAPSHOT_SCHEMA, contribution, files }, null, 2)}\n`);
    if (JSON.stringify(treeOf(staging, [SNAPSHOT_MANIFEST]).files) !== JSON.stringify(files)) throw new WriteError(`the draft changed while it was copied; nothing was kept, snapshot again`);
    renameSync(staging, dest);
  } catch (err) {
    rmSync(staging, { recursive: true, force: true });
    if (err instanceof WriteError) throw err;
    throw fsFailure("the snapshot could not be written; nothing was kept", err);
  }
  return { to: dest, files: files.length };
}

// Reads and verifies a snapshot: its manifest, and every file against it. Returns the manifest.
export function readSnapshot(from) {
  const snap = resolve(from);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(snap, SNAPSHOT_MANIFEST), "utf8"));
  } catch (err) {
    if (err?.code && err.code !== "ENOENT" && err.code !== "ENOTDIR") throw unreadable(`the snapshot's ${SNAPSHOT_MANIFEST}`, err);
    throw new WriteError(`the snapshot folder was not made by work snapshot (no readable ${SNAPSHOT_MANIFEST}); name the folder work snapshot wrote`);
  }
  if (manifest?.schema !== SNAPSHOT_SCHEMA || typeof manifest.contribution !== "string" || !Array.isArray(manifest.files)
    || !manifest.files.every((f) => DRAFT_FILES.includes(f?.path) && typeof f.sha256 === "string")) {
    throw new WriteError(`the snapshot folder was not made by this version of work snapshot; snapshot the work folder again to a new folder`);
  }
  if (JSON.stringify(treeOf(snap, [SNAPSHOT_MANIFEST]).files) !== JSON.stringify(manifest.files)) {
    throw new WriteError(`the snapshot changed after it was made; it cannot be restored from: name an unchanged snapshot, or snapshot the work folder again to a new folder`);
  }
  return manifest;
}

// Puts the draft files of a snapshot back in the work folder, byte for byte; a draft file the snapshot does not hold
// is removed. Nothing else in the folder is touched. The restored folder is built beside the work folder, checked,
// then swapped in, so a failure leaves the folder as it was. Refuses a snapshot inside the work folder (or the work
// folder inside it) and, as a WriteRefusal, a snapshot of another contribution. Returns { files, removed: [path],
// leftover? }: `leftover` names the old copy of the folder when it could not be removed after the swap. `rename` and
// `remove` are injected by tests to make the swap fail.
export function restoreWork(workDir, from, { contribution, rename = renameSync, remove = (path) => rmSync(path, { recursive: true, force: true }) }) {
  const work = resolve(workDir);
  const snap = resolve(from);
  if (!isWorkFolder(work)) throw new WriteError(`the work folder is not one (no a4e.yaml in it): name the folder work init printed`);
  if (isInside(snap, work) || isInside(work, snap)) {
    // `snapshotInside` lets revision's discard give a next step that still works once the snapshot is moved.
    throw Object.assign(new WriteError(`the snapshot is inside the work folder (or holds it); a snapshot is restored only from outside the folder: move it out and name it there`), { snapshotInside: true });
  }
  const manifest = readSnapshot(snap);
  if (manifest.contribution !== contribution) {
    throw new WriteRefusal(`the snapshot is of the work folder ${manifest.contribution}, not of ${contribution}; nothing was restored; name the snapshot of this work folder`);
  }
  const current = treeOf(work);
  const wanted = new Map(manifest.files.map((f) => [f.path, f.sha256]));
  const removed = current.files.filter((f) => DRAFT_FILES.includes(f.path) && !wanted.has(f.path)).map((f) => f.path);
  const expected = [...current.files.filter((f) => !DRAFT_FILES.includes(f.path)), ...manifest.files]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const tag = randomBytes(6).toString("hex");
  const staging = join(dirname(work), `.${basename(work)}.restore-${tag}`);
  const old = join(dirname(work), `.${basename(work)}.before-restore-${tag}`);
  try {
    mkdirSync(staging);
    for (const folder of current.folders) mkdirSync(join(staging, folder), { recursive: true });
    for (const f of current.files) if (!DRAFT_FILES.includes(f.path)) copyFileSync(join(work, f.path), join(staging, f.path));
    for (const f of manifest.files) {
      mkdirSync(dirname(join(staging, f.path)), { recursive: true });
      copyFileSync(join(snap, f.path), join(staging, f.path));
    }
    if (JSON.stringify(treeOf(staging).files) !== JSON.stringify(expected)) throw new WriteError("the restored copy does not match the snapshot; nothing was restored, restore again");
    if (JSON.stringify(treeOf(work).files) !== JSON.stringify(current.files)) throw new WriteError("the work folder changed during the restore; nothing was restored, restore again");
  } catch (err) {
    rmSync(staging, { recursive: true, force: true });
    if (err instanceof WriteError) throw err;
    throw fsFailure("the restore could not build the restored copy; nothing was restored", err);
  }
  try {
    rename(work, old);
  } catch (err) {
    rmSync(staging, { recursive: true, force: true });
    throw fsFailure("the work folder could not be replaced; nothing was restored", err);
  }
  try {
    rename(staging, work);
  } catch (err) {
    try {
      renameSync(old, work);
    } catch (back) {
      throw fsFailure(`the restored copy could not be put in place, and the work folder could not be moved back: it is now ${basename(old)} beside the work folder's place; rename it back by hand`, back, "rename it back, then run the command again");
    }
    rmSync(staging, { recursive: true, force: true });
    throw fsFailure("the restored copy could not be put in place; the work folder is as it was, nothing was restored", err);
  }
  try {
    remove(old);
  } catch {
    return { files: manifest.files.length, removed, leftover: old };
  }
  return { files: manifest.files.length, removed };
}
