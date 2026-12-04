// C-S3, the claim registry (spec 5.3): every marker in index.md resolves to an entry in
// evidence/claims.yaml, every entry is used, and every registered value is backed by a file and
// shown beside its marker. This is what makes "every number traces to a file" checkable.
//
// What this rule leaves to others: the shape of claims.yaml, references.yaml and the run records is
// the schema rule's (it reports `values: []` and a result claim with no values or table); a claim
// id used twice and a path that escapes evidence/ are reported when the evidence loads. This rule
// skips what those already said, so one problem is never reported twice.
//
// Not supported in Stage 1: table claims and CSV pointers (one finding says so).
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parse as parseYaml } from "yaml";
import { extensionOf, imageHeaderOk, isBinary, isText, resolveInside } from "../files.js";
import { hashFile } from "../fingerprint.js";
import { parseMarkers, proseUnits } from "../prose.js";
import { runField } from "../runs.js";
import { getValidator } from "../schemas.js";

export const CHECKS = ["C-S3"];

const POINTER_EXTENSIONS = [".json", ".yaml", ".yml"];
const SURVEY_FILES = ["survey/search-log.yaml", "survey/included.csv", "survey/excluded.csv"];
const DEFERRED_MESSAGE = "table claims and CSV pointers are not supported yet in this version of the A4E standard";
const DEFERRED_FIX = "register the numbers as values with JSON or YAML pointers, or wait for a release that supports tables";
const MARKER_TEXT_RE = /\[claim:[a-z0-9][a-z0-9-]*\]/g;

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

export function check(content, ctx) {
  const findings = [];
  for (const c of content.contributions) checkContribution(c, ctx, findings);
  return findings;
}

