// The A4E standard (spec 6.1): the checks, dimensions, lists, reviewer prompt and version that
// every reviewer, the Write skill's Evaluator and CI judge a contribution by. It ships in the
// plugin's `standard/` folder; nothing here knows where that folder is, so callers pass it.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parse } from "yaml";
import { listFiles } from "./files.js";
import { hashFile } from "./fingerprint.js";
import { formatErrors, getValidator } from "./schemas.js";

// A missing or invalid standard. The command line reports it as a configuration error (exit 2).
export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
}

const REQUIRED_FILES = [
  "version.json", "releases.json", "dimensions.yaml", "common.yaml", "numbers.yaml", "safety.yaml", "reviewer-prompt.md"
];
const DIMENSIONS = ["soundness", "evidence", "clarity", "usefulness"];
const NUMBER_LISTS = [
  "units", "count_nouns", "multiplier_words", "comparison_words", "currency_symbols", "labels", "names", "suffixes", "months", "exempt_columns", "exempt_sections", "exempt_lines"
];
const SAFETY_LISTS = ["restricted_markers", "example_email_domains"];
const VERSION = /^\d{4}\.\d{1,2}\.\d+$/;

const isDir = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};
const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v.trim().length > 0;
const isTextList = (v) => Array.isArray(v) && v.every(isText);

function read(path) {
  const text = readFileSync(path, "utf8");
  try {
    return path.endsWith(".json") ? JSON.parse(text) : parse(text);
  } catch (err) {
    throw new ConfigError(`${path}: cannot be parsed (${err.message})`);
  }
}

function ensure(ok, path, message) {
  if (!ok) throw new ConfigError(`${path}: ${message}`);
}

function readVersion(path) {
  const v = read(path);
  ensure(isObject(v) && Object.keys(v).length === 2, path, "expected exactly { criteria_version, model_id }");
  ensure(typeof v.criteria_version === "string" && VERSION.test(v.criteria_version), path,
    `criteria_version must be written YYYY.M.N, got ${JSON.stringify(v.criteria_version)}`);
  ensure(isText(v.model_id), path, "model_id must name the exact reviewer model");
  return { criteria_version: v.criteria_version, model_id: v.model_id };
}

function checkReleases(path) {
  const r = read(path);
  ensure(isObject(r) && Array.isArray(r.releases) && r.releases.length > 0, path,
    "expected { calibration_required_from, releases: [...] } with at least one release");
}

function readDimensions(path) {
  const d = read(path);
  ensure(isObject(d) && Array.isArray(d.dimensions), path, "expected { dimensions: [...] }");
  ensure(d.dimensions.map((x) => x?.id).join() === DIMENSIONS.join(), path, `the dimensions must be ${DIMENSIONS.join(", ")}, in that order`);
  return d.dimensions.map((x) => {
    ensure(isText(x.question), path, `${x.id} has no question`);
    ensure(isObject(x.anchors) && ["1", "2", "3", "4"].every((k) => isText(x.anchors[k])) && Object.keys(x.anchors).length === 4,
      path, `${x.id} needs one anchor for each score 1, 2, 3 and 4`);
    return { id: x.id, question: x.question, anchors: { 1: x.anchors[1], 2: x.anchors[2], 3: x.anchors[3], 4: x.anchors[4] } };
  });
}

function readLists(path, names) {
  const data = read(path);
  ensure(isObject(data) && Object.keys(data).sort().join() === [...names].sort().join(), path, `expected exactly the lists ${names.join(", ")}`);
  for (const name of names) ensure(isTextList(data[name]), path, `${name} must be a list of non-empty strings`);
  return Object.fromEntries(names.map((n) => [n, data[n]]));
}

