import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { basename, join, posix } from "node:path";
import matter from "gray-matter";
import { parse as parseYaml } from "yaml";
import { isPlainDir, isPlainFile, listFiles, resolveInside } from "./files.js";
import { hashFile } from "./fingerprint.js";

export function loadContent(root) {
  const content = emptyContent(root);

  const contribDir = join(root, "contributions");
  if (existsSync(contribDir)) {
    for (const name of readdirSync(contribDir)) {
      const dir = join(contribDir, name);
      if (!statSync(dir).isDirectory()) continue;
      loadFolder(content, dir, name);
    }
  }

  loadYamlDir(content, join(root, "watchlist"), "watchlist");
  loadYamlDir(content, join(root, "benchmarks"), "benchmarks");
  content.editors = readRegistry(content, join(root, "governance", "editors.yaml"));
  // A linked records/ or rulings/ folder is not followed; the records rule reports it.
  if (isPlainDir(join(root, "records"))) loadRulings(content, join(root, "records", "rulings"));
  return content;
}

// Just one contribution folder, wherever it is. The folder is the content root, so the link and
// secret rules stay inside it. The id comes from the frontmatter; the folder name need not match.
// `partial` tells the cross-reference rule that there is no registry to resolve against.
export function loadContribution(dir) {
  const content = { ...emptyContent(dir), partial: true };
  loadFolder(content, dir, basename(dir));
  const only = content.contributions[0];
  if (only && typeof only.frontmatter?.id === "string") only.dirName = only.frontmatter.id;
  return content;
}

function emptyContent(root) {
  return { root, contributions: [], benchmarks: [], watchlist: [], editors: [], rulings: [], errors: [] };
}

function loadFolder(content, dir, name) {
  const file = join(dir, "index.md");
  if (!existsSync(file)) {
    content.errors.push({
      file: dir,
      rule: "structure",
      message: "contribution directory has no index.md",
      fix: "add an index.md with the contribution's frontmatter and body, or delete the folder"
    });
    return;
  }
  let contribution;
  try {
    const raw = readFileSync(file, "utf8");
    const { data, content: body } = matter(raw);
    contribution = { dirName: name, dir, file, frontmatter: normalizeDates(data), body, raw };
  } catch (err) {
    content.errors.push({
      file,
      rule: "parse",
      message: `frontmatter parse failed: ${err.message}`,
      fix: "correct the YAML between the two --- lines at the top of index.md"
    });
    return;
  }
  content.contributions.push(contribution);
  loadEvidence(content, contribution);
  loadReviews(content, contribution);
}

function loadYamlDir(content, dir, key) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".yaml") && !name.endsWith(".yml")) continue;
    const file = join(dir, name);
    try {
      content[key].push({ file, data: parseYaml(readFileSync(file, "utf8")) });
    } catch (err) {
      content.errors.push({
        file,
        rule: "parse",
        message: `YAML parse failed: ${err.message}`,
        fix: "correct the YAML syntax in this file"
      });
    }
  }
}

// gray-matter (js-yaml, YAML 1.1) turns unquoted dates into Date objects;
// the schemas expect "YYYY-MM-DD" strings.
function normalizeDates(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(normalizeDates);
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) value[k] = normalizeDates(v);
  }
  return value;
}

// ---- evidence and reviews (spec 5.3 to 5.5) --------------------------------------------------------

const FIX_CLAIM_PATH = "write the path relative to evidence/, inside the contribution folder, with forward slashes and no .. segments";

function loadError(content, file, message, fix) {
  content.errors.push({ file, rule: "load", check: "C-S3", message, fix });
}

function readYamlFile(content, file) {
  try {
    return { ok: true, data: parseYaml(readFileSync(file, "utf8")) };
  } catch (err) {
    content.errors.push({
      file,
      rule: "parse",
      message: `YAML parse failed: ${err.message}`,
      fix: "correct the YAML syntax in this file"
    });
    return { ok: false };
  }
}

// A registry file is a list. An absent or empty file is an empty list.
function readRegistry(content, file) {
  if (!existsSync(file)) return [];
  const { ok, data } = readYamlFile(content, file);
  if (!ok || data === null || data === undefined) return [];
  if (!Array.isArray(data)) {
    content.errors.push({
      file,
      rule: "parse",
      message: "the file must hold a list of entries, one per item",
      fix: "start each entry with \"- \" at the left margin"
    });
    return [];
  }
  return data;
}

function loadEvidence(content, contribution) {
  const evidenceDir = join(contribution.dir, "evidence");
  const evidence = { claims: [], references: [], runs: [], files: [] };
  contribution.evidence = evidence;
  if (!existsSync(evidenceDir) || !statSync(evidenceDir).isDirectory()) return;

  const claimsFile = join(evidenceDir, "claims.yaml");
  evidence.claims = readRegistry(content, claimsFile);
  evidence.references = readRegistry(content, join(evidenceDir, "references.yaml"));

  const runsDir = join(evidenceDir, "runs");
  if (existsSync(runsDir)) {
    for (const name of readdirSync(runsDir).sort()) {
      if (!name.endsWith(".yaml")) continue;
      const file = join(runsDir, name);
      if (!statSync(file).isFile()) continue;
      const { ok, data } = readYamlFile(content, file);
      if (ok) evidence.runs.push({ file, data });
    }
  }

  for (const f of listFiles(evidenceDir)) {
    if (f.symlink) continue;
    evidence.files.push({ path: f.path, sha256: hashFile(f.abs) });
  }

  checkClaimIds(content, claimsFile, evidence.claims);
  checkClaimPaths(content, claimsFile, evidenceDir, evidence.claims);
  checkRuns(content, evidence.runs);
}

