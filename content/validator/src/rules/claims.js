// C-S3, the claim registry (spec 5.3): every marker in index.md resolves to an entry in
// evidence/claims.yaml, every entry is used, and every registered value is backed by a file and
// shown beside its marker. This is what makes "every number traces to a file" checkable.
//
// What this rule leaves to others: the shape of claims.yaml, references.yaml and the run records is
// the schema rule's (it reports `values: []` and a result claim with no values or table); a claim
// id used twice and a path that escapes evidence/ are reported when the evidence loads. This rule
// skips what those already said, so one problem is never reported twice.
//
// Pointers (rule 3): a JSON Pointer into a .json, .yaml or .yml file, or `row:<n>,col:<name>` into a .csv
// file, data rows counted from 1 under the header. Tables (rule 7, N33): a `table` claim names the CSV its
// Markdown table was generated from. With `key` and `columns`, each row is found in the CSV by its first
// cell and each numeric cell of a listed column must equal the CSV cell after rounding; without `key`, each
// numeric cell must appear somewhere in the CSV, with a notice. C-S4 asks this rule which table cells it
// examined (tableCellVerdicts), so a cell is judged by one rule only.
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parse as parseYaml } from "yaml";
import { parseCsv } from "../csv.js";
import { extensionOf, imageHeaderOk, isBinary, isText, resolveInside } from "../files.js";
import { hashFile } from "../fingerprint.js";
import { parseMarkers, proseUnits } from "../prose.js";
import { runField } from "../runs.js";
import { getValidator } from "../schemas.js";

export const CHECKS = ["C-S3"];
export const KIND = "publication";

const POINTER_EXTENSIONS = [".json", ".yaml", ".yml", ".csv"];
const SURVEY_FILES = ["survey/search-log.yaml", "survey/included.csv", "survey/excluded.csv"];
const MARKER_TEXT_RE = /\[claim:[a-z0-9][a-z0-9-]*\]/g;
const CSV_POINTER_RE = /^row:(\d+),col:(.+)$/;
// Rule 4: a CSV cell holds a number when it is a plain decimal number, optionally signed, optionally in
// scientific notation. Number() alone would also take "", "0x10" and "Infinity".
const CSV_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
// A numeric cell of a Markdown table (rule 7): a plain number, with thousands commas, a sign (a hyphen or the
// Unicode minus) and a trailing % allowed. A unit or currency symbol makes it no numeric cell.
const CELL_NUMBER_RE = /^[+\-−]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+\-−]?\d+)?%?$/;
const CSV_FIX = "correct the CSV (one header row of unique, non-empty names, then data rows as wide as the header; a field that holds a comma, a quotation mark or a line break goes in quotation marks), or rerun the command that wrote it";

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const nonEmpty = (v) => typeof v === "string" && v.trim() !== "";

// ---- formatting and matching numbers -----------------------------------------------------------------

function decimalsOf(value) {
  const m = /^-?\d*\.?(\d*)(?:e([+-]?\d+))?$/i.exec(String(value));
  if (!m) return 0;
  return Math.max(0, m[1].length - Number(m[2] ?? 0));
}

