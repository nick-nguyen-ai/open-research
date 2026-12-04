// Decides whether a result file's code version can be taken from the git history, and fails closed: anything the
// history cannot show for certain is "not established". The Implement skill records a commit only when this says so,
// and always reports it as inferred from the history, never observed.
//
// The commit is inferred only when all of these hold:
// - git runs, the repository is trusted, has commits, is neither a shallow nor a partial clone, has no grafts file,
//   and its filters can be switched off (replace refs are ignored by the guards);
// - no named file is a symbolic link on disk, stored through a filter (its state cannot be known with filters off),
//   or marked assume-unchanged or skip-worktree in the index (status would not show its changes);
// - the result is in HEAD and has no uncommitted change;
// - the result's commit, the newest commit that added or changed the result, holds the result as it is now;
// - every named file's history up to the result's commit shows only adds and changes of a regular file (no rename,
//   copy, delete, type change, symbolic link or submodule), no merge changes it, and its first add is not a
//   detectable move or copy: that commit deletes no file, the same content was not in the repository before, no file
//   of the same name was deleted before, and, for a code file, git's similarity detection over that commit finds no
//   file it was moved or copied from;
// - every code file has exactly one committed version up to and including the result's commit.
// A code file may be gone from disk: it is decided from its history like any other, and its deletion after the
// result's commit is a change after it. The inferred commit is the result's commit. A code file changed after it (a
// later commit, a deletion or an uncommitted change) is reported, so the result is never attributed to the current
// code.
//
// The result is not put through the similarity check: a treatment result that shares its keys with a baseline
// result is the ordinary case, and resemblance between two results says nothing about which code wrote them. The
// exact checks (rename, copy, delete and mode in its history, a first add with deletes, the same content before, the
// same name deleted before) still apply to it.
//
// What cannot be seen: a file moved in with edits after its old copy was deleted in an earlier commit, under another
// name (comparing an added file with every file deleted earlier in the history has no bounded git query); a copy
// edited so much that git's similarity detection no longer sees the resemblance; and code brought in from outside
// the repository. The inferred answer says these were not checked (CHECKED_LIMIT).
//
// git 2.31 or later is needed (--diff-merges=first-parent); with an older git the answer is not established and
// names the version needed.
//
// Every git call goes through guardedGit. log is bounded by the named files' paths, never by a commit count. The
// history logs compare object ids only (-M100% -C100%); only the similarity check at a first add reads file content
// (git's own rename and copy detection, no textconv, no external diff, with a fixed limit and a refusal when git
// reports it could not compare every file).
import { existsSync, lstatSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { guardedGit, isOwnershipRefusal, quoteName } from "./git.mjs";

// A usage error: a missing file never committed, a folder, a name with a control character, a file outside the
// result's repository.
export class CodeVersionError extends Error {}

// What an inferred answer was checked for, and the cases it could not check. The CLI prints it after the commit.
export const CHECKED_LIMIT = "checked: every code file has one committed version up to the result's commit, and git finds no move or copy into any code file and no exact move or copy into the result; not checked: a file moved in with edits from a file deleted in an earlier commit, a copy edited so much that git no longer sees the resemblance, and code brought in from outside the repository";

// The oldest git that reads the history this way: --diff-merges=first-parent came in git 2.31.
export const GIT_MIN_VERSION = [2, 31];

const MARK = "\x1e";
const LOG_OPTIONS = ["--no-show-signature", "--no-ext-diff", "--no-textconv", "--full-history", "--topo-order", "--full-diff",
  "-M100%", "-C100%", "--find-copies-harder", "--diff-merges=first-parent", "-z", "--raw", `--format=${MARK}%H %h %P`];
// Similarity at a code file's first add: git's default threshold, 50%, at which git itself calls a file a rename or a
// copy; it flags an edited copy that keeps about half its lines. It is not applied to the result: two result files
// of scores with the same keys pass 50% easily (see the header). The limit is fixed here, so a repository's
// diff.renameLimit cannot switch the detection off; above it git warns and the answer is not established. 5000
// bounds the work to 5000 x 5000 file pairs.
const SIMILAR_OPTIONS = ["--no-show-signature", "--no-ext-diff", "--no-textconv", "-M50%", "-C50%", "--find-copies-harder", "-l5000",
  "-z", "--raw", `--format=${MARK}%H %h %P`];
const REGULAR_MODES = new Set(["100644", "100755", "000000"]);
const literal = (path) => `:(literal)${path}`;

// The commits of a `log -z --raw` with LOG_OPTIONS, newest first: { hash, short, parents, entries }, each entry
// { status, modes, paths } with one path, or two (from, to) for a rename or copy.
function parseLog(text) {
  return text.split(MARK).slice(1).map((block) => {
    const end = block.indexOf("\0");
    const [hash, short, ...parents] = (end < 0 ? block : block.slice(0, end)).trim().split(" ").filter(Boolean);
    const tokens = end < 0 ? [] : block.slice(end + 1).split("\0");
    const entries = [];
    for (let i = 0; i < tokens.length; i++) {
      const raw = tokens[i].replace(/^\n+/, "");
      if (raw === "") continue;
      // ":<old mode> <new mode> <old id> <new id> <status>"
      const fields = raw.replace(/^:/, "").split(" ");
      const status = fields.at(-1);
      const two = /^[RC]/.test(status);
      entries.push({ status, modes: fields.slice(0, 2), paths: tokens.slice(i + 1, i + (two ? 3 : 2)) });
      i += two ? 2 : 1;
    }
    return { hash, short, parents, entries };
  });
}

// The reasons, worded once. `name` is a printable file name (see label in decideCodeVersion).
const REASONS = {
  noGit: () => "git is not installed",
  owner: () => "git refuses to read this repository because another user account owns it",
  noRepo: () => "the result file is not in a git repository",
  noCommits: () => "the repository has no commits yet",
  shallow: () => "the repository is a shallow clone, so its history is cut off",
  partial: () => "the repository is a partial clone, so parts of its history may be missing",
  grafts: () => "the repository has a grafts file (info/grafts), which changes what its history shows",
  gitFailed: () => "git could not read the repository's history",
  oldGit: (found) => `git ${GIT_MIN_VERSION.join(".")} or later is needed to read the history, and this git is ${found}`,
  unsafeFilter: () => "the repository's settings name a file filter that cannot be switched off safely",
  symlinkOnDisk: (name) => `${name} is a symbolic link, so the history of the file it points to is not read`,
  filtered: (name) => `${name} is stored through a filter such as Git LFS, so its state cannot be known`,
  hidden: (name) => `${name} is marked in git's index so that its changes are not shown (assume-unchanged or skip-worktree), so its state cannot be known`,
  notCommitted: (name) => `the result ${name} is not committed`,
  uncommitted: (name) => `the result ${name} has changes that are not committed`,
  notAFile: (name) => `${name} is stored in the history as a symbolic link or a submodule, not as a file`,
  moved: (name) => `${name} was renamed, moved, copied or deleted in its history`,
  merged: (name) => `a merge commit changes ${name}, so its history is not a single line`,
  unseen: () => "git did not show what a commit changed",
  notAsNow: (name) => `the result's last commit does not hold ${name} as it is now`,
  addedWithDeletes: (name) => `${name} was added in a commit that also deleted files, so it may have been moved in from elsewhere`,
  likelyCopy: (name) => `${name} looks like it was moved or copied from another file, so its history may start elsewhere`,
  tooManyFiles: (name) => `git could not compare ${name} with every other file in the repository, so a move or copy cannot be ruled out`,
  sameContent: (name) => `${name} has the same content as a file that was in the repository before it was added, so it may have been moved or copied in`,
  sameName: (base, name) => `a file named ${base} was deleted before ${name} was added, so it may have been moved in from elsewhere`,
  noVersion: (name) => `${name} has no committed version up to the result's commit`,
  versions: (name, n) => `${name} has ${n} committed versions up to the result's commit, so the history cannot show which one produced the result`
};

// Checks a named path, given by the person, before any git call: its name has no control character, and it is a file,
// a symbolic link, or (for a code file only) gone from disk. Returns { path, given, link, missing }.
function namedFile(given, { mayBeMissing }) {
  if (/[\x00-\x1f\x7f]/.test(given)) throw new CodeVersionError(`${quoteName(given)}: a file name with a control character cannot be checked`);
  const path = resolve(given);
  let info;
  try {
    info = lstatSync(path);
  } catch {
    if (mayBeMissing) return { path, given, link: false, missing: true };
    throw new CodeVersionError(`${given}: ${path} is not a file`);
  }
  if (!info.isFile() && !info.isSymbolicLink()) throw new CodeVersionError(`${given}: ${path} is not a file`);
  return { path, given, link: info.isSymbolicLink(), missing: false };
}

// The nearest folder at or above `path` that exists, and the path's parts below it.
function existingAncestor(path) {
  const below = [basename(path)];
  let dir = dirname(path);
  while (!existsSync(dir) && dirname(dir) !== dir) {
    below.unshift(basename(dir));
    dir = dirname(dir);
  }
  return { dir, below: below.join("/") };
}

// Decides the code version of `result`, produced by the code files `code` (paths as the person gave them).
// Returns { commit, reason, olderThan }: commit is the short hash (or null), reason is why not (or null), and
// olderThan lists the code files, as `label` prints them, that changed after the result's commit. `label` turns a
// path relative to the repository's top level into what may be printed (the CLI withholds a name the scan flags).
export async function decideCodeVersion({ result, code, exec, label = quoteName }) {
  if (code.length === 0) throw new CodeVersionError("name at least one code file the run used with --code");
  const resultFile = namedFile(result, { mayBeMissing: false });
  const codeFiles = [...new Map(code.map((given) => namedFile(given, { mayBeMissing: true })).map((f) => [f.path, f])).values()];
  if (codeFiles.some((f) => f.path === resultFile.path)) throw new CodeVersionError(`${result}: the result file cannot also be a code file`);
  const neverCommitted = (f) => new CodeVersionError(`${f.given}: ${f.path} is not a file, and no commit holds it`);
  const answer = (reason, olderThan = []) => ({ commit: null, reason, olderThan });

  // The repository that holds the result. Without one, a code file gone from disk cannot have been committed.
  let top;
  try {
    top = (await guardedGit(exec, dirname(resultFile.path))(["rev-parse", "--show-toplevel"])).trim();
  } catch (err) {
    const missing = codeFiles.find((f) => f.missing);
    if (missing && err?.code !== "ENOENT" && !isOwnershipRefusal(err?.stderr)) throw neverCommitted(missing);
    if (err?.code === "ENOENT") return answer(REASONS.noGit());
    if (isOwnershipRefusal(err?.stderr)) return answer(REASONS.owner());
    return answer(REASONS.noRepo());
  }
  // Each file's path from the top level, as git names it; a file of another repository (a submodule too) is refused.
  // A file gone from disk is named from the nearest folder that still exists.
  const relativeOf = async (f) => {
    const { dir, below } = f.missing ? existingAncestor(f.path) : { dir: dirname(f.path), below: basename(f.path) };
    let lines;
    try {
      lines = (await guardedGit(exec, dir)(["rev-parse", "--show-toplevel", "--show-prefix"])).split("\n");
    } catch {
      lines = [];
    }
    if (lines[0]?.trim() !== top) throw new CodeVersionError(`${f.given}: the file is outside the repository that holds the result`);
    return `${lines[1] ?? ""}${below}`;
  };
  const resultName = await relativeOf(resultFile);
  const codeNames = [];
  for (const f of codeFiles) codeNames.push(await relativeOf(f));
  const named = [resultName, ...codeNames];
  const links = new Set([resultFile, ...codeFiles].flatMap((f, i) => (f.link ? [named[i]] : [])));
  const git = guardedGit(exec, top);

  try {
    try {
      await git(["rev-parse", "--verify", "--quiet", "HEAD"]);
    } catch {
      const missing = codeFiles.find((f) => f.missing);
      if (missing) throw neverCommitted(missing);
      return answer(REASONS.noCommits());
    }
    for (const [i, f] of codeFiles.entries()) {
      if (f.missing && (await git(["log", "-1", "--no-show-signature", "--format=%H", "HEAD", "--", literal(codeNames[i])])).trim() === "") throw neverCommitted(f);
    }
    // Asked once: an older git cannot read the history with --diff-merges=first-parent, and would read as a failure.
    const version = await git.version();
    if (version === null) return answer(REASONS.gitFailed());
    const [major, minor] = GIT_MIN_VERSION;
    if (version.major < major || (version.major === major && version.minor < minor)) return answer(REASONS.oldGit(version.text));
    if ((await git(["rev-parse", "--is-shallow-repository"])).trim() !== "false") return answer(REASONS.shallow());
    try {
      await git(["config", "-z", "--get-regexp", "^(extensions\\.partialclone|remote\\..*\\.promisor|remote\\..*\\.partialclonefilter)$"]);
      return answer(REASONS.partial());
    } catch (err) {
      if (err?.code !== 1) throw err; // exit 1: no such setting
    }
    // Replace refs are ignored (GIT_NO_REPLACE_OBJECTS in the guards), but a grafts file cannot be switched off.
    if (existsSync(resolve(top, (await git(["rev-parse", "--git-path", "info/grafts"])).trim()))) return answer(REASONS.grafts());

    const drivers = await git.safeFilters();
    if (drivers === null) return answer(REASONS.unsafeFilter());
    // Any filter attribute counts, configured or not: git's view of such a file depends on a program it may run.
    const attrs = (await git(["check-attr", "-z", "--stdin", "filter"], named.map((p) => `${p}\0`).join(""))).split("\0");
    const filtered = new Set();
    for (let i = 0; i + 2 < attrs.length; i += 3) if (attrs[i + 2] !== "unspecified" && attrs[i + 2] !== "unset") filtered.add(attrs[i]);
    const status = new Set();
    const fields = (await git(["status", "--porcelain=v2", "-z", "--untracked-files=all", "--ignored=matching", "--no-renames", "--ignore-submodules=dirty",
      "--", ...named.map(literal)])).split("\0");
    for (const field of fields) {
      if (field === "") continue;
      if (field[0] === "?" || field[0] === "!") status.add(field.slice(2));
      else if (field[0] === "1") status.add(field.split(" ").slice(8).join(" "));
      else if (field[0] === "u") status.add(field.split(" ").slice(10).join(" "));
    }
    const firstLink = named.find((p) => links.has(p));
    if (firstLink !== undefined) return answer(REASONS.symlinkOnDisk(label(firstLink)));
    const firstFiltered = named.find((p) => filtered.has(p));
    if (firstFiltered !== undefined) return answer(REASONS.filtered(label(firstFiltered)));
    // status trusts the index: a file marked assume-unchanged (a lower-case tag) or skip-worktree (S) is never
    // compared with the working copy, so its changes cannot be seen.
    const hidden = new Set((await git(["ls-files", "-v", "-z", "--", ...named.map(literal)])).split("\0")
      .filter((entry) => /^([a-z]|S) /.test(entry)).map((entry) => entry.slice(2)));
    const firstHidden = named.find((p) => hidden.has(p));
    if (firstHidden !== undefined) return answer(REASONS.hidden(label(firstHidden)));

    const blob = async (rev, path) => {
      try {
        return (await git(["rev-parse", "--verify", "--quiet", `${rev}:${path}`])).trim();
      } catch {
        return null;
      }
    };
    const resultLabel = label(resultName);
    if ((await blob("HEAD", resultName)) === null) return answer(REASONS.notCommitted(resultLabel));
    if (status.has(resultName)) return answer(REASONS.uncommitted(resultLabel));

    const history = parseLog(await git(["log", ...LOG_OPTIONS, "HEAD", "--", ...named.map(literal)]));
    const entriesOf = (commits, path) => commits.flatMap((c) => c.entries.filter((e) => e.paths.includes(path)).map((e) => ({ commit: c, ...e })));
    // What a named file's history must look like: adds and changes of a regular file only, no merge.
    const shapeReason = (entries, path) => {
      const name = label(path);
      for (const { commit, status: s, modes } of entries) {
        if (modes.some((mode) => !REGULAR_MODES.has(mode))) return REASONS.notAFile(name);
        if (commit.parents.length > 1) return REASONS.merged(name);
        if (s !== "A" && s !== "M") return REASONS.moved(name);
      }
      return null;
    };
    if (history.some((c) => c.entries.length === 0)) return answer(REASONS.unseen());

    // The result's commit and, from it, the code files changed later.
    const resultEntries = entriesOf(history, resultName);
    const shape = shapeReason(resultEntries, resultName);
    if (shape) return answer(shape);
    if (resultEntries.length === 0) return answer(REASONS.notCommitted(resultLabel));
    const resultCommit = resultEntries[0].commit;
    const upTo = parseLog(await git(["log", ...LOG_OPTIONS, resultCommit.hash, "--", ...codeNames.map(literal)]));
    const olderThan = codeNames.filter((path) => status.has(path)
      || entriesOf(history, path).some((e) => !upTo.some((c) => c.hash === e.commit.hash))).map(label);
    const fail = (reason) => answer(reason, olderThan);
    if ((await blob(resultCommit.hash, resultName)) !== (await blob("HEAD", resultName))) return fail(REASONS.notAsNow(resultLabel));

    // A first add is not a detectable move or copy in from elsewhere. Only a code file gets the similarity check.
    const moveReason = async (entries, path, { similarity }) => {
      const added = entries.at(-1);
      if (added.status !== "A") return REASONS.unseen();
      if (added.commit.entries.some((e) => e.status === "D")) return REASONS.addedWithDeletes(label(path));
      if (similarity) {
        const { stdout, stderr } = await git.withStderr(["log", "-1", ...SIMILAR_OPTIONS, added.commit.hash]);
        if (/too many files/.test(stderr)) return REASONS.tooManyFiles(label(path));
        const similar = parseLog(stdout)[0]?.entries ?? [];
        if (similar.some((e) => /^[RC]/.test(e.status) && e.paths[1] === path)) return REASONS.likelyCopy(label(path));
      }
      const object = await blob(added.commit.hash, path);
      const seen = (await git(["log", "--no-show-signature", "--format=%H", `--find-object=${object}`, added.commit.hash])).split("\n").filter(Boolean);
      if (seen.some((hash) => hash !== added.commit.hash)) return REASONS.sameContent(label(path));
      const deleted = (await git(["log", "--no-show-signature", "--format=", "--name-only", "-z", "--diff-filter=D", "--no-renames", added.commit.hash])).split("\0")
        .map((name) => name.replace(/^\n+/, "")).filter(Boolean);
      const base = basename(path);
      if (deleted.some((name) => name.split("/").pop() === base)) return REASONS.sameName(label(base), label(path));
      return null;
    };
    const resultMove = await moveReason(resultEntries, resultName, { similarity: false });
    if (resultMove) return fail(resultMove);

    // A code file is judged on its history up to the result's commit; what came after is only reported (olderThan).
    for (const path of codeNames) {
      const entries = entriesOf(upTo, path);
      const reason = shapeReason(entries, path);
      if (reason) return fail(reason);
      if (entries.length === 0) return fail(REASONS.noVersion(label(path)));
      if (entries.length > 1) return fail(REASONS.versions(label(path), entries.length));
      const move = await moveReason(entries, path, { similarity: true });
      if (move) return fail(move);
    }
    return { commit: resultCommit.short, reason: null, olderThan };
  } catch (err) {
    if (err instanceof CodeVersionError) throw err;
    return answer(REASONS.gitFailed());
  }
}
