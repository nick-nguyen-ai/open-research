// The work folder and its manifest (spec M39). An author's draft lives in their own project at
// .a4e/work/<id>/, laid out like a contribution (spec 5.2), with a4e.yaml beside it: the contribution id, the type
// (and paper_kind), the source briefs, the run ids and, later, the pull request. a4e.yaml is outside every inventory
// and is never copied into the platform; .a4e/ is kept out of the project's own commits through its .gitignore.
// Every write validates the whole manifest against content/schemas/work-manifest.schema.json first, so a manifest
// on disk is always valid.
//
// No message quotes a value the person gave (an id, a type, a path) before the safety scan has passed it: see shown.
import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { BINARY_EXTENSIONS, getValidator, parseYaml, scanText, stringifyYaml, unavailableTypeMessage } from "../checks/a4e-checks.mjs";
import { checkFolderWay, checkWritable, makeFolder } from "./contained.mjs";

export const MANIFEST = "a4e.yaml";

// A work folder or manifest problem the person can fix: the a4e command prints the message and exits 2. A
// refusal of a well-formed request (`refusal` true: the id exists, the type is not available) exits 1.
export class WorkError extends Error {}
export class WorkExistsError extends WorkError {
  refusal = true;
}
export class UnavailableTypeError extends WorkError {
  refusal = true;
}
// A well-formed request refused for what is on disk (a link on the way to .a4e/work, say): exit 1.
export class WorkRefusal extends WorkError {
  refusal = true;
}
// The safety scan found something in a value the person gave (the id, the paper kind). `hits` is [{ path, kind }]:
// what the value is and what was found, never the value.
export class WorkSafetyError extends WorkError {
  refusal = true;
  constructor(hits) {
    super(`not created, the safety scan found:\n${hits.map((h) => `  ${h.path}: ${h.kind}`).join("\n")}\n`
      + "choose a value without it; nothing was created");
    this.hits = hits;
  }
}

// Refuses `value` when the safety scan finds anything in it, naming it by `label` and the kinds found.
function refuseFlagged(label, value, safety) {
  if (value === undefined) return;
  const kinds = [...new Set(scanText(String(value), safety).map((h) => h.kind))];
  if (kinds.length) throw new WorkSafetyError(kinds.map((kind) => ({ path: label, kind })));
}

// `value` as text for a message, or, when the safety scan finds anything in it, only what it found:
// `<withheld: safety scan found secret>`. Every message that quotes something the person typed or a file holds
// passes it through here first. `safety` is the standard's safety configuration (restricted-data markers).
export function shown(value, safety) {
  const text = String(value);
  const kinds = [...new Set(scanText(text, safety).map((h) => h.kind))];
  return kinds.length ? `<withheld: safety scan found ${kinds.join(" and ")}>` : text;
}

// Refuses (WorkRefusal), before anything is made, a published file in which the safety scan finds anything, with its
// path, kind and line, never the text: every file but those binary by extension is scanned as UTF-8 text, as
// scanFiles does for submit (images are not scanned). A path the scan flags is withheld too.
function refuseScanned(files, safety) {
  const extension = (path) => {
    const name = path.split("/").pop();
    return name.lastIndexOf(".") <= 0 ? "" : name.slice(name.lastIndexOf("."));
  };
  const hits = files.filter((f) => !BINARY_EXTENSIONS.includes(extension(f.path)))
    .flatMap((f) => scanText(f.bytes.toString("utf8"), safety).map((h) => `  ${shown(f.path, safety)}: ${h.kind} on line ${h.line}`));
  if (hits.length === 0) return;
  throw new WorkRefusal(`not imported, the safety scan found:\n${hits.join("\n")}\n`
    + "the published contribution holds it on main: tell an editor on the platform which file and line (never the text), so it is removed; nothing was imported");
}