// The ways a registered value may be displayed: `78.9%` (the % attaches), `240 ms` or `240ms`, a bare
// number when there is no unit. A number of a thousand or more may also carry thousands commas.
export function formatValue(value, rounding, unit, unitForms = {}) {
  const fixed = value.toFixed(rounding);
  const numbers = [fixed];
  const [whole, fraction] = fixed.split(".");
  const digits = whole.replace("-", "");
  if (digits.length >= 4) {
    const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    numbers.push(`${whole.startsWith("-") ? "-" : ""}${grouped}${fraction === undefined ? "" : "." + fraction}`);
  }
  if (!unit) return numbers;
  const literal = unit === "%" ? numbers.map((n) => `${n}%`) : numbers.flatMap((n) => [`${n} ${unit}`, `${n}${unit}`]);
  // The standard's written forms for this unit (numbers.yaml unit_forms), {n} standing for the number.
  // A negative number in a form with a prefix also takes its sign before the prefix: -$0.42.
  const written = (unitForms[unit] ?? []).flatMap((pattern) => numbers.flatMap((n) => {
    const plain = pattern.replace("{n}", n);
    return n.startsWith("-") && !pattern.startsWith("{n}") ? [`-${pattern.replace("{n}", n.slice(1))}`, plain] : [plain];
  }));
  return [...new Set([...literal, ...written])];
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// True when one of the forms stands in the text as its own number: not inside a longer number or
// word, and not the tail of a negative number.
function appearsIn(rawText, forms) {
  const text = rawText.replace(/−/g, "-");
  return forms.some((form) => {
    const sign = form.startsWith("-") ? "" : String.raw`(?<!(?<![\p{L}\p{N}])[-\u2212])`;
    const re = new RegExp(String.raw`(?<![\p{L}\p{N}_])(?<![\p{N}][.,])${sign}${escapeRe(form).replace(/ /g, "[ \\u00a0]")}(?![\p{L}\p{N}_])(?![.,]\p{N})`, "u");
    return re.test(text);
  });
}

// Round half away from zero at `places`, tolerating binary floating point (0.789 * 100).
function roundTo(x, places) {
  const factor = 10 ** places;
  return (Math.sign(x) * Math.round(Number((Math.abs(x) * factor).toPrecision(12)))) / factor;
}
export const sameNumber = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

// How many lines of index.md come before its body (the frontmatter), so a body line becomes a file line.
export function lineOffset(c) {
  if (typeof c.raw !== "string" || typeof c.body !== "string" || !c.raw.endsWith(c.body)) return 0;
  return (c.raw.slice(0, c.raw.length - c.body.length).match(/\n/g) || []).length;
}

// ---- reading evidence files ---------------------------------------------------------------------------

function resolvePointer(doc, pointer) {
  if (pointer === "") return { found: true, value: doc };
  let node = doc;
  for (const raw of pointer.slice(1).split("/")) {
    const token = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(node)) {
      if (!/^(0|[1-9]\d*)$/.test(token) || Number(token) >= node.length) return { found: false };
      node = node[Number(token)];
    } else if (isObject(node) && Object.hasOwn(node, token)) {
      node = node[token];
    } else {
      return { found: false };
    }
  }
  return { found: true, value: node };
}

function shown(value) {
  return JSON.stringify(value) ?? String(value);
}

const places = (n) => `${n} decimal place${n === 1 ? "" : "s"}`;
const clip = (s) => (s.length > 40 ? `${s.slice(0, 40)}...` : s);
const listOf = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const csvNumber = (raw) => (CSV_NUMBER_RE.test(String(raw).trim()) ? Number(String(raw).trim()) : null);
// The text of a table cell: emphasis around it (a bolded best row) is not part of the name or number.
const nameIn = (cell) => cell.trim().replace(/^(\*\*|__|\*|_)(.+)\1$/, "$2").trim();
const cellNumber = (cell) => {
  const text = nameIn(cell);
  return CELL_NUMBER_RE.test(text) ? Number(text.replace(/,/g, "").replace(/%$/, "").replace(/−/g, "-")) : null;
};
const hasDigit = (cell) => /\d/.test(cell ?? "");
const roundingOf = (claim) => (Number.isInteger(claim.rounding) && claim.rounding >= 0 ? claim.rounding : 0);

// ---- the evidence of one contribution -----------------------------------------------------------------

function evidenceOf(c) {
  const evidence = c.evidence ?? { claims: [], references: [], runs: [], files: [] };
  const runs = new Map();
  for (const r of evidence.runs) if (typeof r.data?.id === "string" && !runs.has(r.data.id)) runs.set(r.data.id, r);
  const files = new Map();
  return {
    evidence,
    dir: join(c.dir, "evidence"),
    runs,
    survey: c.frontmatter?.type === "paper" && c.frontmatter?.paper_kind === "survey",
    // A data file is read and parsed once: CSV, JSON or YAML by its extension.
    read(abs, ext) {
      if (!files.has(abs)) {
        try {
          const text = readFileSync(abs, "utf8");
          files.set(abs, { ok: true, doc: ext === ".csv" ? parseCsv(text) : ext === ".json" ? JSON.parse(text) : parseYaml(text) });
        } catch (err) {
          files.set(abs, { ok: false, error: String(err.message).split("\n")[0] });
        }
      }
      return files.get(abs);
    }
  };
}

