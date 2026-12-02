// Record mode (spec 5.4 "After the fact", N50, N51, N53): a run record for work done before the plugin was used,
// built from result files that already exist. The record's `observed` part holds only what is observed now (the
// outputs' hashes and recorded_at); everything else is the author's statement, kept under `supplied` exactly as
// given (`role` sits at the top level, as in every run record). A field that was not given is left out, never
// filled in.
//
// Order: the run id is checked and refused if it exists (a record, a results folder or an entry in a4e.yaml)
// before any output is read; then the run input; then the outputs' names and sizes. The outputs are copied into a
// staging folder beside their destination, and the copies are what the safety scan reads and what is hashed, so
// the files recorded are exactly the files scanned. The finished record is scanned and validated before the
// staging folder is renamed to evidence/results/<id>/ and the record to evidence/runs/<id>.yaml; the run id then
// goes into a4e.yaml. Any failure removes what this call created.
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { readWork, updateWork, yamlText } from "./work.mjs";

// A run-record problem the person can fix: the a4e command prints the message and exits 2.
export class RecordError extends Error {}

// The safety scan found something in an output or in the run input. `hits` is [{ path, kind, line }], never the
// matched text. Nothing was copied.
export class SafetyError extends RecordError {
  constructor(hits) {
    super(`not recorded, the safety scan found:\n${hits.map((h) => `  ${h.path}: ${h.kind} on line ${h.line}`).join("\n")}\n`
      + "remove the value from the file (and revoke it, if it is a real secret), then record again; nothing was copied");
    this.hits = hits;
  }
}

// An output too large to copy. `files` is [{ path, size, limit }]. Nothing was copied.
export class TooLargeError extends RecordError {
  constructor(problems) {
    super(`not recorded:\n${problems.map((p) => `  ${p.path}: ${p.reason}`).join("\n")}\n`
      + "write a summary file holding the numbers you report and record it instead, naming the original and how the "
      + "summary was made (a4e record --derived-from <summary>=<original> --method <text>); nothing was copied");
    this.files = problems.map(({ path, size, limit }) => ({ path, size, limit }));
  }
}

// The run input's keys: the after-the-fact `supplied` fields of the run-record schema, and `role`.
const INPUT_KEYS = ["command", "exit_code", "role", "code", "runtime", "started", "ended", "models", "settings", "seeds",
  "data", "hardware", "environment_clean", "synthetic", "conversion"];
const REQUIRED = ["command", "exit_code", "role"];
const RUN_ID = /^[a-z0-9][a-z0-9-]*$/;

