// Writes into a work folder never go through a link (Task 61 fix round 2). A project can ship a link inside .a4e/
// (its files can be committed), and a write that follows one lands outside the work folder: a linked folder on the
// way to the file (a symbolic link, or a Windows junction, which needs no privilege), or a link where the file goes.
// So before any write, every part of the path from the work folder down to the file's folder is checked with lstat
// (never followed): each part that exists must be a real folder, not a link and not a file. The file itself, when it
// exists, must not be a link. The deepest existing folder's real path must then be the work folder's real path
// joined with that folder's path from it, so nothing on the way resolves elsewhere. Folders are made one part at a
// time below that point, each checked again once made. The work folder itself is the person's choice: its own real
// path is trusted. A refusal names the path from the work folder, never where a link points.
import { lstatSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

const shownPath = (workDir, abs) => relative(workDir, abs).split(sep).join("/") || ".";

// The path of `abs` from `base`, as parts, or null when it is not inside `base` (or is `base` itself).
function partsBelow(base, abs) {
  const rel = relative(base, abs);
  if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;
  return rel.split(sep);
}

// path.relative compares case-insensitively on Windows, as its file systems do.
const sameReal = (a, b) => relative(a, b) === "";

// Checks that `dir` (absolute) is, or can be made as, a real folder inside `root`, itself inside `workDir`, with no
// link on the way. Returns the deepest part that exists. `refuse(message)` builds the error thrown.
function checkFolder(workDir, root, dir, refuse) {
  if (partsBelow(root, dir) === null && relative(root, dir) !== "") throw refuse(`${shownPath(workDir, dir)} is outside ${shownPath(workDir, root)}, so nothing is written there`);
  const parts = partsBelow(workDir, dir);
  if (parts === null) throw refuse(`${shownPath(workDir, dir)} is outside the work folder, so nothing is written there`);
  let at = workDir;
  for (const part of parts) {
    const next = join(at, part);
    const info = lstatSync(next, { throwIfNoEntry: false });
    if (!info) break;
    if (info.isSymbolicLink()) throw refuse(`${shownPath(workDir, next)} is a link (or a junction), so nothing is written through it; remove the link, then try again`);
    if (!info.isDirectory()) throw refuse(`${shownPath(workDir, next)} is a file, not a folder, so nothing can be written below it`);
    at = next;
  }
  const expected = join(realpathSync(workDir), relative(workDir, at));
  if (!sameReal(realpathSync(at), expected)) {
    throw refuse(`${shownPath(workDir, at)} does not resolve to itself (a link on the way), so nothing is written through it`);
  }
  return at;
}

// Checks, without making anything, that the folder `dir` inside `root` is reached with no link on the way. Throws
// `refuse(message)`.
export function checkFolderWay({ workDir, root, dir, refuse }) {
  checkFolder(workDir, root, dir, refuse);
}

// Before writing the file `dest` (absolute) inside `root` (a folder inside `workDir`): its folder is checked as above
// and the file, when it exists, must not be a link. Throws `refuse(message)`.
export function checkWritable({ workDir, root, dest, refuse }) {
  checkFolder(workDir, root, dirname(dest), refuse);
  const info = lstatSync(dest, { throwIfNoEntry: false });
  if (info?.isSymbolicLink()) throw refuse(`${shownPath(workDir, dest)} is a link (or a junction), so nothing is written through it; remove the link, then try again`);
  if (info && info.isDirectory()) throw refuse(`${shownPath(workDir, dest)} is a folder, not a file, so it cannot be written`);
}

// Makes the folder `dir` (absolute) inside `root`, one part at a time below the deepest part that exists, each part
// checked as above. Returns the first folder it made, or undefined when `dir` existed (as mkdirSync's recursive form
// does). `mkdir` replaces mkdirSync (a test of a write that fails).
export function makeFolder({ workDir, root, dir, refuse, mkdir = mkdirSync }) {
  const deepest = checkFolder(workDir, root, dir, refuse);
  let first;
  let at = deepest;
  for (const part of relative(deepest, dir).split(sep).filter(Boolean)) {
    at = join(at, part);
    mkdir(at);
    first ??= at;
    // A part above `root` (evidence/code/ on the way to evidence/code/untracked/) is checked against the work folder.
    checkFolder(workDir, relative(root, at) === "" || partsBelow(root, at) !== null ? root : workDir, at, refuse);
  }
  return first;
}

// True when `file` (absolute, inside `root`, itself inside `workDir`) is a regular file reached with no link on the
// way and is not a link itself; false otherwise, a refusal or an error included (Task 61 fix round 4). For a read
// that must only see what the work folder itself holds, such as a binary twin below evidence/code/: a link there
// could make any file of the project, unscanned, look like part of the evidence.
export function isPlainFileIn({ workDir, root, file }) {
  try {
    checkFolder(workDir, root, dirname(file), (message) => new Error(message));
    return lstatSync(file, { throwIfNoEntry: false })?.isFile() === true;
  } catch {
    return false;
  }
}