function checkClaimIds(content, file, claims) {
  const seen = new Set();
  const reported = new Set();
  for (const claim of claims) {
    const id = claim?.id;
    if (typeof id !== "string") continue;
    if (seen.has(id) && !reported.has(id)) {
      reported.add(id);
      loadError(content, file, `duplicate claim id "${id}"`, `give each claim its own id; a marker [claim:${id}] can name only one claim`);
    }
    seen.add(id);
  }
}

// Every path a claim names goes through the one safe resolver. A path that does not exist yet is
// not a load error: the claims rule reports it with the claim it belongs to.
function checkClaimPaths(content, file, evidenceDir, claims) {
  for (const claim of claims) {
    if (!claim || typeof claim !== "object") continue;
    const paths = [];
    if (Array.isArray(claim.values)) {
      for (const v of claim.values) if (typeof v?.file === "string") paths.push(v.file);
    }
    if (typeof claim.table?.file === "string") paths.push(claim.table.file);
    if (typeof claim.artifact === "string") paths.push(claim.artifact);
    for (const path of paths) {
      const r = resolveInside(evidenceDir, path);
      if (r.ok || r.reason === "missing") continue;
      loadError(
        content,
        file,
        `claim "${claim.id}" names the path "${path}", which is not allowed (${r.reason})`,
        FIX_CLAIM_PATH
      );
    }
  }
}

// How a run is named in a message: by id when it has one, otherwise by its file.
function label(id, file) {
  return typeof id === "string" ? `run "${id}"` : `the run record ${basename(file)}`;
}

function checkRuns(content, runs) {
  const ids = new Map();
  const outputs = new Map();
  for (const run of runs) {
    const id = run.data?.id;
    if (typeof id === "string") {
      if (ids.has(id)) {
        loadError(content, run.file, `duplicate run id "${id}" (also in ${ids.get(id)})`, "give every run record its own id, and name the file after it");
      } else {
        ids.set(id, run.file);
      }
    }
    const listed = run.data?.observed?.outputs;
    if (!Array.isArray(listed)) continue;
    for (const o of listed) {
      if (typeof o?.path !== "string") continue;
      const path = posix.normalize(o.path);
      const first = outputs.get(path);
      if (first && first.file !== run.file) {
        loadError(
          content,
          run.file,
          `output path "${path}" is listed by ${label(id, run.file)} and by ${first.label}`,
          "each run writes to its own folder evidence/results/<run-id>/; remove the path from one record or rerun with a separate output folder"
        );
      } else if (!first) {
        outputs.set(path, { file: run.file, label: label(id, run.file) });
      }
    }
  }
}

function loadReviews(content, contribution) {
  const reviews = { author: [], independent: [] };
  contribution.reviews = reviews;
  readRounds(content, join(contribution.dir, "reviews"), reviews.author);
  readRounds(content, join(contribution.dir, "reviews", "independent"), reviews.independent);
}

function readRounds(content, dir, into) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const m = /^round-([0-9]+)\.json$/.exec(name);
    if (!m) continue;
    const file = join(dir, name);
    if (!statSync(file).isFile()) continue;
    const bytes = readFileSync(file);
    try {
      into.push({ file, round: Number(m[1]), data: JSON.parse(bytes.toString("utf8")), bytes });
    } catch (err) {
      content.errors.push({
        file,
        rule: "parse",
        message: `JSON parse failed: ${err.message}`,
        fix: "a scorecard is written by the Review skill and never edited; run the review again to replace it"
      });
    }
  }
  into.sort((a, b) => a.round - b.round);
}

// ---- governance and records (spec 5.6) --------------------------------------------------------------

const RULING_SEQ = /--([0-9]+)\.yaml$/;

// Every regular `.yaml` file directly in records/rulings/, as { file, seq, data }. `seq` is the number
// after the last `--` in the name, or null. Any other entry in the folder is reported by the records rule.
function loadRulings(content, dir) {
  if (!isPlainDir(dir)) return;
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(".yaml")) continue;
    const file = join(dir, name);
    if (!isPlainFile(file)) continue;
    const { ok, data } = readYamlFile(content, file);
    if (!ok) continue;
    const m = RULING_SEQ.exec(name);
    content.rulings.push({ file, seq: m ? Number(m[1]) : null, data });
  }
}

// The editors file the checks trust: `<dir>/editors.yaml`, in CI main's (spec 6.5). A missing folder or
// file is an empty list, so no ruling is valid; `dir` null means none was given. Parse problems are
// returned in `errors`, as findings, for the records rule to report.
export function loadGovernance(dir) {
  if (!dir) return { dir: null, file: null, editors: [], errors: [] };
  const file = join(dir, "editors.yaml");
  const holder = { errors: [] };
  const editors = readRegistry(holder, file);
  return { dir, file, editors, errors: holder.errors };
}
