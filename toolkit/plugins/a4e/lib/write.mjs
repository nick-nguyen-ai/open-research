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
import { createHash, randomBytes } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export const EVALUATION_SCHEMA = "a4e/evaluation@1";
export const SNAPSHOT_MANIFEST = ".a4e-snapshot.json";
const SNAPSHOT_SCHEMA = "a4e/snapshot@1";

// A problem the person (or the skill) can fix: the a4e command prints the message and exits 2.
export class WriteError extends Error {}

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

// The evaluation record of a round whose script checks failed (`evaluate prepare` returned script-findings).
export function evaluationFromFindings({ contribution, type, fingerprint = null, findings }) {
  return {
    schema: EVALUATION_SCHEMA, contribution, type, fingerprint, evaluated: false,
    scriptFailures: unique(findings.map((f) => f.check ?? f.rule)),
    scriptFindings: findings.map(({ file, rule, check, line, message, fix }) => ({ file, rule, ...(check ? { check } : {}), ...(line ? { line } : {}), message, fix })),
    failed: []
  };
}

// The evaluation record of a round the Evaluator answered (`evaluate finish` in evaluator mode).
export function evaluationFromEvaluator({ contribution, type, fingerprint, findings }) {
  const { checks, dimensions, failed, ready_by_checks: readyByChecks, ready: isReady, reviewer } = findings;
  return {
    schema: EVALUATION_SCHEMA, contribution, type, fingerprint, evaluated: true, scriptFailures: [], scriptFindings: [],
    checks, dimensions, failed, ready_by_checks: readyByChecks, ready: isReady, reviewer
  };
}

// Reads an evaluation record a round saved. Throws WriteError when the file is not one.
export function readEvaluation(file) {
  let data;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new WriteError(`${file} is not an evaluation record: save one with --save on evaluate prepare or evaluate finish`);
  }
  const ok = data && data.schema === EVALUATION_SCHEMA && typeof data.type === "string" && typeof data.contribution === "string"
    && Array.isArray(data.scriptFailures) && data.scriptFailures.every((id) => typeof id === "string")
    && Array.isArray(data.failed) && data.failed.every((f) => typeof f?.id === "string" && typeof f?.kind === "string")
    && (data.checks === undefined || Array.isArray(data.checks));
  if (!ok) throw new WriteError(`${file} is not an evaluation record: save one with --save on evaluate prepare or evaluate finish`);
  return data;
}

// True when `inner` is `outer` or inside it (both resolved).
export const isInside = (inner, outer) => {
  const rel = relative(resolve(outer), resolve(inner));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

// Checks a --save path before anything runs: a new file, not inside any of `forbidden` folders. Returns it resolved.
export function checkSavePath(path, forbidden) {
  const file = resolve(path);
  for (const dir of forbidden) {
    if (isInside(file, dir)) throw new WriteError(`--save ${path} is inside ${dir}; save the evaluation outside the work folder and the sandbox, for example under .a4e/write/<id>/`);
  }
  if (existsSync(file)) throw new WriteError(`--save ${path}: ${file} already exists; each round saves to a new file`);
  return file;
}

// Writes an evaluation record to a path checkSavePath accepted (exclusive create; parent folders made).
export function saveEvaluation(file, record) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
}

// ---- snapshots ----------------------------------------------------------------------------------------------------

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

