// The code state of a live run (M40, N54; Task 60 and its fix round 1): what a dirty tree adds to the commit the run
// names, read with git before the command starts, so the record says whether the code can be rebuilt.
//
// codeOf(plan, git, context) -> { state, notes }:
// - the code version: the origin's address (else the project folder's name, repositoryName) and HEAD;
// - the patch: `git diff HEAD` (no external diff, no text conversion, fixed prefixes), at most 5 MB, UTF-8 text with no
//   binary change, free of scan findings and of the home folder's path, saved as evidence/runs/<id>.patch;
// - the untracked files (git's untracked, not ignored files): each listed with its hash and copied to
//   evidence/code/untracked/<id>/<path>, every one of them, a file byte for byte one of the work folder's
//   evidence/code/ included (Task 61 fix round 1: a record never points at a file a later step may change). All
//   copies together at most 5 MB.
// Left out of both, and not making the tree dirty: the watch paths, the work folder, the environment, a4e's,
// Claude Code's and the harness's folders (.a4e, .claude, .harness), and ignored files.
// Left out of the capture, but making the tree dirty, counted (`untracked_elsewhere`) and never named (fix wave F1):
// every a4e-clean-runs/ folder but the run's own, every evidence/code/untracked/ folder of a clean run's fresh folder
// (earlier runs' copies) and git's own .gitignore and .gitattributes. Whether the tree is dirty is git's answer less
// only the tool-state folders, never the capture's path matching, so a record never says dirty: false while an
// untracked file of the project was left out.
// A credential or settings file by name (CREDENTIAL_NAMES), untracked or changed in the diff, and a changed file in
// one of those folders, is never saved: the tree is dirty and the code cannot be rebuilt, and the reason gives how
// many, never which. So does an untracked file that is not text (counted, never named), unless it is byte for byte
// the file at the same path in the work folder's evidence/code/ (Task 61 fix round 2): that file is already in the
// contribution's evidence, under its checks, so its copy adds nothing unscanned. A binary file cannot be scanned for
// a secret, which is why no other is saved.
// A clean run (one whose working folder is its own fresh folder, a4e-clean-runs/<work id>/<run id>/ below the
// repository's top or the project folder, known by file identity, or a folder inside it) is built only from what was
// copied into that fresh folder, so its untracked capture is the fresh folder alone (Task 61 fix round 3): an untracked
// file elsewhere in the repository, a credential by name or a file that is not text included, is neither copied nor a
// reason the code cannot be rebuilt. It still makes the tree dirty, and the record counts such files
// (`untracked_elsewhere`), never naming them. The patch rules are the same for every run.
// When the code cannot be rebuilt (`unrebuildable`, the reasons joined), nothing of the code is saved: no patch and
// no untracked file, listed or copied (D2).
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isTextContent } from "./bytes.mjs";
import { canonicalPath, pathBelow } from "./canonical.mjs";
import { checkFolderWay, isPlainFileIn } from "./contained.mjs";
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

// `path` relative to `base`, "/"-separated, or null when it is not inside `base` ("" for `base` itself).
function inside(base, path) {
  const rel = relative(base, path);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  return rel.split(sep).join("/");
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The sha256 of bytes as they are (a binary copy is compared byte for byte, never with line endings normalised).
export const bytesHash = (bytes) => createHash("sha256").update(bytes).digest("hex");

// The path below the work folder's evidence/code/ that holds `bytes` (the untracked file `abs`) byte for byte, or
// null. Tried at the file's path from `base` and at that path less a leading evidence/code/. `base` is the project
// (the folder holding .a4e), from which work copy-code stores a file under evidence/code/, or a clean run's fresh
// folder, which keeps its copy of the work folder's code under its own evidence/code/ (Task 61 fix round 4, Minor 1:
// never the folder the command runs in, which may be a subfolder). A twin must be a plain file reached with no link
// below the work folder (fix round 4): a link there could make any file of the project, unscanned, its own twin.
function twinOf(abs, bytes, plan, base) {
  const rel = inside(base, abs);
  if (rel === null || rel === "") return null;
  const below = "evidence/code/";
  const code = join(plan.workDir, "evidence", "code");
  for (const candidate of rel.startsWith(below) ? [rel, rel.slice(below.length)] : [rel]) {
    const twin = join(code, ...candidate.split("/"));
    if (!isPlainFileIn({ workDir: plan.workDir, root: code, file: twin })) continue;
    if (lstatSync(twin).size !== bytes.length) continue;
    if (readFileSync(twin).equals(bytes)) return candidate;
  }
  return null;
}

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

// The run's own fresh folder, by file identity (Task 61 fix round 5): <base>/a4e-clean-runs/<work id>/<run id>, the
// base being the repository's top (`realTop`) or the project folder (the folder holding .a4e, the same folder when
// the project is the repository), built from the work folder's id and the run's id, never from the text of the
// folder the command runs in. It is the run's own only when it is a real folder reached with no link below the base
// (lib/contained.mjs) and the folder the command runs in is that folder, or a folder inside it, by device and file
// number: so another case, an 8.3 short name or a subst drive in the typed path changes nothing. Returns its path
// from the top, "/"-separated and spelled as the folders list it (canonicalPath), or null: the ids or an identity
// cannot be read, or the command runs elsewhere (fail closed: not a clean run).
function freshFolderOf(plan, realTop, realCwd) {
  const workId = basename(plan.workDir ?? "");
  if (!workId || typeof plan.runId !== "string" || !plan.runId) return null;
  const refuse = (message) => new Error(message);
  for (const base of new Set([realTop, canonicalPath(realOrSelf(plan.root))])) {
    const folder = join(base, CLEAN_RUNS, workId, plan.runId);
    try {
      checkFolderWay({ workDir: base, root: base, dir: folder, refuse });
    } catch {
      continue;
    }
    if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) continue;
    if (pathBelow(folder, realCwd) === null) continue;
    const fromTop = inside(realTop, canonicalPath(folder));
    if (fromTop) return fromTop;
  }
  return null;
}