// Rule 5 for the file a value or a table (`noun`) names. With `withRun`, its run record exists, exited 0 and
// lists the file with the hash it has now; a survey Paper's own survey files name no run (N35). Returns
// { abs } when the file can be read, { problem: { message, fix } } when it cannot, and {} when another rule
// has already said why (a path that escapes evidence/, a run record the schema rule rejected).
function sourceOf(env, label, file, run, withRun, noun) {
  const problem = (message, fix) => ({ problem: { message, fix } });
  const resolved = resolveInside(env.dir, file);
  if (!resolved.ok && resolved.reason !== "missing") return {};
  let record = null;
  if (withRun) {
    if (!run) {
      if (!(env.survey && SURVEY_FILES.includes(posix.normalize(file)))) {
        return problem(`${label} names no run; a result ${noun} must name the run that wrote its file`,
          `add run: <run-id> to the ${noun} and make sure evidence/runs/<run-id>.yaml lists the file`);
      }
    } else {
      record = env.runs.get(run);
      if (!record) {
        return problem(`${label} names run "${run}", which has no record`,
          `add evidence/runs/${run}.yaml (the run wrapper writes it), or correct the run id in the claim`);
      }
      // A record the schema rule already rejected is not read again: one problem, one finding.
      if (!getValidator("run-record")(record.data)) return {};
      const exit = runField(record.data, "exit_code");
      if (exit !== 0) {
        return problem(
          exit === "unknown"
            ? `${label} names run "${run}", which has exit code unknown; an unknown exit code cannot back a result`
            : `${label} names run "${run}", which has exit code ${exit ?? "missing"}; a run that did not exit with code 0 cannot back a result`,
          `rerun the command under the run wrapper so it records an exit code of 0, then register the new run, or remove the claim`
        );
      }
    }
  }
  if (!resolved.ok) return problem(`${label} points into "${file}", which does not exist`, `write the file, or correct the path (relative to evidence/) in the claim`);
  if (record) {
    const wanted = posix.normalize(file);
    const outputs = runField(record.data, "outputs");
    const listed = Array.isArray(outputs) ? outputs.find((o) => typeof o?.path === "string" && posix.normalize(o.path) === wanted) : undefined;
    if (!listed) {
      return problem(`${label}: run "${run}" does not list "${file}" among its outputs`,
        `rerun so the run writes the file under evidence/results/${run}/ and lists it, or name the run that wrote it`);
    }
    const safe = resolveInside(env.dir, listed.path);
    if (!safe.ok) {
      return problem(`${label}: run "${run}" lists the output path "${listed.path}", which is not allowed (${safe.reason})`,
        "write the output path relative to evidence/, with forward slashes and no .. segments");
    }
    const actual = hashFile(safe.abs);
    if (String(listed.sha256).toLowerCase() !== actual) {
      return problem(`${label}: the SHA-256 of "${file}" is ${actual.slice(0, 12)}..., but run "${run}" recorded ${String(listed.sha256).slice(0, 12)}...; the file changed after the run`,
        `rerun the command to regenerate the file and its record, or restore the file the run wrote`);
    }
  }
  return { abs: resolved.abs };
}

// ---- tables (rule 7, N33) -----------------------------------------------------------------------------