// numbers.yaml: the lists C-S4 reads (NUMBER_LISTS), plus `unit_forms`, a map from a unit to the written forms it is
// accepted in, each with {n} standing for the number (spec 5.3 rule 6), and `number_words`, a map from a number
// written as a lower-case word to its value, a whole number from 0 to 99.
function readNumbers(path) {
  const { unit_forms: forms, number_words: words, ...lists } = read(path) ?? {};
  ensure(isObject(words) && Object.keys(words).length > 0, path, "expected number_words: a map from a number written as a word to its value");
  for (const [word, value] of Object.entries(words)) {
    ensure(/^[a-z]+$/.test(word) && Number.isInteger(value) && value >= 0 && value <= 99, path, `number_words.${word} must map a lower-case word to a whole number from 0 to 99`);
  }
  ensure(isObject(forms), path, "expected unit_forms: a map from a unit to its written forms");
  for (const [unit, list] of Object.entries(forms)) {
    ensure(isTextList(list) && list.length > 0, path, `unit_forms.${unit} must be a non-empty list of strings`);
    for (const form of list) ensure(form.split("{n}").length === 2, path, `unit_forms.${unit}: "${form}" must contain {n} exactly once`);
  }
  const names = NUMBER_LISTS;
  ensure(isObject(lists) && Object.keys(lists).sort().join() === [...names].sort().join(), path, `expected exactly the lists ${names.join(", ")}, unit_forms and number_words`);
  for (const name of names) ensure(isTextList(lists[name]), path, `${name} must be a list of non-empty strings`);
  for (const entry of lists.exempt_lines) {
    const parts = entry.split(":");
    ensure(parts.length === 2 && parts.every((part) => part.trim() !== ""), path, `exempt_lines: "${entry}" must be written "<section>: <label>"`);
  }
  return { ...Object.fromEntries(names.map((n) => [n, lists[n]])), unit_forms: forms, number_words: words };
}

function validated(path, schema, data) {
  const validate = getValidator(schema);
  ensure(validate(data), path, formatErrors(validate.errors));
  return data;
}

// Check ids (B02): a check with both parts is `<id>.s` (script) and `<id>.r` (reviewer); a common
// check is `C-S<n>` (script) or `C-R<n>` (reviewer). Ids are unique, and no id is both bare and
// suffixed. `path` names the file that owns the newest checks, for the message.
function checkIds(checks, path) {
  const seen = new Set();
  for (const c of checks) {
    ensure(!seen.has(c.id), path, `check id ${c.id} is used twice`);
    seen.add(c.id);
    const script = /^C-S|\.s$/.test(c.id);
    const reviewer = /^C-R|\.r$/.test(c.id);
    ensure(!(script && c.kind !== "script"), path, `${c.id} must be kind script`);
    ensure(!(reviewer && c.kind !== "reviewer"), path, `${c.id} must be kind reviewer`);
  }
  for (const id of seen) {
    if (/\.[sr]$/.test(id)) continue;
    ensure(!seen.has(`${id}.s`) && !seen.has(`${id}.r`), path, `check ${id} is listed both bare and as ${id}.s or ${id}.r`);
  }
}

function readTypes(dir) {
  ensure(isDir(dir), dir, "missing; the standard needs a types/ folder with one file per available type");
  const types = {};
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    ensure(name.endsWith(".yaml") && isFile(path), path, "types/ holds only <type>.yaml files");
    types[basename(name, ".yaml")] = { path, config: validated(path, "review-type", read(path)) };
  }
  ensure(Object.keys(types).length > 0, dir, "no type is available: add at least one <type>.yaml");
  return types;
}