function checkContribution(c, ctx, findings) {
  const evidence = c.evidence ?? { claims: [], references: [], runs: [], files: [] };
  const claims = evidence.claims.filter((e) => isObject(e) && typeof e.id === "string");
  const markers = parseMarkers(c.body ?? "");
  if (claims.length === 0 && markers.length === 0) return;

  const evidenceDir = join(c.dir, "evidence");
  const claimsFile = join(evidenceDir, "claims.yaml");
  const offset = lineOffset(c);
  const byId = new Map();
  for (const claim of claims) if (!byId.has(claim.id)) byId.set(claim.id, claim);
  const units = proseUnits(c.body ?? "");
  const refKeys = new Set(evidence.references.filter(isObject).map((r) => r.key));
  const runs = new Map();
  for (const r of evidence.runs) if (typeof r.data?.id === "string" && !runs.has(r.data.id)) runs.set(r.data.id, r);
  const unitForms = ctx.standard?.numbers?.unit_forms ?? {};
  const knownUnits = new Set([
    ...(ctx.standard?.numbers?.units ?? []),
    ...Object.keys(unitForms),
    ...Object.values(unitForms).flat().map((f) => f.replace("{n}", "").trim())
  ]);
  const survey = c.frontmatter?.type === "paper" && c.frontmatter?.paper_kind === "survey";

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

  // Caches, so a file is read and hashed once.
  const dataFiles = new Map();
  const readData = (abs, ext) => {
    if (!dataFiles.has(abs)) {
      try {
        const text = readFileSync(abs, "utf8");
        dataFiles.set(abs, { ok: true, doc: ext === ".json" ? JSON.parse(text) : parseYaml(text) });
      } catch (err) {
        dataFiles.set(abs, { ok: false, error: String(err.message).split("\n")[0] });
      }
    }
    return dataFiles.get(abs);
  };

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

  // A value backed by a JSON or YAML file. `runChecked` is false for an observation value, which names no run.
  const checkFileValue = (claim, v, rounding, withRun) => {
    const label = `claim "${claim.id}": value ${v.value}${v.unit ? " " + v.unit : ""}`;
    const ext = extensionOf(v.file);
    if (!POINTER_EXTENSIONS.includes(ext)) {
      addClaim(`${label} points into "${v.file}", but only .json, .yaml and .yml files can carry a checked value`,
        "write a small JSON file with the number and point to it, or register the number as an observation with a locator");
      return;
    }
    const resolved = resolveInside(evidenceDir, v.file);
    if (!resolved.ok && resolved.reason !== "missing") return; // reported when the evidence loaded

    let record = null;
    if (withRun) {
      if (!v.run) {
        if (survey && SURVEY_FILES.includes(posix.normalize(v.file))) {
          record = null;
        } else {
          addClaim(`${label} names no run; a result value must name the run that wrote its file`,
            "add run: <run-id> to the value and make sure evidence/runs/<run-id>.yaml lists the file");
          return;
        }
      } else {
        record = runs.get(v.run);
        if (!record) {
          addClaim(`${label} names run "${v.run}", which has no record`,
            `add evidence/runs/${v.run}.yaml (the run wrapper writes it), or correct the run id in the claim`);
          return;
        }
        // A record the schema rule already rejected is not read again: one problem, one finding.
        if (!getValidator("run-record")(record.data)) return;
        const exit = runField(record.data, "exit_code");
        if (exit !== 0) {
          addClaim(
            exit === "unknown"
              ? `${label} names run "${v.run}", which has exit code unknown; an unknown exit code cannot back a result`
              : `${label} names run "${v.run}", which has exit code ${exit ?? "missing"}; a run that did not exit with code 0 cannot back a result`,
            `rerun the command under the run wrapper so it records an exit code of 0, then register the new run, or remove the claim`
          );
          return;
        }
      }
    }
    if (!resolved.ok) {
      addClaim(`${label} points into "${v.file}", which does not exist`, `write the file, or correct the path (relative to evidence/) in the claim`);
      return;
    }
    if (record) {
      const wanted = posix.normalize(v.file);
      const outputs = runField(record.data, "outputs");
      const listed = Array.isArray(outputs) ? outputs.find((o) => typeof o?.path === "string" && posix.normalize(o.path) === wanted) : undefined;
      if (!listed) {
        addClaim(`${label}: run "${v.run}" does not list "${v.file}" among its outputs`,
          `rerun so the run writes the file under evidence/results/${v.run}/ and lists it, or name the run that wrote it`);
        return;
      }
      const safe = resolveInside(evidenceDir, listed.path);
      if (!safe.ok) {
        addClaim(`${label}: run "${v.run}" lists the output path "${listed.path}", which is not allowed (${safe.reason})`,
          "write the output path relative to evidence/, with forward slashes and no .. segments");
        return;
      }
      const actual = hashFile(safe.abs);
      if (String(listed.sha256).toLowerCase() !== actual) {
        addClaim(`${label}: the SHA-256 of "${v.file}" is ${actual.slice(0, 12)}..., but run "${v.run}" recorded ${String(listed.sha256).slice(0, 12)}...; the file changed after the run`,
          `rerun the command to regenerate the file and its record, or restore the file the run wrote`);
        return;
      }
    }

    const data = readData(resolved.abs, ext);
    if (!data.ok) {
      addClaim(`${label}: "${v.file}" cannot be parsed (${data.error})`, `correct the ${ext === ".json" ? "JSON" : "YAML"} syntax in the file, or rerun the command that wrote it`);
      return;
    }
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
    const scale = v.scale ?? 1;
    const expected = roundTo(at.value * scale, rounding);
    if (!sameNumber(expected, v.value)) {
      addClaim(
        `${label}: "${v.file}" holds ${at.value} at ${v.pointer}; times scale ${scale} and rounded to ${rounding} decimal place${rounding === 1 ? "" : "s"} that is ${expected}, not ${v.value}`,
        `set value to ${expected}, or correct the scale, the rounding or the pointer, and make the text show the same number`
      );
    }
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
    const rounding = Number.isInteger(claim.rounding) && claim.rounding >= 0 ? claim.rounding : 0;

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
      const csv = isObject(claim.table) || values.some((v) => typeof v.file === "string" && extensionOf(v.file) === ".csv");
      if (csv) {
        addClaim(`claim "${claim.id}": ${DEFERRED_MESSAGE}`, DEFERRED_FIX);
        for (const v of values) if (!(typeof v.file === "string" && extensionOf(v.file) === ".csv")) checkOne(claim, v, rounding);
        continue;
      }
      for (const v of values) checkOne(claim, v, rounding);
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