// Rule 7 for one table claim against the tables whose caption carries its marker (`units` from proseUnits,
// `offset` turning a body line into a file line, `exempt` the lower-case column headers numbers.yaml
// `exempt_columns` names). Returns the problems C-S3 reports (with `line` when they are in index.md),
// `verdicts` (for each table, by its first body line, "<row>:<column>" -> true where rule 7 accepts the cell,
// false where a problem covers it), and `byValue` when cells were matched by value only.
function judgeTableClaim(env, claim, units, rounding, offset, exempt) {
  const t = claim.table;
  const label = `claim "${claim.id}": the table`;
  const marker = `[claim:${claim.id}]`;
  const tables = units.filter((u) => u.kind === "table" && u.markers.includes(claim.id));
  // A marker written inside a cell rather than in the caption: one finding, and the table's cells wait for it.
  const misplaced = units.filter((u) => u.kind === "table" && !u.markers.includes(claim.id) && u.text.includes(marker));
  const problems = [];
  const verdicts = new Map([...tables, ...misplaced].map((u) => [u.line, new Map()]));
  const inClaims = (message, fix) => problems.push({ message, fix });
  const inText = (line, message, fix) => problems.push({ line, message, fix });
  const set = (u, r, j, ok) => verdicts.get(u.line).set(`${r}:${j}`, ok);
  const refuse = (u) => u.cells.forEach((row, r) => r > 0 && row.forEach((cell, j) => hasDigit(cell) && set(u, r, j, false)));
  // While the CSV cannot be compared, every cell with a digit in a table's rows waits for C-S3's finding.
  const refuseAll = () => {
    for (const u of tables) refuse(u);
    return { problems, verdicts, byValue: false };
  };
  for (const u of misplaced) {
    refuse(u);
    const line = u.line + offset;
    inText(line, `claim "${claim.id}" is a table claim, but its marker ${marker} is inside the table on line ${line}, not in its caption`,
      `move ${marker} out of the cell into the table's caption (the line directly above or below the table)`);
  }

  if (tables.length === 0 && misplaced.length === 0) {
    inClaims(`claim "${claim.id}" is a table claim, but no table carries [claim:${claim.id}] in its caption`,
      `put [claim:${claim.id}] in the caption of the table its CSV backs (the line directly above or below the table), or register the numbers as values`);
  }
  if (typeof t.file !== "string") return refuseAll(); // the schema rule reports it
  const file = t.file;
  if (extensionOf(file) !== ".csv") {
    inClaims(`${label} names "${file}", but a table claim reads a CSV file`, "point table.file to the CSV the table was generated from (relative to evidence/)");
    return refuseAll();
  }
  const key = typeof t.key === "string" ? t.key : null;
  const listed = Array.isArray(t.columns) ? t.columns.filter((x) => typeof x === "string") : null;
  if (key !== null && listed === null) {
    inClaims(`${label} names the key column ${key} but no columns`,
      "list in table.columns the CSV columns the table shows (columns: [cost_usd, latency_s]), each headed in the table by its CSV name");
    return refuseAll();
  }
  const source = sourceOf(env, label, file, t.run, true, "table");
  if (source.problem) inClaims(source.problem.message, source.problem.fix);
  if (!source.abs) return refuseAll();
  const data = env.read(source.abs, ".csv");
  if (!data.ok) {
    inClaims(`${label}: "${file}" cannot be read as CSV (${data.error})`, CSV_FIX);
    return refuseAll();
  }
  const { header, rows } = data.doc;
  const absent = [...new Set([...(key === null ? [] : [key]), ...(listed ?? [])])].filter((name) => !header.includes(name));
  for (const name of absent) {
    inClaims(`${label}: "${file}" has no column "${clip(name)}"; its columns are ${header.map(clip).join(", ")}`,
      "correct the column name in the claim's table entry to one the CSV's header has");
  }
  if (absent.length > 0) return refuseAll();
  if (tables.length === 0) return { problems, verdicts, byValue: false };

  // Unkeyed: each numeric cell must be somewhere in the whole CSV (rule 7), whatever `columns` lists. A cell
  // under a header numbers.yaml exempts (Year, Date) is not examined, as C-S4 does not read it either.
  if (key === null) {
    const pool = rows.flat().map(csvNumber).filter((n) => n !== null).map((n) => roundTo(n, rounding));
    for (const u of tables) {
      const head = u.cells[0] ?? [];
      u.cells.forEach((row, r) => {
        if (r === 0) return;
        const line = (u.rowLines[r] ?? u.line) + offset;
        const absentHere = [];
        row.forEach((cell, j) => {
          if (exempt.has(nameIn(head[j] ?? "").toLowerCase())) return;
          const n = cellNumber(cell);
          if (n === null) return;
          const ok = pool.some((p) => sameNumber(p, n));
          set(u, r, j, ok);
          if (!ok) absentHere.push(cell);
        });
        if (absentHere.length === 0) return;
        inText(line, `${label}: ${listOf(absentHere)} in the table row on line ${line} ${absentHere.length === 1 ? "is" : "are"} not in "${file}" at ${places(rounding)}`,
          `write the numbers the CSV holds, each rounded to ${places(rounding)}, or correct rounding in evidence/claims.yaml`);
      });
    }
    return { problems, verdicts, byValue: true };
  }

  // Keyed: one CSV row per key.
  const keyAt = header.indexOf(key);
  const byKey = new Map();
  rows.forEach((row, i) => {
    const k = row[keyAt].trim();
    byKey.set(k, [...(byKey.get(k) ?? []), i]);
  });
  const repeated = [...byKey].filter(([, at]) => at.length > 1);
  for (const [k, at] of repeated) {
    inClaims(`${label}: in "${file}" the key column ${key} holds "${clip(k)}" in more than one row (data rows ${listOf(at.map((i) => i + 1))})`,
      `make the key column name each row once, or name as key a column whose values are all different`);
  }
  if (repeated.length > 0) return refuseAll();
  const keys = [...byKey.keys()];
  const csvAt = (k, name) => rows[byKey.get(k)[0]][header.indexOf(name)];

  for (const u of tables) {
    const head = u.cells[0] ?? [];
    const columns = new Map();
    // The key column is the table's first column; listing it in `columns` too asks nothing more.
    for (const name of listed.filter((n) => n !== key)) {
      const j = head.findIndex((h, i) => i > 0 && nameIn(h) === name);
      if (j < 0) {
        const line = (u.rowLines[0] ?? u.line) + offset;
        inText(line, `${label}: the table on line ${line} has no column headed "${clip(name)}"`,
          `head a column "${clip(name)}", as the CSV does, or remove "${clip(name)}" from the claim's table.columns`);
      } else {
        columns.set(name, j);
        set(u, 0, j, true);
      }
    }
    u.cells.forEach((row, r) => {
      if (r === 0) return;
      const line = (u.rowLines[r] ?? u.line) + offset;
      const k = nameIn(row[0] ?? "");
      if (!byKey.has(k)) {
        if (hasDigit(row[0])) set(u, r, 0, false);
        for (const j of columns.values()) if (hasDigit(row[j])) set(u, r, j, false);
        inText(line, `${label}: row "${clip(k)}" of the table on line ${line} has no row in "${file}" whose ${key} is "${clip(k)}"`,
          `write in the first cell, as plain text, a ${key} the CSV has (${keys.map(clip).join(", ")}), or remove the row`);
        return;
      }
      if (hasDigit(row[0])) set(u, r, 0, true);
      const wrong = [];
      const want = [];
      const displayed = new Map();
      for (const [name, j] of columns) {
        const cell = row[j] ?? "";
        const raw = csvAt(k, name).trim();
        const expected = csvNumber(raw) === null ? null : roundTo(csvNumber(raw), rounding);
        if (expected !== null) want.push(`${name} ${expected.toFixed(rounding)}`);
        if (!hasDigit(cell)) continue;
        const n = cellNumber(cell);
        if (n === null) {
          set(u, r, j, false);
          wrong.push(`${name} is "${clip(cell)}", which is not a plain number`);
          continue;
        }
        displayed.set(name, n);
        if (expected === null) {
          set(u, r, j, false);
          wrong.push(`${name} is ${cell}, but the CSV holds "${clip(raw)}" there, which is not a number`);
          continue;
        }
        const ok = sameNumber(expected, n);
        set(u, r, j, ok);
        if (!ok) wrong.push(`${name} is ${cell}, but the CSV holds ${raw}${raw === expected.toFixed(rounding) ? "" : ` (${expected.toFixed(rounding)} at ${places(rounding)})`}`);
      }
      if (wrong.length === 0) return;
      // Rows swapped (N33): the values shown are another key's.
      const other = displayed.size === 0 ? undefined : keys.find((o) => o !== k && [...displayed].every(([name, n]) => {
        const e = csvNumber(csvAt(o, name));
        return e !== null && sameNumber(roundTo(e, rounding), n);
      }));
      inText(line, `${label}: row "${clip(k)}" of the table on line ${line} does not match "${file}": ${wrong.join("; ")}`,
        `${other === undefined ? "" : `these are the CSV's values for "${clip(other)}"; check that each row's first cell names the right ${key}; `}` +
          `write the CSV's values in that row (${want.join(", ")}), each a plain number rounded to ${places(rounding)}, or correct rounding in evidence/claims.yaml`);
    });
  }
  return { problems, verdicts, byValue: false };
}

