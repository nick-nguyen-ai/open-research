import { closeSync, lstatSync, openSync, readSync, readdirSync } from "node:fs";
import { isAbsolute, join, posix, relative, resolve, sep } from "node:path";

// The one definition of "text file" (spec 5.2). It is used by the fingerprint, by .gitattributes
// and by the safety scan, so a change here changes all three. Matching is exact and case-sensitive.
export const TEXT_EXTENSIONS = [
  ".md", ".txt", ".yaml", ".yml", ".json", ".jsonl", ".csv", ".tsv", ".py", ".js", ".mjs", ".ts",
  ".sh", ".sql", ".r", ".toml", ".ini", ".cfg", ".patch", ".lock"
];
export const TEXT_FILENAMES = ["Dockerfile", "Makefile", "Containerfile", "Pipfile", "go.sum", "go.mod"];
export const BINARY_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".webp"];
export const DATA_EXTENSIONS = [".csv", ".tsv", ".jsonl"];

export const MAX_FILE_BYTES = 5 * 1024 * 1024;

const SIGNATURES = {
  ".png": [[0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]]],
  ".jpg": [[0, [0xff, 0xd8, 0xff]]],
  ".jpeg": [[0, [0xff, 0xd8, 0xff]]],
  ".gif": [[0, [0x47, 0x49, 0x46, 0x38]]],
  ".webp": [[0, [0x52, 0x49, 0x46, 0x46]], [8, [0x57, 0x45, 0x42, 0x50]]]
};

export function extensionOf(path) {
  const name = posix.basename(String(path).replace(/\\/g, "/"));
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot);
}

export function isText(path) {
  const name = posix.basename(String(path).replace(/\\/g, "/"));
  return TEXT_FILENAMES.includes(name) || TEXT_EXTENSIONS.includes(extensionOf(name));
}

export function isBinary(path) {
  return BINARY_EXTENSIONS.includes(extensionOf(path));
}

// True when the file is non-empty and starts with the signature of its extension (N09).
// True when `bytes` (a file's content, or at least its first 12 bytes) start with the signature of the image type
// that `name`'s extension names. False for a name that is not an image name.
export function imageHeaderMatches(name, bytes) {
  const signature = SIGNATURES[extensionOf(name)];
  if (!signature) return false;
  return signature.every(([offset, sig]) => bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b));
}

export function imageHeaderOk(abs) {
  if (!SIGNATURES[extensionOf(abs)]) return false;
  let fd;
  try {
    fd = openSync(abs, "r");
    const head = Buffer.alloc(12);
    const n = readSync(fd, head, 0, 12, 0);
    return imageHeaderMatches(abs, head.subarray(0, n));
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// The one safe path resolver (M05). Every rule that follows a path from a claim registry, a run
// record, a reviewer's locator or a figure link uses this and nothing else.
export function resolveInside(baseDir, relPath) {
  if (typeof relPath !== "string" || relPath === "") return { ok: false, reason: "missing" };
  if (isAbsolute(relPath) || relPath.startsWith("/") || /^[A-Za-z]:/.test(relPath)) return { ok: false, reason: "absolute" };
  if (relPath.includes("\\")) return { ok: false, reason: "backslash" };
  const segments = relPath.split("/");
  if (segments.includes("..")) return { ok: false, reason: "parent-segment" };
  if (segments.some((s) => s.includes(":"))) return { ok: false, reason: "colon" };

  const base = resolve(baseDir);
  const abs = resolve(base, relPath);
  const rel = relative(base, abs);
  if (rel === "" || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) return { ok: false, reason: "outside" };

  let current = base;
  for (const segment of segments) {
    if (segment === "" || segment === ".") continue;
    current = join(current, segment);
    let stat;
    try {
      stat = lstatSync(current);
    } catch {
      return { ok: false, reason: "missing" };
    }
    if (stat.isSymbolicLink()) return { ok: false, reason: "symlink" };
  }
  return { ok: true, abs };
}

// A symbolic link is never excluded, so it cannot hide anything. The work manifest is excluded
// only when it is a regular file: a directory named a4e.yaml is inspected like any other.
function isExcludable(name, stat) {
  if (stat.isSymbolicLink()) return false;
  return name === "a4e.yaml" ? stat.isFile() : true;
}

// Every file under the folder, with POSIX paths sorted by byte order. A symbolic link is listed
// as a file with `symlink: true` and is never followed. `exclude` holds top-level names.
export function listFiles(contributionDir, { exclude = [] } = {}) {
  const base = resolve(contributionDir);
  const files = [];
  const walk = (dir, prefix) => {
    for (const name of readdirSync(dir)) {
      const abs = join(dir, name);
      const path = prefix === "" ? name : `${prefix}/${name}`;
      const stat = lstatSync(abs);
      if (prefix === "" && exclude.includes(name) && isExcludable(name, stat)) continue;
      if (stat.isSymbolicLink()) files.push({ path, abs, size: stat.size, symlink: true });
      else if (stat.isDirectory()) walk(abs, path);
      else files.push({ path, abs, size: stat.size, symlink: false });
    }
  };
  walk(base, "");
  return files.sort((a, b) => Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)));
}

// A folder or file that is itself, not a symbolic link to one (lstat, so a link is never followed).
function lstatOrNull(path) {
  try {
    return lstatSync(path);
  } catch {
    return null;
  }
}
export const isPlainDir = (path) => lstatOrNull(path)?.isDirectory() === true;
export const isPlainFile = (path) => lstatOrNull(path)?.isFile() === true;

// The three inventories of N43. The work manifest a4e.yaml is in none of them.
export function inventories(contributionDir) {
  return {
    fingerprint: listFiles(contributionDir, { exclude: ["reviews", "a4e.yaml"] }),
    submission: listFiles(contributionDir, { exclude: ["a4e.yaml"] }),
    scan: listFiles(contributionDir, { exclude: ["a4e.yaml"] })
  };
}
