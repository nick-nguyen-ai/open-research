// Copying the code a Technical report's runs used into the work folder's evidence/code/ (Task 61, ruling 1; check
// T13.s reads it): `a4e work copy-code <work-dir> <file>...`, which the Implement skill runs once, after the last run
// of an approved experiment plan (skills/implement/references/experiment-plan.md).
//
// copyCode({ workDir, files, cwd, checks, safety, home, platform }) -> [{ path, outcome, where? }]:
// - every file is checked before any is copied, and a refusal copies nothing (CopyRefusal, exit 1);
// - a file must be a regular file inside the project (the folder holding .a4e/), named one by one (a folder, a link,
//   a missing file or one outside the project is a mistake in the command: CopyUsageError, exit 2);
// - the bounds of the run's untracked capture (lib/code-state.mjs) hold: nothing under .a4e/, .claude/ or .harness/,
//   under an a4e-clean-runs/ folder, in an environment (a node_modules folder, or a folder holding pyvenv.cfg or
//   conda-meta/, as a Python or conda environment does), and no credential or settings file by name;
// - each file is text, at most 5 MB, with a name every system can hold, and free of safety scan findings and of the
//   home folder's path; a refusal names the file and the kind of finding with its line, never the matched text;
// - a file byte for byte (as the checks hash it: a text file's line endings normalised) the copy a run record of the work folder already lists for that path (an untracked file the
//   run copied to evidence/code/untracked/<run id>/, or listed by same_as) is not copied twice, and neither is one
//   evidence/code/<path> already holds; a different file at evidence/code/<path> is never overwritten, since a run
//   record may name it by same_as with its hash (the checks compare that hash).
// Each copy keeps the file's path relative to the project, evidence/code/<path>: a later run from the project folder
// then finds it as the twin of the author's file (lib/code-state.mjs, twinOf), as a clean run does.
import { lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isTextContent } from "./bytes.mjs";
import { CLEAN_RUNS, CREDENTIAL_NAMES, NOT_CODE_FOLDERS, isCredentialName, textProblem } from "./code-state.mjs";
import { checkName, projectOf, readCapped } from "./record.mjs";
import { shown } from "./work.mjs";

export class CopyUsageError extends Error {}
export class CopyRefusal extends Error {}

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
function outOfBounds(rel, project) {
  const segments = rel.split("/");
  const folders = segments.slice(0, -1);
  if (folders.some((s) => NOT_CODE_FOLDERS.has(s))) return "it is in a4e's, Claude Code's or the harness's own folder (.a4e/, .claude/, .harness/), which holds no code";
  if (folders.includes(CLEAN_RUNS)) return `it is in a clean run's fresh folder (${CLEAN_RUNS}/), whose code is already the work folder's`;
  if (folders.some((s) => ENVIRONMENT_FOLDERS.has(s))) return "it is in an environment (node_modules/), which the lock file rebuilds";
  for (let i = folders.length; i > 0; i--) {
    const folder = join(project, ...folders.slice(0, i));
    if (ENVIRONMENT_MARKERS.some((m) => statSync(join(folder, m), { throwIfNoEntry: false }))) {
      return "it is in an environment (a folder holding pyvenv.cfg or conda-meta/), which the lock file rebuilds";
    }
  }
  if (isCredentialName(segments.at(-1))) return `its name marks it as a credential or settings file (${CREDENTIAL_NAMES})`;
  if (segments[0] === UNTRACKED && segments.length > 1) return `its copy would land in evidence/code/${UNTRACKED}/, where the run keeps its own copies`;
  return null;
}

// The run records' untracked files, by path: [{ sha256, where (below evidence/), run }].
function listedByRuns(workDir, checks) {
  const listed = new Map();
  const runs = join(workDir, "evidence", "runs");
  let names;
  try {
    names = readdirSync(runs).filter((n) => n.endsWith(".yaml")).sort();
  } catch {
    return listed;
  }
  for (const name of names) {
    let record;
    try {
      record = checks.parseYaml(readFileSync(join(runs, name), "utf8"));
    } catch {
      continue; // a record that does not parse lists nothing; the checks report it
    }
    const code = record?.observed?.code;
    if (!Array.isArray(code?.untracked) || typeof record.id !== "string") continue;
    for (const entry of code.untracked) {
      if (typeof entry?.path !== "string" || typeof entry.sha256 !== "string") continue;
      const where = typeof entry.same_as === "string" ? entry.same_as : `code/${UNTRACKED}/${record.id}/${entry.path}`;
      if (!listed.has(entry.path)) listed.set(entry.path, []);
      listed.get(entry.path).push({ sha256: entry.sha256, where, run: record.id });
    }
  }
  return listed;
}

export function copyCode({ workDir, files, cwd = process.cwd(), checks, safety, home = homedir(), platform = process.platform }) {
  const say = (value) => shown(value, safety);
  workDir = resolve(cwd, workDir);
  const project = projectOf(workDir);
  if (project === null || !statSync(workDir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new CopyUsageError(`${say(workDir)} is not a work folder (<project>/.a4e/work/<id>); give the folder work init made`);
  }
  if (files.length === 0) throw new CopyUsageError("name at least one file to copy");
  const code = join(workDir, "evidence", "code");
  const listed = listedByRuns(workDir, checks);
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
    const twin = (listed.get(rel) ?? []).find((l) => l.sha256 === sha256);
    if (twin) {
      plan.push({ path: rel, outcome: "listed", where: twin.where, run: twin.run });
      continue;
    }
    const dest = join(code, ...rel.split("/"));
    const there = statSync(dest, { throwIfNoEntry: false });
    if (there) {
      if (there.isFile() && checks.hashFile(dest) === sha256) {
        plan.push({ path: rel, outcome: "held" });
        continue;
      }
      throw new CopyRefusal(`evidence/code/${rel} already holds other bytes, and a file of evidence/code/ is never overwritten: a run record may name it by `
        + "same_as with its hash; keep the file as it is, and tell the person which version the runs used");
    }
    plan.push({ path: rel, outcome: "copy", bytes, dest });
  }
  for (const p of plan) {
    if (p.outcome !== "copy") continue;
    mkdirSync(dirname(p.dest), { recursive: true });
    writeFileSync(p.dest, p.bytes, { flag: "wx" });
  }
  return plan.map(({ path, outcome, where, run }) => ({ path, outcome, ...(where ? { where, run } : {}) }));
}