// For check C-S4 (N05): each table whose caption carries a table claim's marker, by its first body line, with
// the cells rule 7 examined, "<row>:<column>" -> true where it accepts the cell and false where C-S3 reports
// it. A cell no table claim examined is not in the map, and C-S4 reads it as it reads any table cell.
export function tableCellVerdicts(c, exemptColumns = []) {
  const exempt = new Set(exemptColumns.map((h) => String(h).trim().toLowerCase()));
  const env = evidenceOf(c);
  const units = proseUnits(c.body ?? "");
  const out = new Map();
  const seen = new Set();
  for (const claim of env.evidence.claims) {
    if (!isObject(claim) || typeof claim.id !== "string" || seen.has(claim.id)) continue;
    seen.add(claim.id);
    if (claim.kind !== "result" || !isObject(claim.table)) continue;
    for (const [line, cells] of judgeTableClaim(env, claim, units, roundingOf(claim), 0, exempt).verdicts) {
      const merged = out.get(line) ?? new Map();
      for (const [cell, ok] of cells) merged.set(cell, merged.get(cell) === true || ok);
      out.set(line, merged);
    }
  }
  return out;
}

export function check(content, ctx) {
  const findings = [];
  for (const c of content.contributions) checkContribution(c, ctx, findings);
  return findings;
}

