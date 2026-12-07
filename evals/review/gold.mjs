// Gold cases (Task 58, N63). A gold case is a published contribution, at the commit an editor's ruling or a
// discrepancy concerned, together with the answer that ruling gives on one reviewer check. Each is written as
// `evals/review/gold/<id>.yaml`:
//
//   contribution: <contribution id>          the folder content/contributions/<id>/ at `commit`
//   fingerprint:  v1:<64 hex>               its fingerprint at that commit, without reviews/
//   commit:       <40 hex>                  the commit the ruling or discrepancy concerned
//   check:        <check id>                the one reviewer check the case measures
//   correct:      pass | fail               the answer the ruling gives
//   source:       ruling | discrepancy
//   source_file:  <path in the repository>  the ruling or discrepancy record
//   label:        objective-error | missing-artifact | ambiguous-method | editorial-exception
//   label_note:   <why the label applies>
//   as_of:        YYYY-MM-DD                optional: the date the case's script checks use as today
//
// The first two labels are strong cases and the others weak ones; the report keeps them apart. `loadGoldCases`
// rebuilds each case with `git archive` from the repository, never from the working tree, leaves out the
// contribution's reviews/, and refuses a record whose fingerprint is not the folder's at that commit. The case's as_of,
// the date its script checks use as today, is the record's as_of when it gives one (the date of the ruling, say, when
// that matters to a dated check) and otherwise the commit's own date, so a case never depends on the clock.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = resolve(HERE, "..", "..", "toolkit", "plugins", "a4e");
const checks = await import(pathToFileURL(join(PLUGIN, "checks", "a4e-checks.mjs")).href);

// Each label and the strength of the case it makes.
export const GOLD_LABELS = Object.freeze({
  "objective-error": "strong", "missing-artifact": "strong", "ambiguous-method": "weak", "editorial-exception": "weak"
});
const FIELDS = ["contribution", "fingerprint", "commit", "check", "correct", "source", "source_file", "label", "label_note"];
const OPTIONAL = ["as_of"];
const isDate = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const ID = /^[a-z0-9][a-z0-9-]*$/;
// The case id is gold-<file name>, and a case id is at most 80 characters (lib/session.mjs).
const FILE_ID = /^[a-z0-9][a-z0-9-]{0,74}$/;

function readRecord(file, name) {
  const at = `${name}.yaml`;
  let r;
  try {
    r = checks.parseYaml(readFileSync(file, "utf8"), { schema: "core" });
  } catch (err) {
    throw new Error(`${at}: not valid YAML (${String(err.message).split(/\r?\n/)[0]})`);
  }
  if (r === null || typeof r !== "object" || Array.isArray(r)) throw new Error(`${at}: expected a mapping`);
  const problems = [];
  const missing = FIELDS.filter((k) => !Object.hasOwn(r, k));
  const extra = Object.keys(r).filter((k) => !FIELDS.includes(k) && !OPTIONAL.includes(k));
  if (missing.length) problems.push(`missing ${missing.join(", ")}`);
  if (extra.length) problems.push(`unknown field ${extra.join(", ")}`);
  const text = (k) => typeof r[k] === "string" && r[k].trim() !== "";
  if (Object.hasOwn(r, "contribution") && (typeof r.contribution !== "string" || !ID.test(r.contribution))) problems.push("contribution must be a contribution id");
  if (Object.hasOwn(r, "fingerprint") && (typeof r.fingerprint !== "string" || !/^v1:[0-9a-f]{64}$/.test(r.fingerprint))) problems.push("fingerprint must be a fingerprint (v1: and 64 hex characters)");
  if (Object.hasOwn(r, "commit") && (typeof r.commit !== "string" || !/^[0-9a-f]{40}$/.test(r.commit))) problems.push("commit must be a full 40-character commit");
  if (Object.hasOwn(r, "check") && (typeof r.check !== "string" || !/^[A-Z][A-Za-z0-9.-]*$/.test(r.check))) problems.push("check must be a check id");
  if (Object.hasOwn(r, "correct") && r.correct !== "pass" && r.correct !== "fail") problems.push("correct must be pass or fail");
  if (Object.hasOwn(r, "source") && r.source !== "ruling" && r.source !== "discrepancy") problems.push("source must be ruling or discrepancy");
  if (Object.hasOwn(r, "source_file") && !text("source_file")) problems.push("source_file must name the record");
  if (Object.hasOwn(r, "label") && !Object.hasOwn(GOLD_LABELS, r.label)) problems.push(`label must be one of ${Object.keys(GOLD_LABELS).join(", ")}`);
  if (Object.hasOwn(r, "label_note") && !text("label_note")) problems.push("label_note must say why the label applies");
  if (Object.hasOwn(r, "as_of") && !isDate(r.as_of)) problems.push("as_of must be a date (YYYY-MM-DD)");
  if (problems.length) throw new Error(`${at}: ${problems.join("; ")}`);
  return r;
}

