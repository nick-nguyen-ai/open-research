// The work folder and its manifest (spec M39). An author's draft lives in their own project at
// .a4e/work/<id>/, laid out like a contribution (spec 5.2), with a4e.yaml beside it: the contribution id, the type
// (and paper_kind), the source briefs, the run ids and, later, the pull request. a4e.yaml is outside every inventory
// and is never copied into the platform; .a4e/ is kept out of the project's own commits through its .gitignore.
// Every write validates the whole manifest against content/schemas/work-manifest.schema.json first, so a manifest
// on disk is always valid.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { getValidator, parseYaml, stringifyYaml, unavailableTypeMessage } from "../checks/a4e-checks.mjs";

export const MANIFEST = "a4e.yaml";

// A work folder or manifest problem the person can fix: the a4e command prints the message and exits 2.
export class WorkError extends Error {}
// The type is not in the standard: the a4e command prints the message and exits 1, as check and prepare do.
export class UnavailableTypeError extends WorkError {}

const schemaProblems = (validate) => (validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ");

function validManifest(manifest, where) {
  const validate = getValidator("work-manifest");
  if (!validate(manifest)) throw new WorkError(`${where}: the work manifest is not valid: ${schemaProblems(validate)}`);
  return manifest;
}

// YAML written in one line per value (no folding), the same library the checks read with.
export const yamlText = (value) => stringifyYaml(value, { lineWidth: 0 });

// Writes through a temporary file renamed into place, so a manifest is never half written.
function writeManifest(workDir, manifest) {
  const file = join(workDir, MANIFEST);
  const partial = `${file}.${randomBytes(6).toString("hex")}.partial`;
  writeFileSync(partial, yamlText(manifest));
  try {
    renameSync(partial, file);
  } catch (err) {
    rmSync(partial, { force: true });
    throw err;
  }
}

// True when `dir` or a folder above it holds .git (a folder, or a file in a worktree or submodule). No git runs:
// the project's own git settings are untrusted.
function inGitRepository(dir) {
  for (let at = resolve(dir); ; at = dirname(at)) {
    if (existsSync(join(at, ".git"))) return true;
    if (dirname(at) === at) return false;
  }
}

const IGNORE_ENTRIES = new Set([".a4e", ".a4e/", "/.a4e", "/.a4e/"]);

// Adds ".a4e/" to the project's own .gitignore unless an entry for it is there already. Keeps the file's line
// endings and adds a missing final line ending first.
function ignoreWorkFolders(projectDir) {
  const file = join(projectDir, ".gitignore");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  if (lines.some((l) => IGNORE_ENTRIES.has(l))) return;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lead = text === "" || text.endsWith("\n") ? "" : eol;
  writeFileSync(file, `${text}${lead}.a4e/${eol}`);
}

// Creates <projectDir>/.a4e/work/<id>/ with a4e.yaml, evidence/ and figures/, and returns its path. Refuses an id
// that is not a contribution id, a type the standard does not have, paper_kind on a type other than paper, and an
// id whose folder exists. Nothing is created before every check has passed.
export function initWork({ projectDir, id, type, paperKind, standard }) {
  const project = resolve(projectDir);
  let isFolder = false;
  try {
    isFolder = statSync(project).isDirectory();
  } catch {
    // reported below
  }
  if (!isFolder) throw new WorkError(`${projectDir}: ${project} is not a folder`);
  const manifest = { contribution: id, type, ...(paperKind === undefined ? {} : { paper_kind: paperKind }), briefs: [], runs: [] };
  if (typeof id !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 80) {
    throw new WorkError(`"${id}" is not a contribution id: use lower-case letters, digits and single hyphens, at most 80 characters (for example "prompt-cache-notes")`);
  }
  if (!Object.hasOwn(standard.types, type)) throw new UnavailableTypeError(unavailableTypeMessage(standard, type));
  if (paperKind !== undefined && type !== "paper") throw new WorkError(`paper_kind applies to a Paper only, not to type ${type}`);
  validManifest(manifest, id);
  const workDir = join(project, ".a4e", "work", id);
  mkdirSync(dirname(workDir), { recursive: true });
  try {
    mkdirSync(workDir); // fails when the folder exists, even if another process made it a moment ago
  } catch (err) {
    if (err?.code === "EEXIST") throw new WorkError(`the work folder ${workDir} already exists; choose another id or continue in that folder`);
    throw err;
  }
  mkdirSync(join(workDir, "evidence"));
  mkdirSync(join(workDir, "figures"));
  writeManifest(workDir, manifest);
  if (inGitRepository(project)) ignoreWorkFolders(project);
  return workDir;
}

// The manifest of a work folder, validated.
export function readWork(workDir) {
  const file = join(workDir, MANIFEST);
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new WorkError(`${workDir} has no a4e.yaml; create the work folder with work init, or name the right folder`);
  }
  let manifest;
  try {
    manifest = parseYaml(text);
  } catch (err) {
    throw new WorkError(`${file} is not valid YAML: ${String(err?.message ?? err).split(/\r?\n/)[0]}`);
  }
  return validManifest(manifest, file);
}

// Sets the top-level fields in `patch` and writes the manifest, after validating the result. Returns it.
export function updateWork(workDir, patch) {
  const next = { ...readWork(workDir), ...patch };
  validManifest(next, join(workDir, MANIFEST));
  writeManifest(workDir, next);
  return next;
}