// For a run that is not a clean run, the a4e-clean-runs/ folder its working folder is in, "/"-separated from the top
// (the folder two levels below a4e-clean-runs, or the working folder when it is less deep: another run's fresh folder,
// say), whose files the capture keeps as ordinary untracked files (fix round 3); null when its path from the top
// holds no a4e-clean-runs folder.
function cleanRunsFolderOf(cwdFromTop) {
  const segments = cwdFromTop.split("/");
  const at = segments.indexOf(CLEAN_RUNS);
  return at < 0 ? null : segments.slice(0, at + 3).join("/");
}

// True when the folder the command runs in is inside the a4e-clean-runs/ folder below the top or the project folder
// by file identity, whatever its typed path shows.
const inCleanRunsByIdentity = (plan, realTop, realCwd) =>
  [realTop, realOrSelf(plan.root)].some((base) => pathBelow(join(base, CLEAN_RUNS), realCwd) !== null);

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

// True when the file at `path` ("/"-separated) is in a4e's, Claude Code's or the harness's folder (.a4e, .claude,
// .harness) at any depth: the only untracked files that never make the tree dirty (fix wave F1). The test reads the
// names git gives, never a path built from the folder the command runs in.
export const inToolFolder = (path) => path.split("/").slice(0, -1).some((s) => NOT_CODE_FOLDERS.has(s));

// The bounds of the code a4e keeps, shared by the run's capture of untracked files and by `work copy-code`
// (lib/code-copy.mjs, which adds rules of its own): why the file at `path` ("/"-separated, from the repository's top
// or from the project folder) is not code, or null. "own-folder": in a4e's, Claude Code's or the harness's folder
// (.a4e, .claude, .harness); "untracked-copies": in a clean run's fresh folder's evidence/code/untracked/; "git": git's
// own .gitignore or .gitattributes; "clean-run": in an a4e-clean-runs/ folder other than `ownRun` (the fresh folder the
// command runs in, if any); "credential": its name marks a credential or settings file. Only an "own-folder" file
// leaves the tree clean (fix wave F1); the others are counted, or for a credential, named in a reason by count.
export function notCode(path, ownRun = null) {
  const segments = path.split("/");
  const folders = segments.slice(0, -1);
  if (inToolFolder(path)) return "own-folder";
  if (inUntrackedCopies(folders)) return "untracked-copies";
  if (GIT_FILES.has(segments.at(-1))) return "git";
  if (folders.includes(CLEAN_RUNS) && !(ownRun !== null && path.startsWith(`${ownRun}/`))) return "clean-run";
  if (isCredentialName(segments.at(-1))) return "credential";
  return null;
}

// True when a tracked file changed in the diff may not be saved in a patch: a credential or settings file by name,
// or a file in a4e's, Claude Code's or the harness's folder (fix round 1, Important 2).
const neverInPatch = (path) => inToolFolder(path) || isCredentialName(path.split("/").at(-1));

