// Copying the code a Technical report's runs used into the work folder's evidence/code/ (Task 61, ruling 1; check
// T13.s reads it): `a4e work copy-code <work-dir> <file>...`, which the Implement skill runs after the last run of an
// approved experiment plan, and again after a later plan's last run (skills/implement/references/experiment-plan.md).
//
// copyCode({ workDir, files, cwd, checks, safety, home, platform, io }) -> [{ path, outcome }], outcome "copy",
// "replace" or "held":
// - every file is checked before any is copied, and a refusal copies nothing (CopyRefusal, exit 1);
// - a file must be a regular file inside the project (the folder holding .a4e/), named one by one (a folder, a link,
//   a missing file or one outside the project is a mistake in the command: CopyUsageError, exit 2), and reached
//   through real folders only: a linked folder on the way is refused (CopyRefusal, exit 1; fix wave F8);
// - the bounds of the run's untracked capture hold (notCode, lib/code-state.mjs): nothing under .a4e/, .claude/ or
//   .harness/, under an a4e-clean-runs/ folder, git's own .gitignore and .gitattributes, and no credential or
//   settings file by name; and two rules of the copy's own: nothing in an environment (a node_modules folder, or a
//   folder holding pyvenv.cfg or conda-meta/), and nothing whose copy would land in evidence/code/untracked/;
// - each file is text, at most 5 MB, with a name every system can hold, and free of safety scan findings and of the
//   home folder's path; a refusal names the file and the kind of finding with its line, never the matched text;
// - a file evidence/code/<path> already holds byte for byte (as the checks hash it: a text file's line endings
//   normalised) is not copied again ("held"); one that holds other bytes is replaced by the file as it is now
//   ("replace"). No run record names a file of evidence/code/<path>: each run keeps its own copies of its untracked
//   files under evidence/code/untracked/<run id>/ (Task 61 fix round 1), so a replaced file falsifies no record;
// - the writes are all or nothing: when one fails, what this call wrote is undone (a new file removed, a replaced
//   file's bytes put back) and CopyRefusal says nothing was copied.
// Each copy keeps the file's path relative to the project, evidence/code/<path>.
import * as fs from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isTextContent } from "./bytes.mjs";
import { CREDENTIAL_NAMES, notCode, textProblem } from "./code-state.mjs";
import { checkWritable, makeFolder } from "./contained.mjs";
import { checkName, projectOf, readCapped } from "./record.mjs";
import { shown } from "./work.mjs";

const { lstatSync, readFileSync, realpathSync, statSync } = fs;

export class CopyUsageError extends Error {}
export class CopyRefusal extends Error {}
const refuse = (message) => new CopyRefusal(message);

// The folder names that hold an environment rather than code, and the files that mark a folder as one.
const ENVIRONMENT_FOLDERS = new Set(["node_modules"]);
const ENVIRONMENT_MARKERS = ["pyvenv.cfg", "conda-meta"];
// Where the run keeps its untracked copies, below evidence/code/ (lib/code-state.mjs): a copy may not land there.
const UNTRACKED = "untracked";

// `path` relative to `base`, "/"-separated, or null when it is not inside `base` ("" for `base` itself).
function inside(base, path) {
  const rel = relative(base, path);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  return rel.split(sep).join("/");
}

// Why the file at `rel` ("/"-separated, below the project) is outside the bounds, or null.
const NOT_CODE = {
  "own-folder": "it is in a4e's, Claude Code's or the harness's own folder (.a4e/, .claude/, .harness/), which holds no code",
  "untracked-copies": "it is in a clean run's fresh folder (a4e-clean-runs/), whose code is already the work folder's",
  "clean-run": "it is in a clean run's fresh folder (a4e-clean-runs/), whose code is already the work folder's",
  git: "it is git's own file (.gitignore, .gitattributes), which says what git tracks, not what the runs compute",
  credential: `its name marks it as a credential or settings file (${CREDENTIAL_NAMES})`
};
function outOfBounds(rel, project) {
  const kind = notCode(rel);
  if (kind !== null) return NOT_CODE[kind];
  const segments = rel.split("/");
  const folders = segments.slice(0, -1);
  if (folders.some((s) => ENVIRONMENT_FOLDERS.has(s))) return "it is in an environment (node_modules/), which the lock file rebuilds";
  for (let i = folders.length; i > 0; i--) {
    const folder = join(project, ...folders.slice(0, i));
    if (ENVIRONMENT_MARKERS.some((m) => statSync(join(folder, m), { throwIfNoEntry: false }))) {
      return "it is in an environment (a folder holding pyvenv.cfg or conda-meta/), which the lock file rebuilds";
    }
  }
  if (segments[0] === UNTRACKED && segments.length > 1) return `its copy would land in evidence/code/${UNTRACKED}/, where the run keeps its own copies`;
  return null;
}

// Never through a link on the source side either (fix wave F8): each folder on the way from the project down to the
// file at `rel` is checked with lstat (never followed) and must be a real folder, not a link (a symbolic link, or a
// Windows junction, which needs no privilege). A file reached through one is read from wherever the link points,
// inside the project or not. The deepest folder's real path must then be the project's real path joined with its
// path, as on the destination side (lib/contained.mjs). The project itself is the person's choice: its own real
// path is trusted. A refusal names the folder's path in the project, never where a link points.
function checkReadWay(project, rel) {
  const folders = rel.split("/").slice(0, -1);
  let at = project;
  for (let i = 0; i < folders.length; i++) {
    at = join(at, folders[i]);
    if (lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw refuse(`${folders.slice(0, i + 1).join("/")} is a link (or a junction), so nothing is copied through it; name the file in a real folder of the project`);
    }
  }
  if (folders.length && relative(realpathSync(at), join(realpathSync(project), ...folders)) !== "") {
    throw refuse(`${folders.join("/")} does not resolve to itself (a link on the way), so nothing is copied through it`);
  }
}