const sizeText = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`);
const extension = (name) => (/\.[^.]+$/.exec(name)?.[0] ?? "").toLowerCase();

function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

// A plain file name that every system can hold: no folder part, nothing that could leave the results folder, and
// nothing Windows refuses (the characters < > : " / \ | ? *, a control character, a final dot or space, or a device
// name such as nul or com1), since a contribution must check out on Windows too.
const WINDOWS_DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
function checkName(name) {
  if (typeof name !== "string" || name === "" || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /[. ]$/.test(name) || WINDOWS_DEVICE.test(name)) {
    throw new RecordError(`"${name}" is not a file name an output can be given: use a plain name without a folder, `
      + "without < > : \" / \\ | ? * or a control character, not ending in a dot or a space, and not a device name such as nul");
  }
}

// The project the work folder belongs to, when it sits at <project>/.a4e/work/<id>; otherwise null.
function projectOf(workDir) {
  const work = dirname(resolve(workDir));
  return basename(work) === "work" && basename(dirname(work)) === ".a4e" ? dirname(dirname(work)) : null;
}

// How the original of a summary is named in the record: its path relative to the project with forward slashes
// when it lies inside the project, else its file name. Never an absolute path, which would name the author's
// own folders.
function originalPath(workDir, abs) {
  const project = projectOf(workDir);
  if (project !== null) {
    const rel = relative(project, abs);
    if (rel !== "" && !rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel)) return rel.split(sep).join("/");
  }
  return basename(abs);
}

function checkInput(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw new RecordError("the run input must be a mapping of fields (command, exit_code, role, ...)");
  const unknown = Object.keys(input).filter((k) => !INPUT_KEYS.includes(k));
  if (unknown.length) throw new RecordError(`the run input has ${unknown.map((k) => `"${k}"`).join(", ")}, which a run record does not hold; the fields are ${INPUT_KEYS.join(", ")}`);
  for (const field of REQUIRED) {
    if (input[field] === undefined || input[field] === null || input[field] === "") {
      throw new RecordError(`the run input has no ${field}; give it${field === "role" ? " (baseline, treatment or other)" : `, or write ${field}: unknown if it cannot be recovered`}`);
    }
  }
}

// recordAfterTheFact({ workDir, id, input, outputs: [{ from, name?, derivedFrom?: { from, method } }], checks,
// safety?, now? }) -> the run record written. `checks` is the plugin's bundle; `safety` is the standard's safety
// configuration (its restricted-data markers), so the scan here finds what C-S7 would.
export async function recordAfterTheFact({ workDir, id, input, outputs, checks, safety, now = new Date() }) {
  if (typeof id !== "string" || !RUN_ID.test(id)) throw new RecordError(`"${id}" is not a run id: use lower-case letters, digits and hyphens, starting with a letter or digit`);
  const evidence = join(workDir, "evidence");
  const resultsDir = join(evidence, "results", id);
  const recordFile = join(evidence, "runs", `${id}.yaml`);
  const taken = `run ${id} already exists in this work folder; run ids are never reused, so choose another id`;
  if (existsSync(recordFile) || existsSync(resultsDir)) throw new RecordError(taken);
  const manifest = readWork(workDir);
  if (manifest.runs.includes(id)) throw new RecordError(taken);

  checkInput(input);
  const synthetic = input.synthetic !== undefined && input.synthetic !== null;
  if (!Array.isArray(outputs)) throw new RecordError("outputs must be a list");
  if (outputs.length === 0 && input.exit_code === 0) throw new RecordError("a run with exit code 0 needs at least one output; name the files it wrote");

  const planned = [];
  const names = new Set();
  for (const output of outputs) {
    const abs = resolve(String(output?.from ?? ""));
    if (!isFile(abs)) throw new RecordError(`${output?.from}: ${abs} is not a file`);
    const name = output.name ?? basename(abs);
    checkName(name);
    if (names.has(name.toLowerCase())) throw new RecordError(`the output name ${name} is given more than once; each output of a run needs its own name (give one another name)`);
    names.add(name.toLowerCase());
    let derived;
    if (output.derivedFrom !== undefined) {
      const original = resolve(String(output.derivedFrom?.from ?? ""));
      if (!isFile(original)) throw new RecordError(`${output.derivedFrom?.from}: ${original} is not a file (the original a summary is derived from)`);
      const method = output.derivedFrom.method;
      if (typeof method !== "string" || method.trim() === "") throw new RecordError(`the summary ${output.from} needs the method that produced it from ${output.derivedFrom.from}`);
      derived = { abs: original, method };
    }
    planned.push({ from: output.from, abs, name, derived, size: statSync(abs).size });
  }

  // Sizes come from stat, before anything is read: a large file is refused without loading it.
  const tooLarge = [];
  for (const p of planned) {
    if (p.size > checks.MAX_FILE_BYTES) {
      tooLarge.push({ path: p.from, size: p.size, limit: checks.MAX_FILE_BYTES, reason: `${sizeText(p.size)}, over the 5 MB limit for an output` });
    } else if (!synthetic && checks.DATA_EXTENSIONS.includes(extension(p.name)) && p.size > checks.DATA_FILE_BYTES) {
      tooLarge.push({ path: p.from, size: p.size, limit: checks.DATA_FILE_BYTES,
        reason: `a data file of ${sizeText(p.size)}, over the 200 KB limit for data that is not declared synthetic (synthetic: { generator }) in the run input` });
    }
  }
  if (tooLarge.length) throw new TooLargeError(tooLarge);

  mkdirSync(join(evidence, "results"), { recursive: true });
  const stage = join(evidence, "results", `.${id}.partial-${randomBytes(6).toString("hex")}`);
  let placed = false;
  try {
    mkdirSync(stage);
    for (const p of planned) {
      p.copy = join(stage, p.name);
      copyFileSync(p.abs, p.copy);
    }
    const hits = [];
    for (const p of planned) {
      for (const h of checks.scanFiles(stage, [p.name], safety)) if (h.kind !== "unscanned-binary") hits.push({ path: p.from, kind: h.kind, line: h.line });
    }
    if (hits.length) throw new SafetyError(hits);
    // The copies can differ from what stat saw if a file grew meanwhile, so the limit is checked on them too.
    const grown = planned.filter((p) => statSync(p.copy).size > checks.MAX_FILE_BYTES);
    if (grown.length) throw new TooLargeError(grown.map((p) => ({ path: p.from, size: statSync(p.copy).size, limit: checks.MAX_FILE_BYTES, reason: "over the 5 MB limit for an output" })));

    const supplied = Object.fromEntries(Object.entries(input).filter(([k, v]) => k !== "role" && v !== undefined));
    const record = {
      id,
      recorded: "after-the-fact",
      role: input.role,
      observed: {
        outputs: planned.map((p) => ({
          path: `results/${id}/${p.name}`,
          sha256: checks.hashFile(p.copy),
          ...(p.derived ? { derived_from: { path: originalPath(workDir, p.derived.abs), sha256: checks.hashFile(p.derived.abs), size: statSync(p.derived.abs).size, method: p.derived.method } } : {})
        })),
        recorded_at: now.toISOString()
      },
      supplied
    };
    const text = yamlText(record);
    const inputHits = checks.scanText(text, safety).map((h) => ({ path: `the run input (as it would be written to evidence/runs/${id}.yaml)`, kind: h.kind, line: h.line }));
    if (inputHits.length) throw new SafetyError(inputHits);
    const validate = checks.getValidator("run-record");
    if (!validate(record)) {
      throw new RecordError(`the run record would not be valid: ${(validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ")}`);
    }

    renameSync(stage, resultsDir);
    placed = true;
    mkdirSync(dirname(recordFile), { recursive: true });
    const partial = `${recordFile}.${randomBytes(6).toString("hex")}.partial`;
    writeFileSync(partial, text);
    try {
      if (existsSync(recordFile)) throw new RecordError(taken);
      renameSync(partial, recordFile);
    } finally {
      rmSync(partial, { force: true });
    }
    try {
      updateWork(workDir, { runs: [...manifest.runs, id] });
    } catch (err) {
      rmSync(recordFile, { force: true });
      throw err;
    }
    return record;
  } catch (err) {
    rmSync(stage, { recursive: true, force: true });
    if (placed && !existsSync(recordFile)) rmSync(resultsDir, { recursive: true, force: true });
    throw err;
  }
}