// Where the folder the command runs in sits in the repository whose top is `realTop`: { fresh (the run's own fresh
// folder from the top, or null: not a clean run), ownRun (the a4e-clean-runs/ folder whose files are the run's own,
// or null), reason (null, or why the run's own files are not known) }. The folder is spelled as the folders list it
// (canonicalPath); a top spelled another way above (a subst drive) is found by file identity (fix round 5). The real
// path of a link is its stored target as typed, so it is spelled again (fix wave F1: a target in another case or by
// an 8.3 name below a4e-clean-runs/ left that folder's files out, as another clean run's). Not a clean run: the files
// of the a4e-clean-runs/ folder it runs in, if any, are kept like any other. When the folder cannot be placed in the
// repository (GIT_DIR and GIT_WORK_TREE naming another one, say), or is inside a4e-clean-runs/ by identity though its
// path does not show it, which files are its own is not known: the code is not rebuildable (fail closed, fix round
// 5). codeOf decides this before it calls the tree clean, so such a run is never recorded dirty: false (Task 66 R8).
function placementOf(plan, realTop) {
  const realCwd = canonicalPath(realOrSelf(plan.cwd));
  const cwdFromTop = inside(realTop, realCwd) ?? pathBelow(realTop, realCwd);
  const fresh = freshFolderOf(plan, realTop, realCwd);
  const ownRun = fresh ?? (cwdFromTop === null ? null : cleanRunsFolderOf(cwdFromTop));
  if (fresh === null && (cwdFromTop === null || (ownRun === null && inCleanRunsByIdentity(plan, realTop, realCwd)))) {
    const where = cwdFromTop === null ? "could not be placed in the repository" : `is inside ${CLEAN_RUNS}/, though its path does not show it`;
    return { fresh, ownRun, reason: `the folder the command runs in ${where}, so which files are its code is not known, and no untracked file was saved` };
  }
  return { fresh, ownRun, reason: null };
}

// The untracked files of the capture (N54, bounded by ruling S3-14): `paths` (git's untracked, not ignored files,
// "/"-separated from the top) less the paths `skipped` (the watch paths, the work folder, the environment) and what
// notCode leaves out, and, for a clean run, what lies outside its fresh folder (fix round 3), `place` being
// placementOf's answer. Which files these are decides what is copied, never whether the tree is dirty: codeOf counts
// what the capture does not cover (fix wave F1).
// Returns { copies: [{ path, text } or { path, twin, sha256 }], kept (how many files the capture covers), credentials
// (how many were left out by name), reason (why none is saved) }. Each file to copy must be a regular file with a name every system can hold, of
// a type a contribution holds as text and UTF-8 (the files that are not are counted, never named, unless one is the
// twin of a file of the work folder's evidence/code/, compared byte for byte, which is copied as it is), free of scan
// findings and of the home folder's path, and all of them together at most 5 MB, else nothing untracked is saved
// and `reason` says why.
function untrackedOf(paths, realTop, skipped, plan, context, place) {
  const { checks, safety } = context;
  const { fresh, ownRun } = place;
  if (place.reason) return { copies: [], kept: 0, credentials: 0, reason: place.reason };
  const kept = [];
  let credentials = 0;
  for (const path of [...paths].sort()) {
    const abs = join(realTop, ...path.replace(/\/$/, "").split("/"));
    if (skipped.some((s) => abs === s || inside(s, abs) !== null)) continue;
    const why = notCode(path.replace(/\/$/, ""), ownRun);
    // A clean run's code is its fresh folder: a file the capture would keep, or refuse by name, elsewhere is left out.
    if (fresh !== null && (why === null || why === "credential") && !path.startsWith(`${fresh}/`)) continue;
    if (why === "credential") credentials++;
    if (why === null) kept.push({ path, abs });
  }
  const named = (path) => (scanValue(checks, safety, "", path).length ? "an untracked file whose name the safety scan flags" : `the untracked file ${path}`);
  const failed = (reason) => ({ copies: [], kept: kept.length, credentials, reason: `${reason}, so no untracked file was saved` });
  const notText = (n) => failed(`${plural(n, "untracked file is", "untracked files are")} not text (a contribution holds Markdown, YAML, JSON, CSV, source code and the like as text)`);
  const copies = [];
  let total = 0;
  let nonText = 0;
  for (const { path, abs } of kept) {
    if (path.endsWith("/")) return failed(`${named(path.slice(0, -1))} is a git repository of its own, whose files the capture does not read`);
    // The path goes into the record (listed, or in a reason): a flagged name is never written.
    if (scanValue(checks, safety, "", path).length) return failed("an untracked file whose name the safety scan flags cannot be named in the record");
    const info = lstatSync(abs, { throwIfNoEntry: false });
    if (!info?.isFile()) return failed(`${named(path)} is not a regular file (a link, say)`);
    // Every name the record holds is one every system can hold (and run finish checks it so).
    try {
      for (const segment of path.split("/")) checkName(segment, safety);
    } catch {
      return failed(`${named(path)} has a name Windows cannot hold`);
    }
    // Every copy counts toward the 5 MB, a binary one included.
    total += info.size;
    if (total > checks.MAX_FILE_BYTES) return failed("the untracked files come to more than 5 MB, the limit for the capture");
    copies.push({ path, abs });
  }
  const clash = caseCollision(copies.map((c) => c.path));
  if (clash) return failed(`${named(clash[0])} and ${named(clash[1])} differ only in case`);
  for (const c of copies) {
    const bytes = readCapped(c.abs, checks.MAX_FILE_BYTES);
    if (checks.isText(c.path) && isTextContent(bytes)) {
      c.text = bytes.toString("utf8");
      continue;
    }
    // Not text: saved only as the twin of a file the work folder's evidence/code/ already holds.
    const twin = twinOf(c.abs, bytes, plan, fresh === null ? realOrSelf(plan.root) : join(realTop, ...fresh.split("/")));
    if (twin === null) nonText++;
    else Object.assign(c, { twin, sha256: bytesHash(bytes) });
  }
  if (nonText) return notText(nonText);
  for (const c of copies) {
    if (c.text === undefined) continue;
    const problem = textProblem(c.text, context);
    if (problem) return failed(`${named(c.path)} was not saved: ${problem}`);
  }
  // A text copy carries its text; a binary one names its twin below evidence/code/ and its hash, so the state (which a
  // pending run keeps as JSON) holds no binary bytes: the copy is made from the twin, checked against the hash.
  return {
    copies: copies.map(({ path, text, twin, sha256 }) => (text === undefined ? { path, twin, sha256 } : { path, text })),
    kept: kept.length, credentials, reason: null
  };
}