// `io` replaces the file system's writes (mkdirSync, writeFileSync, rmSync), for a test of a write that fails.
export function copyCode({ workDir, files, cwd = process.cwd(), checks, safety, home = homedir(), platform = process.platform, io = fs }) {
  const say = (value) => shown(value, safety);
  workDir = resolve(cwd, workDir);
  const project = projectOf(workDir);
  if (project === null || !statSync(workDir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new CopyUsageError(`${say(workDir)} is not a work folder (<project>/.a4e/work/<id>); give the folder work init made`);
  }
  if (files.length === 0) throw new CopyUsageError("name at least one file to copy");
  const code = join(workDir, "evidence", "code");
  const context = { checks, safety, home, platform };
  const plan = [];
  const seen = new Set();
  for (const file of files) {
    const abs = resolve(cwd, file);
    const rel = inside(project, abs);
    if (rel === null || rel === "") throw new CopyUsageError(`${say(file)} is not a file inside the project ${say(project)}`);
    const info = lstatSync(abs, { throwIfNoEntry: false });
    if (!info) throw new CopyUsageError(`${say(rel)} does not exist`);
    if (info.isDirectory()) throw new CopyUsageError(`${say(rel)} is a folder; name each file the runs used, one by one`);
    if (!info.isFile()) throw new CopyUsageError(`${say(rel)} is not a regular file (a link, say); name the file itself`);
    if (seen.has(rel)) continue;
    seen.add(rel);
    // The path goes into the work folder and into what is printed: a flagged name is refused before anything else.
    if (checks.scanText(rel, safety).length) throw new CopyRefusal("a file whose name the safety scan flags cannot be copied into the evidence");
    try {
      for (const segment of rel.split("/")) checkName(segment, safety);
    } catch {
      throw new CopyRefusal(`${rel} has a name Windows cannot hold, so the contribution cannot hold it`);
    }
    checkReadWay(project, rel);
    const bounds = outOfBounds(rel, project);
    if (bounds) throw new CopyRefusal(`${rel} is not copied: ${bounds}`);
    if (info.size > checks.MAX_FILE_BYTES) throw new CopyRefusal(`${rel} is over the 5 MB limit for a file of the evidence`);
    const bytes = readCapped(abs, checks.MAX_FILE_BYTES);
    if (!checks.isText(rel) || !isTextContent(bytes)) {
      throw new CopyRefusal(`${rel} is not text: evidence/code/ holds code, configuration and prompts as text; name the file in the report instead`);
    }
    const problem = textProblem(bytes.toString("utf8"), context);
    if (problem) throw new CopyRefusal(`${rel} is not copied: ${problem}; remove the value from the file, then copy again`);
    // Hashed as the run record and the checks hash a file (a text file's line endings normalised).
    const sha256 = checks.hashFile(abs);
    const dest = join(code, ...rel.split("/"));
    // Never through a link: each part of the way from the work folder is a real folder, the file is no link (fix round 2).
    checkWritable({ workDir, root: code, dest, refuse });
    const there = lstatSync(dest, { throwIfNoEntry: false });
    if (there && !there.isFile()) throw new CopyRefusal(`evidence/code/${rel} is not a regular file, so the copy cannot replace it`);
    if (there && checks.hashFile(dest) === sha256) {
      plan.push({ path: rel, outcome: "held" });
      continue;
    }
    plan.push({ path: rel, outcome: there ? "replace" : "copy", bytes, dest, old: there ? readFileSync(dest) : null });
  }
  write(plan.filter((p) => p.outcome !== "held"), io, { workDir, root: code });
  return plan.map(({ path, outcome }) => ({ path, outcome }));
}

// Writes each planned copy, all or nothing: when a write fails, the folders this call made are removed, each file it
// replaced gets its old bytes back, and CopyRefusal says nothing was copied.
function write(copies, io, { workDir, root }) {
  const done = [];
  const made = [];
  let current = null;
  try {
    for (const c of copies) {
      current = c;
      const folder = makeFolder({ workDir, root, dir: dirname(c.dest), refuse, mkdir: (dir) => io.mkdirSync(dir) });
      if (folder !== undefined) made.push(folder);
      checkWritable({ workDir, root, dest: c.dest, refuse });
      io.writeFileSync(c.dest, c.bytes, { flag: c.old === null ? "wx" : "w" });
      done.push(c);
      current = null;
    }
  } catch (err) {
    // The write that failed may have left part of a file: a new one is removed, unless it was there already (EEXIST:
    // another process made it at once, so it is not this call's), and a replaced one gets its old bytes back.
    const undo = [...(current === null || (current.old === null && err?.code === "EEXIST") ? [] : [current]), ...done.reverse()];
    for (const c of undo) {
      try {
        if (c.old === null) io.rmSync(c.dest, { force: true });
        else io.writeFileSync(c.dest, c.old);
      } catch {
        // undoing is best effort; the message says what to check
      }
    }
    for (const folder of made.reverse()) {
      try {
        io.rmSync(folder, { recursive: true, force: true });
      } catch {
        // as above
      }
    }
    if (err instanceof CopyRefusal) throw new CopyRefusal(`${err.message}; what this command wrote was undone`);
    throw new CopyRefusal(`writing the copies failed (${err?.code ?? "an error"}), so what this command wrote was undone; `
      + "check that the work folder can be written, then copy again");
  }
}