function checkContribution(c, ctx, findings) {
  const env = evidenceOf(c);
  const { evidence } = env;
  const claims = evidence.claims.filter((e) => isObject(e) && typeof e.id === "string");
  const markers = parseMarkers(c.body ?? "");
  if (claims.length === 0 && markers.length === 0) return;

  const evidenceDir = env.dir;
  const claimsFile = join(evidenceDir, "claims.yaml");
  const offset = lineOffset(c);
  const byId = new Map();
  for (const claim of claims) if (!byId.has(claim.id)) byId.set(claim.id, claim);
  const units = proseUnits(c.body ?? "");
  const refKeys = new Set(evidence.references.filter(isObject).map((r) => r.key));
  const unitForms = ctx.standard?.numbers?.unit_forms ?? {};
  const exemptColumns = new Set((ctx.standard?.numbers?.exempt_columns ?? []).map((h) => String(h).trim().toLowerCase()));
  const knownUnits = new Set([
    ...(ctx.standard?.numbers?.units ?? []),
    ...Object.keys(unitForms),
    ...Object.values(unitForms).flat().map((f) => f.replace("{n}", "").trim())
  ]);

  const add = (file, message, fix, line) => {
    findings.push({ file, rule: "claims", check: "C-S3", ...(line === undefined ? {} : { line }), message, fix });
  };
  const addClaim = (message, fix) => add(claimsFile, message, fix);

  // 1. Markers resolve; entries are used.
  const used = new Set();
  const unresolved = new Set();
  for (const m of markers) {
    if (byId.has(m.id)) {
      used.add(m.id);
    } else if (!unresolved.has(m.id)) {
      unresolved.add(m.id);
      add(c.file, `the marker [claim:${m.id}] on line ${m.line + offset} has no entry in evidence/claims.yaml`,
        `add an entry with id "${m.id}" to evidence/claims.yaml, or remove the marker`, m.line + offset);
    }
  }
  for (const id of byId.keys()) {
    if (used.has(id)) continue;
    addClaim(`claim "${id}" is in evidence/claims.yaml but no [claim:${id}] marker in index.md uses it`,
      `put [claim:${id}] after the statement it supports, or remove the entry`);
  }

  // The units that carry a claim's marker. A caption line under a paragraph is both a sentence and
  // the table's caption, so the same place can come twice; the checks below accept the value in
  // any of them and report once per value.
  const carrying = (id) => units.filter((u) => u.markers.includes(id) || (u.kind === "table" && u.text.includes(`[claim:${id}]`)));

  const formsOf = (v, rounding) => {
    const places = Math.max(rounding, decimalsOf(v.value));
    return [...new Set([...formatValue(v.value, places, v.unit, unitForms), ...formatValue(v.value, decimalsOf(v.value), v.unit, unitForms)])];
  };

  // When the number is there but not with the registered unit, say what it is written with.
  const unitHint = (texts, v, forms, rounding) => {
    const bare = [...new Set([...formatValue(v.value, Math.max(rounding, decimalsOf(v.value))), ...formatValue(v.value, decimalsOf(v.value))])];
    for (const raw of texts) {
      const text = raw.replace(/−/g, "-");
      for (const n of bare) {
        const re = new RegExp(String.raw`(?<![\p{L}\p{N}_])(?<![\p{N}][.,])${escapeRe(n)}(?![\p{N}_])(?![.,]\p{N})(%|[ \u00a0]?[\p{L}]+)?`, "u");
        const m = re.exec(text);
        if (!m) continue;
        const tail = m[1] ?? "";
        const word = tail.trim();
        if (word !== "" && (word === "%" || !/^[ \u00a0]/.test(tail) || knownUnits.has(word))) {
          return `${n} is there, but written as "${n}${tail}"; the registered unit is ${v.unit}`;
        }
        return `${n} is shown without its unit (${v.unit})`;
      }
    }
    return null;
  };

  const checkDisplay = (claim, v, rounding, hasFile) => {
    if (typeof v.value !== "number" || !used.has(claim.id)) return;
    const forms = formsOf(v, rounding);
    const where = carrying(claim.id);
    if (where.length === 0) return;
    const texts = where.map((u) => u.text.replace(MARKER_TEXT_RE, ""));
    if (texts.some((t) => appearsIn(t, forms))) return;
    const lines = [...new Set(where.map((u) => u.line + offset))].sort((a, b) => a - b);
    const what = where.some((u) => u.kind === "table") ? "table" : "sentence";
    const hint = v.unit ? unitHint(texts, v, forms, rounding) : null;
    const accepted = forms.map((f) => `"${f}"`).join(" or ");
    add(c.file,
      `claim "${claim.id}": ${hint ?? `the registered value ${forms[0]} is not shown in the ${what} that carries [claim:${claim.id}]`} (line ${lines.join(", ")})`,
      `write ${accepted} in that ${what}, or correct the registered value${hasFile ? ", scale" : ""} or rounding in evidence/claims.yaml so it matches the text` +
        (v.unit ? `; if the text states the number on another scale (cents for dollars), register the value in that unit` : ""),
      lines[0]);
  };

  // A value backed by a JSON, YAML or CSV file. `withRun` is false for an observation value, which names no run.
  const checkFileValue = (claim, v, rounding, withRun) => {
    const label = `claim "${claim.id}": value ${v.value}${v.unit ? " " + v.unit : ""}`;
    const ext = extensionOf(v.file);
    if (!POINTER_EXTENSIONS.includes(ext)) {
      addClaim(`${label} points into "${v.file}", but only .json, .yaml, .yml and .csv files can carry a checked value`,
        "write a small JSON or CSV file with the number and point to it, or register the number as an observation with a locator");
      return;
    }
    const cell = CSV_POINTER_RE.exec(v.pointer);
    if (ext === ".csv" && !cell) {
      addClaim(`${label}: "${v.pointer}" is a JSON Pointer, but "${v.file}" is a CSV file`,
        "point to a cell as row:<n>,col:<name>, data rows counted from 1 (row:1 is the first row under the header)");
      return;
    }
    if (ext !== ".csv" && cell) {
      addClaim(`${label}: the pointer "${v.pointer}" is for CSV files, but "${v.file}" is ${ext === ".json" ? "JSON" : "YAML"}`,
        "write a JSON Pointer such as /accuracy or /scores/0/f1, or point to the CSV that holds the number");
      return;
    }
    const source = sourceOf(env, label, v.file, v.run, withRun, "value");
    if (source.problem) addClaim(source.problem.message, source.problem.fix);
    if (!source.abs) return;

    const data = env.read(source.abs, ext);
    if (!data.ok) {
      if (ext === ".csv") addClaim(`${label}: "${v.file}" cannot be read as CSV (${data.error})`, CSV_FIX);
      else addClaim(`${label}: "${v.file}" cannot be parsed (${data.error})`, `correct the ${ext === ".json" ? "JSON" : "YAML"} syntax in the file, or rerun the command that wrote it`);
      return;
    }
    let found;
    if (cell) {
      const { header, rows } = data.doc;
      const n = Number(cell[1]);
      if (n < 1 || n > rows.length) {
        addClaim(`${label}: the pointer "${v.pointer}" names data row ${n}, but "${v.file}" has ${rows.length} data row${rows.length === 1 ? "" : "s"} (row:1 is the first row under the header)`,
          "correct the row number in the pointer: data rows are counted from 1, the header not included");
        return;
      }
      const j = header.indexOf(cell[2]);
      if (j < 0) {
        addClaim(`${label}: "${v.file}" has no column "${clip(cell[2])}"; its columns are ${header.map(clip).join(", ")}`,
          "correct the column name in the pointer to one the CSV's header has");
        return;
      }
      found = csvNumber(rows[n - 1][j]);
      if (found === null) {
        addClaim(`${label}: the cell at ${v.pointer} in "${v.file}" holds "${clip(rows[n - 1][j])}", which is not a number`,
          "write the cell as a plain decimal number (78.9 or 7.89e1) in the file, or point to the cell that holds the number");
        return;
      }
    } else {
      const at = resolvePointer(data.doc, v.pointer);
      if (!at.found) {
        addClaim(`${label}: the pointer "${v.pointer}" resolves to nothing in "${v.file}"`,
          "correct the pointer (a JSON Pointer such as /accuracy or /scores/0/f1), or register the file that holds the number");
        return;
      }
      if (typeof at.value !== "number" || !Number.isFinite(at.value)) {
        addClaim(`${label}: the pointer "${v.pointer}" in "${v.file}" holds ${shown(at.value)}, which is not a number`,
          "write the number as a JSON or YAML number (78.9, not \"78.9\") in the file, or point to the field that holds it");
        return;
      }
      found = at.value;
    }
    const scale = v.scale ?? 1;
    const expected = roundTo(found * scale, rounding);
    if (!sameNumber(expected, v.value)) {
      addClaim(
        `${label}: "${v.file}" holds ${found} at ${v.pointer}; times scale ${scale} and rounded to ${places(rounding)} that is ${expected}, not ${v.value}`,
        `set value to ${expected}, or correct the scale, the rounding or the pointer, and make the text show the same number`
      );
    }
  };

  // A table claim (rule 7): its problems, and the notice when its cells were matched by value only.
  const checkTable = (claim, rounding) => {
    const { problems, byValue } = judgeTableClaim(env, claim, units, rounding, offset, exemptColumns);
    for (const p of problems) {
      if (p.line === undefined) addClaim(p.message, p.fix);
      else add(c.file, p.message, p.fix, p.line);
    }
    if (byValue) ctx.notices?.push(`${claim.id}: table cells matched by value only; row and column correspondence is a reviewer matter`);
  };

  // The artifact of an observation claim: its kind and, for text, its content.
  const artifactOf = (claim) => {
    const resolved = resolveInside(evidenceDir, claim.artifact);
    if (!resolved.ok) {
      if (resolved.reason === "missing") {
        addClaim(`claim "${claim.id}": the artifact "${claim.artifact}" does not exist`,
          "add the file under evidence/ (an example, a log excerpt or a screenshot), or correct the path in the claim");
      }
      return null;
    }
    if (isText(claim.artifact)) {
      let text;
      try {
        text = readFileSync(resolved.abs, "utf8");
      } catch {
        text = "";
      }
      if (!/\S/.test(text)) {
        addClaim(`claim "${claim.id}": the artifact "${claim.artifact}" is empty`,
          "put the example or output the claim rests on into the file (at least one non-blank line)");
        return null;
      }
      return { kind: "text", text };
    }
    if (isBinary(claim.artifact)) {
      if (!imageHeaderOk(resolved.abs)) {
        addClaim(`claim "${claim.id}": the artifact "${claim.artifact}" is not a valid image (its header does not match its extension, or the file is empty)`,
          "save the screenshot again as a real image file, or register a text artifact instead");
        return null;
      }
      return { kind: "image" };
    }
    return { kind: "other" };
  };

  const checkObservationValue = (claim, v, rounding, artifact) => {
    const label = `claim "${claim.id}": value ${v.value}${v.unit ? " " + v.unit : ""}`;
    if (v.file !== undefined && v.pointer !== undefined) checkFileValue(claim, v, rounding, false);
    if (!artifact || (v.file !== undefined && v.pointer !== undefined && v.locator === undefined)) return;
    const forms = formsOf(v, rounding);
    if (artifact.kind !== "text") {
      addClaim(`${label} cannot be found in "${claim.artifact}", which is not a text file`,
        "show the number in a text artifact and register that, point to a JSON file with file and pointer, or remove the value");
      return;
    }
    if (v.locator !== undefined) {
      const lines = artifact.text.split(/\r\n|\r|\n/);
      if (lines.at(-1) === "") lines.pop();
      const n = Number(v.locator.slice(1));
      if (n < 1 || n > lines.length) {
        addClaim(`${label}: the locator ${v.locator} is outside "${claim.artifact}", which has only ${lines.length} line${lines.length === 1 ? "" : "s"}`,
          `correct the locator to the line of the artifact that shows ${forms[0]}`);
      } else if (!appearsIn(lines[n - 1], forms)) {
        addClaim(`${label} is not on line ${n} of "${claim.artifact}"`,
          `correct the locator to the line that shows ${forms[0]}, or correct the value`);
      }
      return;
    }
    if (appearsIn(artifact.text, forms)) {
      ctx.notices?.push(`${claim.id}: ${forms[0]} found in ${claim.artifact}; this is a presence check, not verification`);
    } else {
      addClaim(`${label} is not found in "${claim.artifact}"`,
        `add the line that shows ${forms[0]} to the artifact, give the value a locator (L<n>) or a file and pointer, or correct the value`);
    }
  };

  // 2. Each claim by kind.
  for (const claim of byId.values()) {
    const values = Array.isArray(claim.values) ? claim.values.filter(isObject) : [];
    const rounding = roundingOf(claim);

    if (claim.kind === "citation") {
      const refs = Array.isArray(claim.refs) ? claim.refs : [];
      for (const key of refs) {
        if (refKeys.has(key)) continue;
        addClaim(`claim "${claim.id}" cites "${key}", which is not in evidence/references.yaml`,
          `add an entry with key "${key}" to evidence/references.yaml, or correct the key in the claim`);
      }
      if (!nonEmpty(claim.locator) && !nonEmpty(claim.excerpt)) {
        ctx.notices?.push(`${claim.id}: no locator or excerpt; reviewers may report insufficient evidence`);
      }
      for (const v of values) checkDisplay(claim, v, rounding, false);
      continue;
    }

    if (claim.kind === "result") {
      for (const v of values) checkOne(claim, v, rounding);
      // An entry no marker uses was reported above; its table is not looked for a second time.
      if (isObject(claim.table) && used.has(claim.id)) checkTable(claim, rounding);
      continue;
    }

    if (claim.kind === "observation" && typeof claim.artifact === "string") {
      const artifact = artifactOf(claim);
      for (const v of values) {
        checkObservationValue(claim, v, rounding, artifact);
        checkDisplay(claim, v, rounding, v.file !== undefined);
      }
    }
  }

  // A result value: its file, then its display.
  function checkOne(claim, v, rounding) {
    if (typeof v.file === "string" && typeof v.pointer === "string") checkFileValue(claim, v, rounding, true);
    checkDisplay(claim, v, rounding, true);
  }
}