// codeOf(plan, git, context) -> { state, notes }. `plan` gives root, cwd, workDir, watched ([{ rel }]) and environment
// ({ abs }); `git` is a guarded git (lib/git.mjs) run in the folder the command runs in; `context` holds checks,
// safety, home and platform. `state` is JSON (a pending run keeps it): repository, commit, dirty, unrebuildable when
// the code cannot be rebuilt, `patch` (the text to save) and `copies` ([{ path, text }] to save). Outside a repository, in one with no commit, or where git cannot tell, the code cannot be
// rebuilt from a commit, and the state says so. `notes` are for the person, before the command starts.
export async function codeOf(plan, git, context) {
  const here = basename(plan.root);
  const bare = (repository, commit, unrebuildable) => ({ state: { repository, commit, dirty: true, unrebuildable, copies: [] }, notes: [] });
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
  const realTop = canonicalPath(realOrSelf(resolve(top)));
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
  // Whether the tree is dirty is git's answer alone (fix wave F1): a change to a tracked file, or an untracked file
  // that is not in a tool-state folder (.a4e, .claude, .harness). Nothing built from the folder the command runs in
  // (its own clean run, its fresh folder) takes part, so no spelling of a path can make the record say dirty: false.
  // Git's answer is about the repository git names: a folder that cannot be placed in it is never recorded clean,
  // whatever that repository holds (Task 66 R8).
  const changed = diff === null || diff.length > 0;
  const dirtyUntracked = paths.filter((path) => !inToolFolder(path.replace(/\/$/, ""))).length;
  const place = placementOf(plan, realTop);
  if (!changed && dirtyUntracked === 0 && place.reason === null) return { state: { repository, commit, dirty: false, copies: [] }, notes: [] };
  const untracked = untrackedOf(paths, realTop, skipped, plan, context, place);
  // Every untracked file the capture neither covers nor refuses by name is counted, never named (fix round 3, fix
  // wave F1): for a clean run, those outside its fresh folder; for any run, other clean runs' folders, earlier runs'
  // copies and git's own .gitignore and .gitattributes. So a dirty record always says why.
  const left = dirtyUntracked - untracked.kept - untracked.credentials;
  const elsewhere = left > 0 ? { untracked_elsewhere: left } : {};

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
    // Code that cannot be rebuilt keeps nothing saved of it (D2): neither the patch nor an untracked file.
    const state = { repository, commit, dirty: true, ...elsewhere, unrebuildable: reasons.join("; "), copies: [] };
    return { state, notes: [`the code will be recorded as not rebuildable, and none of it saved: ${state.unrebuildable}`] };
  }
  return { state: { repository, commit, dirty: true, ...elsewhere, ...(patch === undefined ? {} : { patch }), copies: untracked.copies }, notes: [] };
}

// observed.code from the code state and what writeRun saved ({ patch: abs, untracked: [{ path, abs }] }).
export function codeRecord(state, runId, saved, checks) {
  const code = { repository: state.repository, commit: state.commit, dirty: state.dirty };
  if (saved.patch !== undefined) Object.assign(code, { patch: `runs/${runId}.patch`, patch_sha256: checks.hashFile(saved.patch) });
  const untracked = saved.untracked.map((u) => ({ path: u.path, sha256: checks.hashFile(u.abs) }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (untracked.length) code.untracked = untracked;
  if (state.untracked_elsewhere !== undefined) code.untracked_elsewhere = state.untracked_elsewhere;
  if (state.unrebuildable !== undefined) code.unrebuildable = state.unrebuildable;
  return code;
}