// Loads and checks the standard in `dir`. Throws ConfigError naming the path on any problem.
export function loadStandard(dir) {
  const root = resolve(dir);
  if (!isDir(root)) throw new ConfigError(`no A4E standard found at ${root}`);
  for (const name of REQUIRED_FILES) ensure(isFile(join(root, name)), join(root, name), `missing; the standard needs ${name}`);

  const version = readVersion(join(root, "version.json"));
  checkReleases(join(root, "releases.json"));
  const dimensions = readDimensions(join(root, "dimensions.yaml"));
  const commonPath = join(root, "common.yaml");
  const commonFile = read(commonPath);
  ensure(isObject(commonFile) && Object.keys(commonFile).join() === "checks", commonPath, "expected { checks: [...] }");
  const common = validated(commonPath, "check-list", commonFile.checks);
  for (const c of common) ensure(/^C-[SR]\d+$/.test(c.id), commonPath, `${c.id}: a common check id is C-S<n> or C-R<n>`);
  checkIds(common, commonPath);

  const types = {};
  for (const [type, { path, config }] of Object.entries(readTypes(join(root, "types")))) {
    for (const c of config.checks) ensure(!c.id.startsWith("C-"), path, `${c.id}: C- ids belong to common.yaml`);
    checkIds([...common, ...config.checks], path);
    types[type] = config;
  }

  return {
    version,
    dimensions,
    common,
    types,
    numbers: readNumbers(join(root, "numbers.yaml")),
    safety: readLists(join(root, "safety.yaml"), SAFETY_LISTS),
    promptSha256: hashFile(join(root, "reviewer-prompt.md")),
    sha256: standardHash(root),
    dir: root
  };
}

// SHA-256 over the sorted manifest of every file under `dir` except releases.json, each file
// hashed with hashFile, so a checkout with CRLF line endings hashes the same as one with LF.
export function standardHash(dir) {
  const root = resolve(dir);
  if (!isDir(root)) throw new ConfigError(`no A4E standard found at ${root}`);
  const lines = listFiles(root, { exclude: ["releases.json"] }).map((file) => {
    if (file.symlink) throw new ConfigError(`${file.abs}: the standard cannot hold a symbolic link`);
    return `${file.path}\0${hashFile(file.abs)}\n`;
  });
  return createHash("sha256").update(`a4e-standard v1\n${lines.join("")}`).digest("hex");
}

// True when every condition in `appliesWhen` holds for the frontmatter. An absent boolean
// field counts as false, so `compares_items: true` needs the author to say so.
export function appliesTo(appliesWhen, frontmatter) {
  if (!appliesWhen) return true;
  return Object.entries(appliesWhen).every(([key, want]) =>
    typeof want === "boolean" ? (frontmatter?.[key] ?? false) === want : frontmatter?.[key] === want);
}

// The common checks plus the type's checks that apply to this contribution's frontmatter.
// The standard's config for a type, or undefined; a name such as "toString" is never a type.
export function typeConfig(standard, type) {
  return typeof type === "string" && Object.hasOwn(standard.types, type) ? standard.types[type] : undefined;
}

export function applicableChecks(standard, frontmatter) {
  const type = typeConfig(standard, frontmatter?.type);
  if (!type) throw new Error(`type ${JSON.stringify(frontmatter?.type)} is not available in this standard`);
  return [...standard.common, ...type.checks].filter((c) => appliesTo(c.applies_when, frontmatter));
}

// How a type is named to a person: "Note" for one, "Notes" for several. The order is the order
// the types are listed in a message.
const TYPE_NAMES = {
  note: ["Note", "Notes"],
  tutorial: ["Tutorial", "Tutorials"],
  "technical-report": ["Technical report", "Technical reports"],
  paper: ["Paper", "Papers"]
};
const name = (type, plural) => (Object.hasOwn(TYPE_NAMES, type) ? TYPE_NAMES[type][plural ? 1 : 0] : String(type));

// The one message every skill and the script checks give for a type the standard does not have
// (spec 6.1, "Available types"), for example "Papers are not available in version 2026.12.19 of
// the A4E standard. Available types: Note, Tutorial, Technical report." A known type is named in the
// plural; any other name is quoted as given ("The type "nosuch" is not available ..."). The list
// says "Available type" for one and "Available types" for several.
export function unavailableTypeMessage(standard, type) {
  const order = Object.keys(TYPE_NAMES);
  const rank = (t) => (order.includes(t) ? order.indexOf(t) : order.length);
  const available = Object.keys(standard.types).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const subject = Object.hasOwn(TYPE_NAMES, type) ? `${name(type, true)} are` : `The type "${String(type)}" is`;
  return `${subject} not available in version ${standard.version.criteria_version} of the A4E standard. ` +
    `Available type${available.length === 1 ? "" : "s"}: ${available.map((t) => name(t, false)).join(", ")}.`;
}
