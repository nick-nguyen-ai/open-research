// C-S4, numbers in prose (spec 5.3, "Numbers in prose"): a sentence, list item, quote, heading or
// table that contains a measured number must carry a claim marker, and every measured number in it
// must be a value registered under one of its own markers.
//
// The rule is bounded on purpose: the number token, the measured definition and the exemptions
// below are spec 5.3 and nothing more. Every word list comes from the standard's numbers.yaml, so
// adding a unit, label or name is a standard release with a test in both directions, not a code
// change.
//
// Known limits of C-S4 (the governance document lists the same):
// - A number written as a word is read in two forms only: before a unit or count noun ("three seconds", "twelve
//   runs") and in "<n> of <n>" ("seven of ten"). Before a count noun, a word worth 10 or less is exempt, as its
//   digits are ("two runs" passes like "2 runs"). Any other passes: "errors fell from nine to two", "twice as fast", "two hundred
//   queries", "nine in ten". The word "one" before a unit or count noun is read as wording ("one second"), as is
//   "point" or "points" after a number word ("two points stand out"); in digits "8 points" is still measured.
// - "<n> of <n>" or "<n> out of <n>" (also with "the" after "of") is a fraction in digits or words, and both
//   numbers must be registered. It is not read after a label ("page 2 of 10") unless a unit or count noun follows
//   it ("step 7 of 10 requests" is read; so is a count noun used as a verb: "Step 2 of 5 runs the linter"; and a
//   noun that is no count noun leaves it unread: "In each round 300 queries ran"), with a year on either side, or
//   when it is "one of <n>" with the word "one" ("one of six queues"): the total then reads as it would alone;
//   "one out of ten" is still read. A total from 1900 to 2100 followed by a unit or count noun is no year, so
//   "7 of 2000 samples" reads both numbers.
// - A number written as inline code escapes the check: `98%` passes.
// - An integer of ten or fewer with no unit escapes, even before a count noun: "improved by 8" and
//   "8 files" pass. Points are a unit, so "8 points" is measured. Count nouns only tell a count
//   (2024 samples) from a year.
// - Coverage is by value, not by unit: a registered `100 %` also covers "100 samples" in the
//   same sentence.
// - A plain integer from 1900 to 2100 reads as a year: "improved by 2000", "from 2000" and
//   "throughput was 2000" pass.
// - A version after a name that is neither in `names` nor in the frontmatter `tools` is flagged
//   ("Llama 3.1"), as is a day before a month ("20 November 2026"); each finding says how to write it.
// - Digits joined to letters are not read as numbers: "5k requests" and "4k-token" pass.
// - When a unit carries a marker that does not resolve (no entry, or values that are not numbers),
//   C-S4 stays silent for that unit and C-S3 reports the marker; once C-S3 is fixed, the author may
//   see C-S4 findings for that unit on the next run.
// C-S4 is an evidence-discipline aid, not a proof; reviewers check that no claim is stronger than
// its evidence (C-R4).
//
// Each finding names the number, the line and why it was read as measured, and its fix gives the
// three ways out: register it under a marker, cite it, or write a setting as code.
//
// What this rule leaves to C-S3: a marker with no entry in claims.yaml (its numbers are not
// reported a second time), and each table cell a table claim's rule 7 examined (N05): a cell rule 7
// accepts is covered, and one it rejects is C-S3's finding. Every other cell of that table is read here.
import { CITATION_NUMBERS_RE, lineAt, linesWithoutCode, proseUnits } from "../prose.js";
import { lineOffset, sameNumber, tableCellVerdicts } from "./claims.js";

export const CHECKS = ["C-S4"];
export const KIND = "publication";