// git in the repository, its output as a Buffer (archives) or trimmed text.
const git = (repoDir, args, { buffer = false } = {}) => {
  const out = execFileSync("git", args, { cwd: repoDir, maxBuffer: 256 * 1024 * 1024, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  return buffer ? out : out.toString("utf8").trim();
};

// Extracts content/contributions/<id>/ at `commit` into `into`; returns the folder, `<into>/content/contributions/<id>`.
// The archive is read by tar from standard input, run in `into`, so no path in tar's arguments can point elsewhere.
function extract(repoDir, commit, id, into, at) {
  const path = `content/contributions/${id}`;
  let archive;
  try {
    archive = git(repoDir, ["archive", "--format=tar", commit, "--", path], { buffer: true });
  } catch (err) {
    throw new Error(`${at}: cannot read ${id} at ${commit} from ${repoDir} (${String(err.stderr ?? err.message).trim().split(/\r?\n/)[0]})`);
  }
  execFileSync("tar", ["-x", "-f", "-"], { cwd: into, input: archive, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  const dir = join(into, "content", "contributions", id);
  if (!existsSync(join(dir, "index.md"))) throw new Error(`${at}: ${path} at ${commit} holds no index.md`);
  return dir;
}

// loadGoldCases(goldDir, repoDir, { outDir? }) -> Case[], in file-name order. Each case:
//   { id: gold-<file name>, set: "gold", kind: "reviewer", type, defect: null, checks: [], base_contribution, as_of,
//     fingerprint, dir, gold: { check, correct, strength, label, source, source_file, contribution, commit } }
// `dir` is the rebuilt contribution folder, under `outDir` (a new temp folder by default; the caller removes it).
// Throws on the first record that is malformed, cannot be read at its commit, or whose fingerprint does not match, and
// then leaves nothing under `outDir`.
export function loadGoldCases(goldDir, repoDir, { outDir } = {}) {
  const names = existsSync(goldDir) ? readdirSync(goldDir).filter((n) => n.endsWith(".yaml")).sort() : [];
  if (names.length === 0) return [];
  const out = outDir === undefined ? mkdtempSync(join(tmpdir(), "a4e-gold-cases-")) : resolve(outDir);
  const made = [];
  try {
    return names.map((file) => {
      const name = file.slice(0, -".yaml".length);
      if (!FILE_ID.test(name)) throw new Error(`${file}: a gold file is named <id>.yaml, with lower-case letters, digits and hyphens, at most 75`);
      const r = readRecord(join(goldDir, file), name);
      const at = `${name}.yaml`;
      const into = join(out, `gold-${name}`);
      mkdirSync(into);
      made.push(into);
      const dir = extract(resolve(repoDir), r.commit, r.contribution, into, at);
      rmSync(join(dir, "reviews"), { recursive: true, force: true });
      const now = checks.fingerprint(dir);
      if (now !== r.fingerprint) throw new Error(`${at}: the fingerprint of ${r.contribution} at ${r.commit} is ${now}, not ${r.fingerprint}`);
      const fm = checks.loadContribution(dir).contributions[0]?.frontmatter ?? {};
      if (fm.id !== r.contribution) throw new Error(`${at}: the folder at ${r.commit} holds the contribution ${fm.id}, not ${r.contribution}`);
      const asOf = r.as_of ?? git(resolve(repoDir), ["show", "-s", "--format=%cs", r.commit]);
      return {
        id: `gold-${name}`, set: "gold", kind: "reviewer", type: fm.type, defect: null, checks: [], base_contribution: r.contribution,
        as_of: asOf, fingerprint: r.fingerprint, dir,
        gold: {
          check: r.check, correct: r.correct, strength: GOLD_LABELS[r.label], label: r.label, source: r.source,
          source_file: r.source_file, contribution: r.contribution, commit: r.commit
        }
      };
    });
  } catch (err) {
    for (const dir of made) rmSync(dir, { recursive: true, force: true });
    if (outDir === undefined) rmSync(out, { recursive: true, force: true });
    throw err;
  }
}
