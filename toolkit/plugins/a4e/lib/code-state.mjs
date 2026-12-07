// The code state of a live run (M40, N54; Task 60 and its fix round 1): what a dirty tree adds to the commit the run
// names, read with git before the command starts, so the record says whether the code can be rebuilt.
//
// codeOf(plan, git, context) -> { state, notes }:
// - the code version: the origin's address (else the project folder's name, repositoryName) and HEAD;
// - the patch: `git diff HEAD` (no external diff, no text conversion, fixed prefixes), at most 5 MB, UTF-8 text with no
//   binary change, free of scan findings and of the home folder's path, saved as evidence/runs/<id>.patch;
// - the untracked files (git's untracked, not ignored files): each listed with its hash and copied to
//   evidence/code/untracked/<id>/<path>; a file byte for byte the work folder's evidence/code/ copy is listed with
//   `same_as` naming that copy, not copied again. All copies together at most 5 MB.
// Left out of both, and not making the tree dirty: the watch paths, the work folder, the environment, a4e's,
// Claude Code's and the harness's folders (.a4e, .claude, .harness), every a4e-clean-runs/ folder but the run's own,
// every evidence/code/untracked/ folder (earlier runs' copies, which a clean run's fresh folder could hold), git's own
// .gitignore and .gitattributes, and ignored files.
// A credential or settings file by name (CREDENTIAL_NAMES), untracked or changed in the diff, and a changed file in
// one of those folders, is never saved: the tree is dirty and the code cannot be rebuilt, and the reason gives how
// many, never which. So does an untracked file that is not text (counted, never named).
// When the code cannot be rebuilt (`unrebuildable`, the reasons joined), nothing of the code is saved: no patch and
// no copied untracked file (D2); only files listed by `same_as` stay listed.
import { createHash } from "node:crypto";
import { closeSync, lstatSync, openSync, readSync, statSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isTextContent } from "./bytes.mjs";
import { isOwnershipRefusal } from "./git.mjs";
import { homeLines, realOrSelf } from "./home.mjs";
import { checkName, readCapped, scanValue } from "./record.mjs";

// Files whose name marks them as credentials or settings (ruling S3-14, narrowed in fix round 1 so that ordinary
// code such as id_utils.py or credentials_check.py is still captured).
export const CREDENTIAL_NAMES = ".env*, *.pem, id_rsa, id_dsa, id_ecdsa, id_ed25519 (and their .pub), credentials, "
  + "credentials.<json|yaml|yml|toml|ini|txt|csv>, settings.local.json";
const CREDENTIAL_NAME = [
  /^\.env/i, /\.pem$/i, /^id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?$/i, /^credentials(?:\.(?:json|ya?ml|toml|ini|txt|csv))?$/i, /^settings\.local\.json$/i
];
export const isCredentialName = (name) => CREDENTIAL_NAME.some((pattern) => pattern.test(name));
// Folders whose files are never code: a4e's own (.a4e), and Claude Code's and its harness's local state.
export const NOT_CODE_FOLDERS = new Set([".a4e", ".claude", ".harness"]);
// git's own files, which say what git tracks, not what the command computes: a4e work init adds .a4e/ to the
// project's .gitignore.
const GIT_FILES = new Set([".gitignore", ".gitattributes"]);
// The folder clean runs are made in (skills/implement/references/clean-run.md): only the run's own is code.
export const CLEAN_RUNS = "a4e-clean-runs";
// Where writeRun keeps a run's untracked copies, below a work folder's evidence/ (and so below a fresh folder's copy
// of it).
const UNTRACKED_COPIES = ["evidence", "code", "untracked"];
const BINARY_PATCH = /^(?:Binary files .* differ|GIT binary patch)$/m;
const STREAM_CHUNK = 64 * 1024;