// A name Windows reserves for a device (con, prn, aux, nul, com0-9, lpt0-9), alone or before an extension: a
// folder or file with that name cannot be checked out on Windows. Ids and output names are refused with it.
export const isWindowsDeviceName = (name) => /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i.test(String(name));

const schemaProblems = (validate) => (validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ");

function validManifest(manifest, where) {
  const validate = getValidator("work-manifest");
  if (!validate(manifest)) throw new WorkError(`${where}: the work manifest is not valid: ${schemaProblems(validate)}`);
  return manifest;
}

// YAML written in one line per value (no folding), the same library the checks read with.
export const yamlText = (value) => stringifyYaml(value, { lineWidth: 0 });

// Writes through a temporary file renamed into place, so a manifest is never half written. The temporary file is
// created new (wx), so it never follows a link; the rename replaces a link at a4e.yaml rather than writing through it.
function writeManifest(workDir, manifest) {
  const file = join(workDir, MANIFEST);
  const partial = `${file}.${randomBytes(6).toString("hex")}.partial`;
  writeFileSync(partial, yamlText(manifest), { flag: "wx" });
  try {
    renameSync(partial, file);
  } catch (err) {
    rmSync(partial, { force: true });
    throw err;
  }
}

// True when `dir` or a folder above it, up to and including `ceiling` when one is given, holds .git: a folder, or
// a file as in a worktree or a submodule. No git runs: the project's own git settings are untrusted.
function inGitRepository(dir, ceiling) {
  const stop = ceiling === undefined ? null : resolve(ceiling);
  for (let at = resolve(dir); ; at = dirname(at)) {
    if (existsSync(join(at, ".git"))) return true;
    if (at === stop || dirname(at) === at) return false;
  }
}

// Lines that already ignore .a4e at the top of the folder. git ignores trailing spaces but not leading ones.
const IGNORE_ENTRIES = new Set([".a4e", ".a4e/", "/.a4e", "/.a4e/"]);

// Adds ".a4e/" to the project's own .gitignore unless an entry for it is there already. Keeps the file's line
// endings and adds a missing final line ending first. Returns "added", or "listed" when an entry was there.
function ignoreWorkFolders(projectDir) {
  const file = join(projectDir, ".gitignore");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (text.split("\n").some((line) => IGNORE_ENTRIES.has(line.trimEnd()))) return "listed";
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lead = text === "" || text.endsWith("\n") ? "" : eol;
  writeFileSync(file, `${text}${lead}.a4e/${eol}`);
  return "added";
}

// Creates <projectDir>/.a4e/work/<id>/ with a4e.yaml, evidence/ and figures/, and returns its path. Refuses an id
// that is not a contribution id or is a device name, a type the standard does not have, paper_kind on a type other
// than paper, and an id whose folder exists. The folder is built under a temporary name beside it and renamed into
// place, after the .gitignore entry, so a failure leaves nothing that blocks a retry. `gitCeiling` (tests) is the
// highest folder searched for .git. `onGitignore`, when given, is called once the folder is in place with what
// happened to the .gitignore entry: "added", "listed" (an entry was there already) or "no-repository".
export function initWork({ projectDir, id, type, paperKind, standard, gitCeiling, onGitignore }) {
  const safety = standard?.safety;
  // The id names a folder and goes into a4e.yaml, and the paper kind goes into a4e.yaml: both are scanned before
  // any use and before any other check, so a flagged value is a refusal (exit 1, the kind only) whatever else is
  // wrong, as in record. The project folder is the person's own and is only ever printed through shown.
  refuseFlagged("the contribution id", id, safety);
  refuseFlagged("the paper kind", paperKind, safety);
  const project = resolve(String(projectDir));
  let isFolder = false;
  try {
    isFolder = statSync(project).isDirectory();
  } catch {
    // reported below
  }
  if (!isFolder) throw new WorkError(`the project folder ${shown(project, safety)} is not a folder`);
  if (typeof id !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 80) {
    throw new WorkError(`"${shown(id, safety)}" is not a contribution id: use lower-case letters, digits and single hyphens, at most 80 characters (for example "prompt-cache-notes")`);
  }
  if (isWindowsDeviceName(id)) throw new WorkError(`"${id}" is a Windows device name, which cannot be a folder name on Windows; choose another id`);
  if (!Object.hasOwn(standard.types, type)) throw new UnavailableTypeError(unavailableTypeMessage(standard, shown(type, safety)));
  if (paperKind !== undefined && type !== "paper") throw new WorkError(`paper_kind applies to a Paper only, not to type ${type}`);
  const manifest = { contribution: id, type, ...(paperKind === undefined ? {} : { paper_kind: paperKind }), briefs: [], runs: [] };
  validManifest(manifest, id);
  const workDir = join(project, ".a4e", "work", id);
  if (existsSync(workDir)) throw new WorkExistsError(`the work folder ${shown(workDir, safety)} already exists; choose another id or continue in that folder`);
  mkdirSync(dirname(workDir), { recursive: true });
  const stage = join(dirname(workDir), `.${id}.partial-${randomBytes(6).toString("hex")}`);
  let gitignore;
  try {
    mkdirSync(stage);
    mkdirSync(join(stage, "evidence"));
    mkdirSync(join(stage, "figures"));
    writeManifest(stage, manifest);
    gitignore = inGitRepository(project, gitCeiling) ? ignoreWorkFolders(project) : "no-repository";
    if (existsSync(workDir)) throw new WorkExistsError(`the work folder ${shown(workDir, safety)} already exists; choose another id or continue in that folder`);
    renameSync(stage, workDir);
  } catch (err) {
    rmSync(stage, { recursive: true, force: true });
    throw err;
  }
  onGitignore?.(gitignore);
  return workDir;
}

// The manifest of a work folder, validated.
export function readWork(workDir) {
  const file = join(workDir, MANIFEST);
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new WorkError(`${shown(resolve(workDir))} has no a4e.yaml; create the work folder with work init, or name the right folder`);
  }
  let manifest;
  try {
    manifest = parseYaml(text);
  } catch (err) {
    // The parser's message quotes the line it stopped at, so only its position is given.
    const at = err?.linePos?.[0];
    throw new WorkError(`${shown(file)} is not valid YAML${at ? ` (line ${at.line}, column ${at.col})` : ""}`);
  }
  return validManifest(manifest, shown(file));
}