// Every file under `dir` as [{ path (with /), sha256 of the raw bytes }], sorted; `skip` names top-level entries to
// leave out. A symbolic link anywhere is refused: a snapshot holds only plain files.
function filesOf(dir, skip = []) {
  const out = [];
  const walk = (sub) => {
    for (const name of readdirSync(join(dir, sub)).sort()) {
      const rel = sub ? `${sub}/${name}` : name;
      if (!sub && skip.includes(name)) continue;
      const info = lstatSync(join(dir, rel));
      if (info.isSymbolicLink()) throw new WriteError(`${rel} in ${dir} is a symbolic link; a work folder holds plain files only`);
      if (info.isDirectory()) walk(rel);
      else if (info.isFile()) out.push({ path: rel, sha256: sha256(join(dir, rel)) });
      else throw new WriteError(`${rel} in ${dir} is not a file or folder`);
    }
  };
  walk("");
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

const isWorkFolder = (dir) => existsSync(join(dir, "a4e.yaml")) && lstatSync(dir).isDirectory();

// Copies the whole work folder (a4e.yaml included) to `to`, a new folder outside it, byte for byte, with a manifest of
// every file's hash. Returns { to, files }.
export function snapshotWork(workDir, to) {
  const from = resolve(workDir);
  const dest = resolve(to);
  if (!existsSync(from) || !isWorkFolder(from)) throw new WriteError(`${workDir} is not a work folder (no a4e.yaml in it)`);
  if (isInside(dest, from) || isInside(from, dest)) throw new WriteError(`--to ${to} must be outside the work folder, for example .a4e/write/<id>/round-<n>/snapshot`);
  if (existsSync(dest)) throw new WriteError(`--to ${to}: ${dest} already exists; each snapshot goes to a new folder`);
  const files = filesOf(from);
  const staging = `${dest}.${randomBytes(6).toString("hex")}.partial`;
  try {
    for (const f of files) {
      mkdirSync(dirname(join(staging, f.path)), { recursive: true });
      copyFileSync(join(from, f.path), join(staging, f.path));
    }
    mkdirSync(staging, { recursive: true });
    writeFileSync(join(staging, SNAPSHOT_MANIFEST), `${JSON.stringify({ schema: SNAPSHOT_SCHEMA, files }, null, 2)}\n`);
    const copied = filesOf(staging, [SNAPSHOT_MANIFEST]);
    if (JSON.stringify(copied) !== JSON.stringify(files)) throw new WriteError(`the work folder changed while it was copied; nothing was kept, snapshot again`);
    mkdirSync(dirname(dest), { recursive: true });
    renameSync(staging, dest);
  } catch (err) {
    rmSync(staging, { recursive: true, force: true });
    throw err;
  }
  return { to: dest, files: files.length };
}

// Makes the work folder hold exactly what the snapshot holds: every file written back byte for byte, every file the
// snapshot does not have removed, then folders left empty removed. The snapshot is checked against its manifest
// first and the work folder against it after. Returns { files, removed }.
export function restoreWork(workDir, from) {
  const work = resolve(workDir);
  const snap = resolve(from);
  if (!existsSync(work) || !isWorkFolder(work)) throw new WriteError(`${workDir} is not a work folder (no a4e.yaml in it)`);
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(join(snap, SNAPSHOT_MANIFEST), "utf8"));
  } catch {
    throw new WriteError(`${from} is not a snapshot made by work snapshot (no readable ${SNAPSHOT_MANIFEST})`);
  }
  if (manifest?.schema !== SNAPSHOT_SCHEMA || !Array.isArray(manifest.files)) throw new WriteError(`${from} is not a snapshot made by work snapshot`);
  if (JSON.stringify(filesOf(snap, [SNAPSHOT_MANIFEST])) !== JSON.stringify(manifest.files)) {
    throw new WriteError(`the snapshot ${from} changed after it was made; it cannot be restored from`);
  }
  if (!manifest.files.some((f) => f.path === "a4e.yaml")) throw new WriteError(`${from} is not a snapshot of a work folder (no a4e.yaml)`);
  const wanted = new Map(manifest.files.map((f) => [f.path, f.sha256]));
  const current = filesOf(work);
  let removed = 0;
  for (const f of current) {
    if (!wanted.has(f.path)) {
      rmSync(join(work, f.path));
      removed += 1;
    }
  }
  for (const f of manifest.files) {
    const target = join(work, f.path);
    if (current.some((c) => c.path === f.path && c.sha256 === f.sha256)) continue;
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(snap, f.path), target);
  }
  removeEmptyFolders(work, wanted);
  if (JSON.stringify(filesOf(work)) !== JSON.stringify(manifest.files)) throw new WriteError(`the work folder does not match the snapshot after the restore; something else is editing it`);
  return { files: manifest.files.length, removed };
}

// Removes folders under `dir` left with no file, except those that lead to a snapshot file and the work folder's
// own evidence/ and figures/.
function removeEmptyFolders(dir, wanted) {
  const keep = new Set(["evidence", "figures"]);
  const visit = (sub) => {
    for (const name of readdirSync(join(dir, sub))) {
      const rel = sub ? `${sub}/${name}` : name;
      if (!lstatSync(join(dir, rel)).isDirectory()) continue;
      visit(rel);
      if (!sub && keep.has(name)) continue;
      if (readdirSync(join(dir, rel)).length === 0 && ![...wanted.keys()].some((p) => p.startsWith(`${rel}/`))) rmdirSync(join(dir, rel));
    }
  };
  visit("");
}