// `path` relative to `base`, "/"-separated, or null when it is not inside `base` ("" for `base` itself).
function inside(base, path) {
  const rel = relative(base, path);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  return rel.split(sep).join("/");
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The two paths that differ only in case (and would be one file on Windows and macOS), or null.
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

// The first scan finding, or the first line holding the home folder's path, in `text`: by kind and line, never the text.
export function textProblem(text, { checks, safety, home, platform }) {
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

// True when `folders` (path segments) are a clean run's fresh folder's evidence/code/untracked (a4e-clean-runs/<work
// id>/<run id>/evidence/code/untracked/...): copies of a work folder's untracked copies, made by an older clean-run
// recipe (fix round 2). The work folder's own copies are skipped with the work folder. Anywhere else such a folder is
// an ordinary one: its files are captured, and make the tree dirty.
function inUntrackedCopies(folders) {
  for (let at = folders.indexOf(CLEAN_RUNS); at >= 0; at = folders.indexOf(CLEAN_RUNS, at + 1)) {
    if (UNTRACKED_COPIES.every((s, j) => folders[at + 3 + j] === s)) return true;
  }
  return false;
}

// Why the untracked file at `path` ("/"-separated from the repository's top) is left out of the capture: "folder"
// (a4e's, Claude Code's or the harness's own, another clean run's, or a fresh folder's untracked copies), "git" (git's own
// .gitignore or .gitattributes), "credential" (its name marks a credential or settings file), or null. Only a
// "credential" file still makes the tree dirty.
function leftOut(path, ownRun) {
  const segments = path.split("/");
  const folders = segments.slice(0, -1);
  if (folders.some((s) => NOT_CODE_FOLDERS.has(s))) return "folder";
  if (inUntrackedCopies(folders)) return "folder";
  if (GIT_FILES.has(segments.at(-1))) return "git";
  if (folders.includes(CLEAN_RUNS) && !(ownRun !== null && path.startsWith(`${ownRun}/`))) return "folder";
  if (isCredentialName(segments.at(-1))) return "credential";
  return null;
}

// True when a tracked file changed in the diff may not be saved in a patch: a credential or settings file by name,
// or a file in a4e's, Claude Code's or the harness's folder (fix round 1, Important 2).
const neverInPatch = (path) => {
  const segments = path.split("/");
  return segments.slice(0, -1).some((s) => NOT_CODE_FOLDERS.has(s)) || isCredentialName(segments.at(-1));
};

// The SHA-256 of a file's bytes, read in chunks (never the whole file at once).
function streamHash(abs) {
  const hash = createHash("sha256");
  const buffer = Buffer.alloc(STREAM_CHUNK);
  const fd = openSync(abs, "r");
  try {
    for (let n = readSync(fd, buffer, 0, STREAM_CHUNK, null); n > 0; n = readSync(fd, buffer, 0, STREAM_CHUNK, null)) hash.update(buffer.subarray(0, n));
  } finally {
    closeSync(fd);
  }
  return hash.digest("hex");
}

// The work folder's evidence/code/ file the untracked file at `abs` is a copy of, byte for byte, as { abs, rel }
// (`rel` "/"-separated below evidence/), or null: the one at its path relative to the folder the command runs in, or,
// for a file under that folder's evidence/code/, at its path below it (a clean run's fresh folder holds the work
// folder's evidence/code/ and copies of its script and lock file at the top: skills/implement/references/clean-run.md,
// section 3). Sizes are compared first, then the bytes' hashes, each file read in chunks.
function twinOf(abs, size, plan) {
  const rel = inside(realOrSelf(plan.cwd), abs);
  if (rel === null || rel === "") return null;
  const below = "evidence/code/";
  let own;
  for (const candidate of rel.startsWith(below) ? [rel, rel.slice(below.length)] : [rel]) {
    const twin = join(plan.workDir, "evidence", "code", ...candidate.split("/"));
    const info = statSync(twin, { throwIfNoEntry: false });
    if (!info?.isFile() || info.size !== size) continue;
    own ??= streamHash(abs);
    if (streamHash(twin) === own) return { abs: twin, rel: `code/${candidate}` };
  }
  return null;
}

// The untracked files of the capture (N54, bounded by ruling S3-14): `paths` (git's untracked, not ignored files,
// "/"-separated from the top) less the paths `skipped` (the watch paths, the work folder, the environment) and what
// leftOut leaves out. Returns { listed: [{ path, sha256, same_as }] (twins of the work folder's evidence/code/, not
// copied), copies: [{ path, text }], kept (how many files the capture covers), credentials (how many were left out by
// name), reason (why none is saved) }. Each file to copy must be a regular file with a name every system can hold, of
// a type a contribution holds as text and UTF-8 (the files that are not are counted, never named), free of scan
// findings and of the home folder's path, and all of them together at most 5 MB, else nothing untracked is saved
// and `reason` says why.
function untrackedOf(paths, realTop, skipped, plan, context) {
  const { checks, safety } = context;
  const cwdFromTop = inside(realTop, realOrSelf(plan.cwd));
  const ownRun = cwdFromTop === null ? null : ownCleanRun(cwdFromTop);
  const kept = [];
  let credentials = 0;
  for (const path of [...paths].sort()) {
    const abs = join(realTop, ...path.replace(/\/$/, "").split("/"));
    if (skipped.some((s) => abs === s || inside(s, abs) !== null)) continue;
    const why = leftOut(path.replace(/\/$/, ""), ownRun);
    if (why === "credential") credentials++;
    if (why === null) kept.push({ path, abs });
  }
  const named = (path) => (scanValue(checks, safety, "", path).length ? "an untracked file whose name the safety scan flags" : `the untracked file ${path}`);
  const failed = (reason) => ({ listed: [], copies: [], kept: kept.length, credentials, reason: `${reason}, so no untracked file was saved` });
  const notText = (n) => failed(`${plural(n, "untracked file is", "untracked files are")} not text (a contribution holds Markdown, YAML, JSON, CSV, source code and the like as text)`);
  const listed = [];
  const copies = [];
  let total = 0;
  let nonText = 0;
  for (const { path, abs } of kept) {
    if (path.endsWith("/")) return failed(`${named(path.slice(0, -1))} is a git repository of its own, whose files the capture does not read`);
    // The path goes into the record (listed, or in a reason): a flagged name is never written.
    if (scanValue(checks, safety, "", path).length) return failed("an untracked file whose name the safety scan flags cannot be named in the record");
    const info = lstatSync(abs, { throwIfNoEntry: false });
    if (!info?.isFile()) return failed(`${named(path)} is not a regular file (a link, say)`);
    // Every name the record holds, listed or copied, is one every system can hold (and run finish checks it so).
    try {
      for (const segment of path.split("/")) checkName(segment, safety);
    } catch {
      return failed(`${named(path)} has a name Windows cannot hold`);
    }
    const twin = twinOf(abs, info.size, plan);
    if (twin !== null) {
      listed.push({ path, sha256: checks.hashFile(twin.abs), same_as: twin.rel });
      continue;
    }
    if (!checks.isText(path)) {
      nonText++;
      continue;
    }
    total += info.size;
    if (total > checks.MAX_FILE_BYTES) return failed("the untracked files come to more than 5 MB, the limit for the capture");
    copies.push({ path, abs });
  }
  if (nonText) return notText(nonText);
  const clash = caseCollision(copies.map((c) => c.path));
  if (clash) return failed(`${named(clash[0])} and ${named(clash[1])} differ only in case`);
  for (const c of copies) {
    const bytes = readCapped(c.abs, checks.MAX_FILE_BYTES);
    if (!isTextContent(bytes)) nonText++;
    else c.text = bytes.toString("utf8");
  }
  if (nonText) return notText(nonText);
  for (const c of copies) {
    const problem = textProblem(c.text, context);
    if (problem) return failed(`${named(c.path)} was not saved: ${problem}`);
  }
  return { listed, copies: copies.map(({ path, text }) => ({ path, text })), kept: kept.length, credentials, reason: null };
}

// codeOf(plan, git, context) -> { state, notes }. `plan` gives root, cwd, workDir, watched ([{ rel }]) and environment
// ({ abs }); `git` is a guarded git (lib/git.mjs) run in the folder the command runs in; `context` holds checks,
// safety, home and platform. `state` is JSON (a pending run keeps it): repository, commit, dirty, unrebuildable when
// the code cannot be rebuilt, `patch` (the text to save), `copies` ([{ path, text }] to save) and `listed` ([{ path,
// sha256, same_as }]). Outside a repository, in one with no commit, or where git cannot tell, the code cannot be
// rebuilt from a commit, and the state says so. `notes` are for the person, before the command starts.
export async function codeOf(plan, git, context) {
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
  const diffArgs = ["diff", "HEAD", "--no-ext-diff", "--no-textconv", "--no-color", "--ignore-submodules=dirty"];
  let diff;
  let changedFiles;
  let paths;
  try {
    diff = await git.bytes([...diffArgs, "--src-prefix=a/", "--dst-prefix=b/", "--", ":/", ...excluded], context.checks.MAX_FILE_BYTES);
  } catch (err) {
    if (!err?.tooLarge) return unknown;
    diff = null;
  }
  try {
    // Both sides of a rename, so a credential file renamed to another name is still seen.
    changedFiles = (await git([...diffArgs, "--name-only", "-z", "--no-renames", "--", ":/", ...excluded])).split("\0").filter(Boolean);
    paths = (await git(["ls-files", "-z", "--others", "--exclude-standard", "--full-name", "--", ":/", ...excluded])).split("\0").filter(Boolean);
  } catch {
    return unknown;
  }
  const untracked = untrackedOf(paths, realTop, skipped, plan, context);
  const changed = diff === null || diff.length > 0;
  if (!changed && untracked.kept === 0 && untracked.credentials === 0) return { state: { repository, commit, dirty: false, copies: [], listed: [] }, notes: [] };

  const reasons = [];
  const tracked = changedFiles.filter(neverInPatch).length;
  if (tracked) {
    reasons.push(`${plural(tracked, "changed tracked file is", "changed tracked files are")} a credential or settings file by name (${CREDENTIAL_NAMES}) `
      + "or in .a4e/, .claude/ or .harness/, which the capture never saves, so the uncommitted changes (git diff HEAD) were not saved");
  }
  let patch;
  if (changed && !tracked) {
    const saved = patchOf(diff, context);
    if (saved.reason) reasons.push(saved.reason);
    else patch = saved.text;
  }
  if (untracked.credentials) {
    reasons.push(`${plural(untracked.credentials, "untracked file was", "untracked files were")} left out because `
      + `${untracked.credentials === 1 ? "its name marks it" : "their names mark them"} as a credential or settings file (${CREDENTIAL_NAMES})`);
  }
  if (untracked.reason) reasons.push(untracked.reason);
  if (reasons.length) {
    // Code that cannot be rebuilt keeps nothing saved of it (D2): neither the patch nor a copied untracked file.
    const state = { repository, commit, dirty: true, unrebuildable: reasons.join("; "), copies: [], listed: untracked.listed };
    return { state, notes: [`the code will be recorded as not rebuildable, and none of it saved: ${state.unrebuildable}`] };
  }
  return { state: { repository, commit, dirty: true, ...(patch === undefined ? {} : { patch }), copies: untracked.copies, listed: untracked.listed }, notes: [] };
}

// observed.code from the code state and what writeRun saved ({ patch: abs, untracked: [{ path, abs }] }).
export function codeRecord(state, runId, saved, checks) {
  const code = { repository: state.repository, commit: state.commit, dirty: state.dirty };
  if (saved.patch !== undefined) Object.assign(code, { patch: `runs/${runId}.patch`, patch_sha256: checks.hashFile(saved.patch) });
  const untracked = [...state.listed, ...saved.untracked.map((u) => ({ path: u.path, sha256: checks.hashFile(u.abs) }))]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (untracked.length) code.untracked = untracked;
  if (state.unrebuildable !== undefined) code.unrebuildable = state.unrebuildable;
  return code;
}