// Sets the top-level fields in `patch` and writes the manifest, after validating the result. Returns it.
export function updateWork(workDir, patch) {
  const next = { ...readWork(workDir), ...patch };
  validManifest(next, shown(join(workDir, MANIFEST)));
  writeManifest(workDir, next);
  return next;
}

// work import (Task 62, N19): copies the published folder of contribution `id` from the platform clone's origin/main,
// after a fetch, into <projectDir>/.a4e/work/<id>/, every scorecard included (reviews/ and reviews/independent/), with
// a new work manifest: the id, the type (and paper_kind) from the published index.md, no brief, the run ids of
// evidence/runs/ and no pull request. The files come from git's objects through readPublished (lib/submit.mjs, which
// checks the clone's origin as submit does), never from the clone's working tree. Nothing is written before they are
// read. The folder is built under a temporary name beside it (the stage, .a4e/work/.<id>.partial-<hex>) and renamed
// into place, as work init does. Through lib/contained.mjs: .a4e/work and the stage are made with makeFolder from the
// project folder (no link on the way), each folder inside the stage with makeFolder and each file checked with
// checkWritable before it is created new (wx), a4e.yaml included (writeManifest writes it beside itself and renames it
// into place, in the checked stage); the way to .a4e/work is checked again before the rename. The project's
// .gitignore is written as work init writes it. Refuses an id that is not a contribution id, an id already present,
// an id not on main, and a link on the way. Returns the new work folder's path; `onRead({ commit, files })` is told the
// main commit read and how many files it held, `onGitignore` what happened to the project's .gitignore entry (as
// initWork). `exec`, `deployment` and `pluginDir` go to readPublished; `gitCeiling` is as initWork's.
export async function importPublished({ projectDir, platformDir, id, exec, deployment, pluginDir, safety, gitCeiling, onRead, onGitignore }) {
  refuseFlagged("the contribution id", id, safety);
  const project = resolve(String(projectDir));
  let isFolder = false;
  try {
    isFolder = statSync(project).isDirectory();
  } catch {
    // reported below
  }
  if (!isFolder) throw new WorkError(`the project folder ${shown(project, safety)} is not a folder`);
  if (typeof id !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 80) {
    throw new WorkError(`"${shown(id, safety)}" is not a contribution id: use the id of the published contribution (its folder name under content/contributions/ on main)`);
  }
  if (isWindowsDeviceName(id)) throw new WorkError(`"${id}" is a Windows device name, which cannot be a folder name on Windows`);
  const workRoot = join(project, ".a4e", "work");
  const workDir = join(workRoot, id);
  const refuse = (message) => new WorkRefusal(`${message}; nothing was imported`);
  const exists = () => lstatSync(workDir, { throwIfNoEntry: false }) !== undefined;
  checkFolderWay({ workDir: project, root: project, dir: workRoot, refuse });
  if (exists()) throw new WorkExistsError(`the work folder ${shown(workDir, safety)} already exists; continue in that folder, or move it away and import again`);
  const { readPublished } = await import("./submit.mjs");
  const published = await readPublished({ platformDir, id, exec, deployment, ...(pluginDir === undefined ? {} : { pluginDir }) });
  refuseScanned(published.files, safety);
  const index = published.files.find((f) => f.path === "index.md");
  const front = index && /^---\r?\n([\s\S]*?)\r?\n---/.exec(index.bytes.toString("utf8"));
  let frontmatter = null;
  try {
    frontmatter = front ? parseYaml(front[1]) : null;
  } catch {
    frontmatter = null;
  }
  const runs = published.files.map((f) => /^evidence\/runs\/([a-z0-9][a-z0-9-]*)\.yaml$/.exec(f.path)?.[1]).filter(Boolean).sort();
  const manifest = {
    contribution: id, type: frontmatter?.type, ...(frontmatter?.paper_kind === undefined ? {} : { paper_kind: frontmatter.paper_kind }), briefs: [], runs
  };
  validManifest(manifest, `the published ${id}`);
  makeFolder({ workDir: project, root: project, dir: workRoot, refuse });
  const stage = join(workRoot, `.${id}.partial-${randomBytes(6).toString("hex")}`);
  let gitignore;
  try {
    makeFolder({ workDir: project, root: workRoot, dir: stage, refuse });
    for (const file of published.files) {
      const dest = join(stage, ...file.path.split("/"));
      // Checked from .a4e/work, so a file at the top of the stage is inside the folder the checks start from.
      makeFolder({ workDir: workRoot, root: stage, dir: dirname(dest), refuse });
      checkWritable({ workDir: workRoot, root: stage, dest, refuse });
      writeFileSync(dest, file.bytes, { flag: "wx" });
    }
    checkWritable({ workDir: workRoot, root: stage, dest: join(stage, MANIFEST), refuse });
    writeManifest(stage, manifest);
    gitignore = inGitRepository(project, gitCeiling) ? ignoreWorkFolders(project) : "no-repository";
    checkFolderWay({ workDir: project, root: project, dir: workRoot, refuse });
    if (exists()) throw new WorkExistsError(`the work folder ${shown(workDir, safety)} already exists; continue in that folder, or move it away and import again`);
    renameSync(stage, workDir);
  } catch (err) {
    rmSync(stage, { recursive: true, force: true });
    throw err;
  }
  onRead?.({ commit: published.commit, files: published.files.length });
  onGitignore?.(gitignore);
  return workDir;
}