// The exemptions, in the words the governance document lists them (docs/governance.md, "Honest limits";
// test/governance-doc.test.js compares the two, and holds each sentence to 26 words). The lists in backticks
// are numbers.yaml's.
export const EXEMPTIONS = [
  { id: "iso-date", text: "An ISO date: 2026-11-20." },
  { id: "year", text: "An integer from 1900 to 2100 with no unit or count noun after it is read as a year. Examples: in 2025, (Lewis et al., 2020), from 2019 to 2024, 2019-2024. A decade such as 1990s is not a number. `2024 samples` is still measured." },
  { id: "label", text: "A plain numeral directly after a label in `labels`: section 3, figure 2, port 8080, status 404." },
  { id: "name", text: "A plain numeral directly after a name in `names` or in the contribution's own frontmatter `tools`, joined by a space, hyphen or slash. Examples: Python 3.12, GPT-4, CIFAR-100, ISO 27001, TLS 1.3, HTTP/2, and Node 20 when `tools` lists Node." },
  { id: "suffix", text: "A numeral joined by a hyphen to a suffix in `suffixes`: 128-bit." },
  { id: "version", text: "A version with a v prefix or two or more dots is not a number token: v2.1.0, 3.12.1. Nor are digits joined to letters, such as the commit 0e9b8fb9 or the line reference L217." },
  { id: "list-numbering", text: "The number that starts a numbered list item." },
  { id: "heading-numbering", text: "The number that starts a numbered heading, before a full stop or a closing parenthesis, as each step heading of a Tutorial starts: 11. Check the output." },
  { id: "citation-number", text: "A numeric citation in square brackets, as the templates cite sources: [12], [3, 12], [11-14]." },
  { id: "column", text: "A cell in a table column headed by a name in `exempt_columns`: Year, Date." },
  { id: "section", text: "Everything in a `##` section named in `exempt_sections`: Prerequisites, Tested on, References." },
  { id: "labelled-line", text: "Each line that starts with a label named in `exempt_lines` for its `##` section, after the label: the Time: line of a Tutorial's Outcome box." },
  { id: "code", text: "Everything in inline code, fenced code, an HTML comment or a link target, including a bare URL such as http://localhost:8080/runs/4521." },
  { id: "quotation", text: "A number inside quotation marks, or in a block quote, that carries the marker of a citation claim." }
];

const MARKER_RE = /\[claim:([a-z0-9][a-z0-9-]*)\]/g;
// The number that starts a numbered heading: digits, then a full stop or a closing parenthesis, then a space.
const HEADING_NUMBER_RE = /^(\d+)[.)][ \t]/;
const BARE_URL_RE = /\b(?:https?|ftp):\/\/[^\s<>()]+/g;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const anyOf = (list) => [...new Set(list)].sort((a, b) => b.length - a.length).map(escapeRe).join("|");
const lower = (s) => s.trim().toLowerCase();
const SIGNS = "+-\u2212";
const isWordChar = (ch) => ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);

// A numeral directly after one of `names`, joined by a space, hyphen or slash.
const nameBefore = (names) => new RegExp(String.raw`(?<![\p{L}\p{N}_])(?:${anyOf(names)})[ \u00a0\/-]$`, "iu");

// The patterns built from numbers.yaml. A unit counts whether it is in `units` or in `unit_forms`
// (the unit itself or a written form after the number), so `5 percent` and `4 sec` are measured.
function patterns(numbers) {
  const written = Object.values(numbers.unit_forms).flat().filter((f) => f.startsWith("{n}")).map((f) => f.slice(3).trim());
  const units = anyOf([...numbers.units, ...Object.keys(numbers.unit_forms), ...written].filter(Boolean));
  // A unit after a number word is a word too ("five percent", "three seconds"); a symbol such as "%" is not written so.
  const wordUnits = anyOf([...numbers.units, ...Object.keys(numbers.unit_forms), ...written].filter((u) => /^\p{L}[\p{L} ]*$/u.test(u)));
  const word = String.raw`(?<![\p{L}\p{N}_])`;
  return {
    // The number token (spec 5.3): digits with optional thousands commas, decimal part, exponent and
    // fraction, then `%`, a multiplier or a unit (with or without a space), bounded by characters that
    // are not letters or digits. Digits joined to a dot and more digits (a version) are no token.
    token: new RegExp(
      String.raw`(?<![\p{L}\p{N}_])(?<!\p{N}[.\/])(?!(?:19|20)\d0s(?![\p{L}\p{N}_]))` +
        String.raw`(?:(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?|(\.\d+))` +
        String.raw`([eE][+\-\u2212]?\d+)?` +
        String.raw`(?:\/(\d+(?:\.\d+)?))?` +
        String.raw`(?:(%|[x\u00d7])|[ \u00a0](${anyOf(numbers.multiplier_words)})(?=[ \u00a0]+(?:${anyOf(numbers.comparison_words)})(?![\p{L}\p{N}_]))|[ \u00a0]?(${units}))?` +
        String.raw`(?![\p{L}\p{N}_])(?![.\/]\p{N})`,
      "gu"
    ),
    countNoun: new RegExp(String.raw`^[ \u00a0]+(${anyOf(numbers.count_nouns)})(?![\p{L}\p{N}_])`, "iu"),
    // A unit or count noun right after a number: a number from 1900 to 2100 there is not a year (spec 5.3).
    measureAfter: new RegExp(String.raw`^[ \u00a0]?(?:${units}|${anyOf(numbers.count_nouns)})(?![\p{L}\p{N}_])`, "iu"),
    currency: [...numbers.currency_symbols].sort((a, b) => b.length - a.length),
    isoDate: /(?<![\p{L}\p{N}_])\d{4}-\d{2}-\d{2}(?!\d)/gu,
    labelBefore: new RegExp(String.raw`${word}(?:${anyOf(numbers.labels)})[ \u00a0]+$`, "iu"),
    nameBefore: nameBefore(numbers.names),
    names: [...numbers.names],
    suffixAfter: new RegExp(String.raw`^-(?:${anyOf(numbers.suffixes)})(?![\p{L}\p{N}_])`, "iu"),
    monthAfter: new RegExp(String.raw`^[ \u00a0]+(${anyOf(numbers.months)})(?![\p{L}\p{N}_])(?:,?[ \u00a0]+(\d{4})(?!\d))?`, "iu"),
    months: [...numbers.months],
    columns: new Set(numbers.exempt_columns.map(lower)),
    sections: new Set(numbers.exempt_sections.map(lower)),
    // `exempt_lines`, "<section>: <label>": a map from a section to the line labels exempt in it.
    labelledLines: numbers.exempt_lines.reduce((map, entry) => {
      const at = entry.indexOf(":");
      const section = lower(entry.slice(0, at));
      return map.set(section, [...(map.get(section) ?? []), entry.slice(at + 1).trim()]);
    }, new Map()),
    ...wordPatterns(numbers, wordUnits)
  };
}

// Numbers written as words (numbers.yaml `number_words`, each word with its value), and the phrases read as a count
// out of a total. A word is read as a quantity before a unit or count noun ("twelve runs", "three seconds"). A phrase
// "<n> of <n>" or "<n> out of <n>", optionally with "the" after "of", is read as a fraction whether its numbers are
// digits or words ("7 of 10", "seven of the ten", "three out of 5"). A word joined by a hyphen to another word that
// is not a number ("a one-off", "two-step") is not a number. A tens word and a units word joined by a hyphen
// ("twenty-one") are one number. A digit side is a whole number not inside a longer number ("0.7 of ten" is no phrase);
// a unit glued to a digit total ends the phrase ("7 of 2000ms"), but a decade is no total ("3 of the 2010s papers").
function wordPatterns(numbers, units) {
  const values = new Map(Object.entries(numbers.number_words).map(([w, v]) => [w.toLowerCase(), v]));
  const tens = [...values].filter(([, v]) => v >= 20 && v % 10 === 0).map(([w]) => w);
  const ones = [...values].filter(([, v]) => v >= 1 && v <= 9).map(([w]) => w);
  const word = String.raw`(?:(?:${anyOf(tens)})-(?:${anyOf(ones)})|${anyOf([...values.keys()])})`;
  const alone = String.raw`(?<![\p{L}\p{N}_-])(?<!\p{N}[.,])`;
  const ends = String.raw`(?![\p{L}\p{N}_]|-[\p{L}\p{N}]|[.,]\p{N})`;
  const gap = String.raw`[ \u00a0]+`;
  const side = String.raw`(${word}|\d{1,3}(?:,\d{3})+|\d+)`;
  return {
    wordValue: (w) => {
      const [t, o] = lower(w).split("-");
      return o === undefined ? values.get(t) : values.get(t) + values.get(o);
    },
    isWord: (s) => !/^\d/.test(s),
    // A unit may be glued to a digit total ("7 of 2000ms"): the phrase ends before it.
    countOf: new RegExp(String.raw`${alone}${side}${gap}(?:out${gap})?of${gap}(?:the${gap})?${side}(?:${ends}|(?<=\d)(?!s(?![\p{L}\p{N}_])(?<=(?<!\p{N})(?:19|20)\d0s))(?=(?:${units})(?![\p{L}\p{N}_])))`, "giu"),
    wordUnit: new RegExp(String.raw`^(?:${units})$`, "iu"),
    wordBefore: new RegExp(String.raw`${alone}(${word})${gap}(${anyOf(numbers.count_nouns)}|${units})${ends}`, "giu")
  };
}

// A unit that is mostly wording after a number word ("two points stand out"): not read there. In digits it is still
// a unit ("8 points").
const WORDING_UNITS = new Set(["point", "points"]);

// The quantities read from phrases in `masked` (see wordPatterns), as tokens like tokensIn's:
// - "<n> of <n>" is one token, read as a fraction: both numbers must be registered. It is not read when a side is a
//   year ("one of 2024's best"; a total followed by a unit or count noun is no year: "7 of 2000 samples") or "'s"
//   follows it, and when it is "one of <n>" with the word "one" ("one of six
//   queues"), an idiom: the total is then read as it would be alone ("one of twelve runs" reads "twelve runs"). "one out
//   of <n>" is no idiom and is read. A side may group thousands with commas ("7 of 1,200").
// - A number word before a unit or count noun. The word "one" there is mostly wording ("one second thought") and is
//   not read, nor is a unit in WORDING_UNITS. Before a count noun that is not also a unit, a word worth 10 or less
//   is exempt, as "2 runs" is in digits (spec 5.3): "two runs" passes, "twelve runs" and "three seconds" are read.
function phraseTokensIn(masked, p) {
  const tokens = [];
  const taken = [];
  const token = (index, raw, value, denominator, reason, digits, word) => ({
    index, raw, before: masked.slice(0, index), after: masked.slice(index + raw.length), value, denominator, reason, digits, word
  });
  const num = (s) => (p.isWord(s) ? p.wordValue(s) : Number(s.replace(/,/g, "")));
  const yearLike = (s) => !p.isWord(s) && /^\d{4}$/.test(s) && Number(s) >= 1900 && Number(s) <= 2100;
  for (const m of masked.matchAll(p.countOf)) {
    const [raw, a, b] = m;
    const end = m.index + raw.length;
    const rest = masked.slice(end);
    if (yearLike(a) || (yearLike(b) && !p.measureAfter.test(rest)) || /^['\u2019]s(?![\p{L}\p{N}_])/u.test(rest)) continue;
    if (p.isWord(a) && num(a) === 1 && !/^\S+[ \u00a0]+out[ \u00a0]/iu.test(raw)) continue;
    const words = p.isWord(a) || p.isWord(b);
    tokens.push(token(m.index, raw, num(a), num(b), words ? "it is a count out of a total, written in words" : "it is a count out of a total, read as a fraction",
      `${num(a)} of ${num(b)}`, words));
    taken.push([m.index, end]);
  }
  for (const m of masked.matchAll(p.wordBefore)) {
    const [raw, w, after] = m;
    const value = p.wordValue(w);
    if (value === 1 || WORDING_UNITS.has(lower(after)) || taken.some(([a, b]) => m.index < b && m.index + raw.length > a)) continue;
    // A unit wins over a count noun ("tokens" is both), as it does for digits.
    const kind = p.wordUnit.test(after) ? "unit" : "count noun";
    if (kind === "count noun" && value <= 10) continue;
    tokens.push(token(m.index, raw, value, null, `it is a number written as a word before the ${kind} "${after}"`, `${value} ${after}`, true));
  }
  return { tokens: tokens.sort((x, y) => x.index - y.index), taken };
}

const toNumber = (s) => Number(s.replace(/,/g, "").replace(/\u2212/g, "-"));

// Every number token in `text`, with what makes it measured and what an exemption needs to know.
// `text` with what is never a number blanked out, lengths kept: a bare URL is a link target (prose.js removes only the
// targets of [text](url) and <url>), and a numeric citation in brackets ([12], [3, 12], [11-14]) is a reference.
function maskedText(text, p) {
  const blank = (s) => " ".repeat(s.length);
  return text.replace(p.isoDate, blank).replace(BARE_URL_RE, blank).replace(CITATION_NUMBERS_RE, blank);
}

function tokensIn(text, p) {
  const masked = maskedText(text, p);
  const tokens = [];
  for (const m of masked.matchAll(p.token)) {
    const [, whole, fraction, bare, exponent, denominator, mark, timesWord, unit] = m;
    let start = m.index;
    let sign = "";
    let currency = "";
    const takeSign = () => {
      if (!sign && SIGNS.includes(text[start - 1] ?? "\0") && !isWordChar(text[start - 2])) { sign = text[start - 1]; start--; }
    };
    takeSign();
    const symbol = p.currency.find((s) => text.slice(start - s.length, start) === s && !isWordChar(text[start - s.length - 1]));
    if (symbol) { currency = symbol; start -= symbol.length; takeSign(); }
    const end = m.index + m[0].length;
    const noun = p.countNoun.exec(text.slice(end));
    const negative = sign === "-" || sign === "\u2212";
    const core = bare ?? whole + (fraction ?? "");
    const value = (negative ? -1 : 1) * toNumber(core + (exponent ?? ""));
    tokens.push({
      index: start,
      raw: text.slice(start, end) + (noun ? noun[0] : ""),
      before: text.slice(0, start),
      after: text.slice(end),
      value,
      denominator: denominator === undefined ? null : toNumber(denominator),
      integer: !fraction && !bare && !exponent ? Math.abs(toNumber(whole)) : null,
      digits: whole ?? "",
      percent: mark === "%" || unit === "%",
      multiplier: (mark !== undefined && mark !== "%") || timesWord !== undefined,
      currency,
      exponent: Boolean(exponent),
      decimal: Boolean(fraction || bare),
      unit: unit && unit !== "%" ? unit : null,
      noun: noun ? noun[1] : null
    });
  }
  return tokens;
}

// Why a token is a measured number (spec 5.3), or null when it is not one.
function measuredReason(t) {
  if (t.percent) return "it is a percentage";
  if (t.multiplier) return "it is a multiplier";
  if (t.currency) return `it has the currency symbol "${t.currency}"`;
  if (t.denominator !== null) return "it is a fraction";
  if (t.exponent) return "it is in scientific notation";
  if (t.unit) return `it is followed by the unit "${t.unit}"`;
  if (t.decimal) return "it has a decimal point";
  // A count noun only tells a count from a year; it makes no other integer measured.
  if (t.noun && t.integer >= 1900 && t.integer <= 2100) return `it is followed by the count noun "${t.noun}", so it is a count, not a year`;
  if (t.integer > 10) return "it is an integer above 10";
  return null;
}

// A plain numeral: nothing on it says it is a measurement. Only a plain numeral can be exempted by
// what stands before or after it, so `status 99.5%` and `by 2000 samples` stay measured.
const isPlain = (t) => !t.percent && !t.multiplier && !t.currency && t.denominator === null && !t.exponent && !t.unit && !t.noun;
// An integer from 1900 to 2100 with no unit or count noun is read as a year, wherever it stands.
const isYearLike = (t) => isPlain(t) && t.value === t.integer && /^\d{4}$/.test(t.digits) && t.integer >= 1900 && t.integer <= 2100;

// The exemption that applies to a token from its own words, or null.
function exemptionOf(t, p) {
  if (!isPlain(t)) return null;
  if (isYearLike(t)) return "year";
  if (p.labelBefore.test(t.before)) return "label";
  if (p.nameBefore.test(t.before)) return "name";
  if (p.suffixAfter.test(t.after)) return "suffix";
  return null;
}

// Spans of text inside quotation marks.
function quotedSpans(text) {
  return [...text.matchAll(/"[^"]*"|\u201c[^\u201d]*\u201d/g)].map((m) => [m.index, m.index + m[0].length]);
}

const readable = (claim) => claim.values === undefined
  || (Array.isArray(claim.values) && claim.values.every((v) => typeof v?.value === "number" && Number.isFinite(v.value)));

const UNIT_NAMES = { sentence: "sentence", "list-item": "list item", quote: "quote", heading: "heading", table: "table" };

export function check(content, ctx) {
  const numbers = ctx.standard?.numbers;
  if (!numbers) return [];
  const p = patterns(numbers);
  const findings = [];
  for (const c of content.contributions) checkContribution(c, p, findings);
  return findings;
}

// The body with each exempt labelled line (`exempt_lines`) blanked after its label, so no number on it is
// read. The line stays, with its label and any claim marker, so a block quote is not split and every
// line number holds. A heading or label inside code is not one.
function maskLabelledLines(body, p) {
  if (p.labelledLines.size === 0) return body;
  const raw = String(body).split(/\r\n|\r|\n/);
  let labels = null;
  linesWithoutCode(body).forEach((line, i) => {
    const heading = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t#]*$/.exec(line);
    if (heading) {
      if (heading[1].length === 2) labels = p.labelledLines.get(lower(heading[2].replace(/[*_]/g, ""))) ?? null;
      return;
    }
    if (!labels) return;
    const label = new RegExp(String.raw`^[ \t]{0,3}(?:>[ \t]?)*[ \t]*(?:[-*+][ \t]+)?(?:\*\*|__)?(?:${anyOf(labels)})(?:\*\*|__)?[ \t]*:(?:\*\*|__)?`, "i").exec(raw[i]);
    if (!label || !label[0].trim()) return;
    const rest = raw[i].slice(label[0].length).replace(/(\[claim:[a-z0-9][a-z0-9-]*\])|[^]/g, (ch, marker) => marker ?? " ");
    raw[i] = raw[i].slice(0, label[0].length) + rest;
  });
  return raw.join("\n");
}

function checkContribution(c, standardPatterns, findings) {
  const body = maskLabelledLines(c.body ?? "", standardPatterns);
  // A tool the contribution names in its frontmatter `tools` counts as a name for its versions.
  const tools = (Array.isArray(c.frontmatter?.tools) ? c.frontmatter.tools : [])
    .map((t) => t?.name).filter((n) => typeof n === "string" && n.trim() !== "").map((n) => n.trim());
  const p = tools.length === 0 ? standardPatterns : { ...standardPatterns, nameBefore: nameBefore([...standardPatterns.names, ...tools]) };
  const offset = lineOffset(c);
  const claims = new Map();
  for (const e of c.evidence?.claims ?? []) {
    if (e !== null && typeof e === "object" && typeof e.id === "string" && !claims.has(e.id)) claims.set(e.id, e);
  }
  // The table cells a table claim's rule 7 examined, by table (N05).
  const examined = [...claims.values()].some((claim) => claim.table) ? tableCellVerdicts(c, [...p.columns]) : new Map();

  for (const unit of proseUnits(body)) {
    if (unit.section && p.sections.has(lower(unit.section))) continue;
    const markers = unit.kind === "table"
      ? [...new Set([...unit.markers, ...[...unit.text.matchAll(MARKER_RE)].map((m) => m[1])])]
      : unit.markers;
    // A marker with no entry, or a claim whose values are not all numbers, is already a C-S3 or
    // schema finding; its numbers are not reported a second time.
    const unresolved = markers.some((id) => !claims.has(id) || !readable(claims.get(id)));
    const cites = markers.some((id) => claims.get(id)?.kind === "citation");
    if (unit.kind === "quote" && cites) continue;
    const values = markers.flatMap((id) => (Array.isArray(claims.get(id)?.values) ? claims.get(id).values : []))
      .map((v) => v?.value).filter((v) => typeof v === "number");
    const registered = (x) => values.some((v) => sameNumber(v, x));
    const covered = (t) => registered(t.value) && (t.denominator === null || registered(t.denominator));

    const report = (t, reason, line) => {
      if (unresolved) return;
      const what = UNIT_NAMES[unit.kind];
      const shown = t.raw.trim();
      const plain = t.denominator === null ? String(t.value) : `${t.value} and ${t.denominator}`;
      const message = markers.length === 0
        ? `"${shown}" on line ${line} is read as a measured number (${reason}), and this ${what} carries no claim marker`
        : `"${shown}" on line ${line} is read as a measured number (${reason}), but no claim under ${markers.map((id) => `[claim:${id}]`).join(", ")} in this ${what} registers ${plain}`;
      const where = unit.kind === "table" ? "the table's caption (the line above or below it)" : `this ${what}`;
      // The hint that fits the case comes first, with an example made from the text itself.
      const hints = [];
      let codeExample = "seed=42";
      const date = t.phrase ? null : p.monthAfter.exec(t.after);
      const tool = isPlain(t) && !t.phrase ? /(\p{Lu}[\p{L}.-]*)[ \u00a0]$/u.exec(t.before) : null;
      if (date) {
        const month = String(p.months.findIndex((m) => m.toLowerCase() === date[1].toLowerCase()) + 1).padStart(2, "0");
        const iso = `${date[2] ?? "YYYY"}-${month}-${String(t.integer ?? t.value).padStart(2, "0")}`;
        codeExample = iso;
        hints.push(`if it is part of a date, write the date as an ISO date (${iso})`);
      } else if (tool) {
        codeExample = `${tool[1]} ${shown}`;
        hints.push(`if it is a version, list ${tool[1]} with its version in the frontmatter \`tools\`, or write it with a v prefix (${tool[1]} v${shown}) or as inline code (\`${codeExample}\`)`);
      }
      // A quantity written in words is registered and then written in digits, the form C-S3 compares with the value.
      const inDigits = t.word ? `, then write it in digits (${t.digits}), the form check C-S3 compares` : "";
      const ways = [
        markers.length === 0
          ? `register it: put a [claim:<id>] marker in ${where} and list ${plain} among that claim's values in evidence/claims.yaml${inDigits}`
          : `register it: list ${plain} among the values of one of those claims in evidence/claims.yaml${inDigits}`,
        `if the number comes from a source, cite it with a citation claim that registers ${plain}`,
        `if it is a setting rather than a result, write it as inline code (for example \`${codeExample}\`)`
      ];
      findings.push({ file: c.file, rule: "numbers", check: "C-S4", line, message, fix: [...hints, ...ways].join("; ") });
    };

    // `lineOf(index)` is the file line of an offset in `text`: a quote or list item spans several lines.
    const checkText = (text, lineOf, exemptSpans = []) => {
      // A marker's id may hold digits ([claim:run-2024]); it is not prose.
      const unmarked = text.replace(MARKER_RE, (m) => " ".repeat(m.length));
      const found = [];
      const phrases = phraseTokensIn(maskedText(unmarked, p), p);
      for (const t of tokensIn(unmarked, p)) {
        const reason = measuredReason(t);
        if (!reason || exemptionOf(t, p) || covered(t)) continue;
        // A number inside a phrase read below ("Seven of 12") is reported once, with the phrase.
        if (phrases.taken.some(([a, b]) => t.index >= a && t.index < b)) continue;
        found.push([t, reason]);
      }
      // A phrase after a label ("page two of ten", "step 2 of 5") is a position, not a quantity, unless a unit or count
      // noun follows it: "at each step 7 of 10 requests failed" is a count.
      for (const t of phrases.tokens) {
        if ((p.labelBefore.test(t.before) && !p.measureAfter.test(t.after)) || covered(t)) continue;
        found.push([{ ...t, phrase: true }, t.reason]);
      }
      for (const [t, reason] of found.sort(([a], [b]) => a.index - b.index)) {
        if (exemptSpans.some(([a, b]) => t.index >= a && t.index < b)) continue;
        report(t, reason, lineOf(t.index));
      }
    };

    if (unit.kind !== "table") {
      const spans = cites ? quotedSpans(unit.text) : [];
      // A heading's own number ("11. Fingerprint the work folder") is its position, as a list item's is; a number
      // later in the heading is still read.
      const numbering = unit.kind === "heading" ? HEADING_NUMBER_RE.exec(unit.text) : null;
      if (numbering) spans.push([0, numbering[1].length]);
      checkText(unit.text, (index) => lineAt(unit, index) + offset, spans);
      continue;
    }
    // A table: each cell on its own source line, the header row included, exempt columns skipped, and the
    // cells a table claim examined left to rule 7.
    const header = unit.cells[0] ?? [];
    const judged = examined.get(unit.line);
    unit.cells.forEach((row, r) => {
      row.forEach((cell, col) => {
        if (r > 0 && p.columns.has(lower(header[col] ?? ""))) return;
        if (judged?.has(`${r}:${col}`)) return;
        checkText(cell, () => (unit.rowLines[r] ?? unit.line) + offset);
      });
    });
  }
}
