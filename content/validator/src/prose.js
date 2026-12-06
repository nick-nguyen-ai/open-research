// The one definition of prose, sentences and claim markers (spec 8.1, "Prose and
// sentences"). The style, numbers and claims checks and the governance document
// test all read prose through this module.
//
// Known overlap: a caption line (directly above or below a table, or beyond exactly one
// blank line) is both a sentence unit and the table's caption, so a marker on it appears
// on both units. A rule that
// consumes sentence and table units together must de-duplicate such markers.

const MARKER_RE = /\[claim:([a-z0-9][a-z0-9-]*)\]/g;
const ABBREVIATION_RE = /(?:^|[^\p{L}\p{N}.])(?:e\.g|i\.e|etc|vs|Fig|No|al|Dr|Mr|Mrs|Ms|Prof|cf|Eq|Sec|Tab|Ref|approx|pp?)\.$/iu;
const INITIAL_RE = /(?:^|[^\p{L}\p{N}.])\p{Lu}\.$/u;
// A fence may sit inside a list item or a block quote.
const FENCE_RE = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(`{3,}|~{3,})/;
const CITATION_NUMBERS = String.raw`\[\d+(?:\s*[,–-]\s*\d+)*\]`;
// A numeric citation in brackets: [12], [3, 12], [11-14].
export const CITATION_NUMBERS_RE = new RegExp(CITATION_NUMBERS, "g");
const BRACKET = String.raw`(?:\[claim:[a-z0-9][a-z0-9-]*\]|${CITATION_NUMBERS})`;
// A caption across a blank line: "Table 2: ...", "Table: ..." (any case), or claim markers alone.
const CAPTION_SHAPE_RE = /^\s*(?:table\s*(?:\d|:)|(?:\[claim:[a-z0-9][a-z0-9-]*\]\s*)+$)/i;
const NOT_END = String.raw`(?:(?![.?!](?:\s|\)))[^()])`;
const CITE = String.raw`\(${NOT_END}*?\b(?:19|20)\d\d[a-z]?${NOT_END}*\)`;
// What may trail a full stop and still belongs to the sentence it closes.
const TRAILER_RE = new RegExp(String.raw`^(?:[ \t]*\n?[ \t]*(?:${BRACKET}|${CITE}))*`);
const SEPARATOR_LINE_RE = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)+\|?[ \t]*$/;
const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const LIST_RE = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/;
const QUOTE_RE = /^[ \t]{0,3}>/;
const TABLE_RE = /^[ \t]*\|/;
const BREAK_RE = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const REFDEF_RE = /^[ \t]{0,3}\[[^\]]+\]:[ \t]+\S+/;
const CODE_SPAN_RE = /(?<!`)(`+)(?!`)((?:(?!\n[ \t]*\n)[\s\S])+?)(?<!`)\1(?!`)/g;

const newlines = (s) => (s.match(/\n/g) || []).join("");

// The fenced code blocks among `lines`, in order: the 0-based index of the opening fence line and of the
// closing one (the last line, with `closed` false, when the fence is never closed), the opening fence's
// indentation and the info string after it. The one reading of fences that every caller shares.
function fences(lines) {
  const found = [];
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE_RE.exec(lines[i]);
    if (open) {
      if (m && m[1][0] === open.char && m[1].length >= open.len && lines[i].replace(/^[ \t>]*/, "").trim() === m[1]) {
        found.push({ ...open, end: i, closed: true });
        open = null;
      }
    } else if (m) {
      open = { start: i, char: m[1][0], len: m[1].length, indent: m[0].length - m[1].length, info: lines[i].slice(m[0].length).trim() };
    }
  }
  if (open) found.push({ ...open, end: lines.length - 1, closed: false });
  return found;
}

function blankFences(lines) {
  for (const f of fences(lines)) for (let i = f.start; i <= f.end; i++) lines[i] = "";
  return lines;
}

// Split into lines (CRLF and CR tolerated), blank fenced code and HTML comments
// while keeping the line count, so line numbers stay true.
function stripBlocks(body) {
  const lines = blankFences(String(body).split(/\r\n|\r|\n/));
  const text = lines.join("\n").replace(/<!--[\s\S]*?(?:-->|$)/g, (c) => newlines(c));
  return text.split("\n");
}

// Inline code becomes the single token CODE (newlines inside a span are kept after
// it so later line arithmetic holds); link targets go; link and image text stays.
function cleanInline(text) {
  return text
    .replace(CODE_SPAN_RE, (c) => "CODE" + newlines(c))
    .replace(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/<(?:https?:\/\/|mailto:)[^>\s]*>/g, "");
}

const collapse = (s) => s.replace(/\s+/g, " ").trim();

// collapse(cleaned), and where each source line starts in it: `lineMap` lists { at, line } in order, `at` being
// an offset in `text` and `line` the 1-based body line of the text from there on (the first is `first`).
// Collapsing each line and joining the non-empty ones with one space gives exactly collapse(cleaned).
function collapseLines(cleaned, first) {
  let text = "";
  const lineMap = [];
  cleaned.split("\n").forEach((raw, i) => {
    const part = collapse(raw);
    if (!part) return;
    if (text) text += " ";
    lineMap.push({ at: text.length, line: first + i });
    text += part;
  });
  return { text, lineMap };
}

// The body line of offset `index` in a unit's text: from its `lineMap` when it has one, else its own line.
export function lineAt(unit, index) {
  let line = unit.line;
  for (const { at, line: l } of unit.lineMap ?? []) {
    if (at > index) break;
    line = l;
  }
  return line;
}

function markersIn(text) {
  return [...text.matchAll(MARKER_RE)].map((m) => m[1]);
}

// Split cleaned paragraph text into [{ text, offset }] sentences.
function splitSentences(s) {
  const out = [];
  let start = 0;
  const re = /[.?!]+[)"'”’*_]*(?=\s|$|\[)/g;
  let m;
  const push = (end) => {
    const raw = s.slice(start, end);
    const text = collapse(raw);
    if (text) out.push({ text, offset: start + (raw.length - raw.trimStart().length) });
    start = end;
  };
  while ((m = re.exec(s))) {
    if (m[0][0] === "." && m[0].replace(/[^.]/g, "").length === 1 && (ABBREVIATION_RE.test(s.slice(0, m.index + 1)) || INITIAL_RE.test(s.slice(0, m.index + 1)))) continue;
    // Markers written after the full stop still belong to the sentence they close.
    const end = m.index + m[0].length + TRAILER_RE.exec(s.slice(m.index + m[0].length))[0].length;
    const rest = s.slice(end);
    const next = /^\s+(.*)$/s.exec(rest);
    if (!next || next[1].trim() === "" || /^[("'“*_[]*[\p{Lu}\d]/u.test(next[1])) push(end);
  }
  push(s.length);
  return out;
}

function splitTableRow(line) {
  let row = cleanInline(line).trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  return row.split(/(?<!\\)\|/).map((c) => collapse(c.replace(/\\\|/g, "|")));
}

const isSeparatorRow = (cells) => cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c));

export function proseUnits(body) {
  const lines = stripBlocks(body);
  const units = [];
  let section = null;
  let block = null; // { type: "para" | "item" | "quote", first, lines: [] }

  const flush = () => {
    if (!block) return;
    const b = block;
    block = null;
    const cleaned = cleanInline(b.lines.join("\n"));
    if (b.type === "para") {
      for (const s of splitSentences(cleaned)) {
        units.push({
          kind: "sentence", text: s.text, line: b.first + newlines(cleaned.slice(0, s.offset)).length,
          section, markers: markersIn(s.text)
        });
      }
      return;
    }
    const { text, lineMap } = collapseLines(cleaned, b.first);
    if (!text) return;
    const unit = { kind: b.type === "item" ? "list-item" : "quote", text, line: b.first, lineMap, section, markers: markersIn(text) };
    // A list item may hold several sentences; they are split by the same logic as a paragraph's.
    if (b.type === "item") {
      unit.sentences = splitSentences(cleaned).map((s) => ({ text: s.text, line: b.first + newlines(cleaned.slice(0, s.offset)).length }));
    }
    units.push(unit);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const no = i + 1;
    if (line.trim() === "" || BREAK_RE.test(line) || REFDEF_RE.test(line)) { flush(); continue; }

    const h = HEADING_RE.exec(line);
    if (h) {
      flush();
      const text = collapse(cleanInline(h[2]));
      if (h[1].length === 2) section = text;
      if (text) units.push({ kind: "heading", level: h[1].length, text, line: no, section, markers: markersIn(text) });
      continue;
    }

    if (QUOTE_RE.test(line)) {
      let inner = line;
      while (QUOTE_RE.test(inner)) inner = inner.replace(/^[ \t]{0,3}>[ \t]?/, "");
      if (inner.trim() === "") { flush(); continue; }
      if (!block || block.type !== "quote") { flush(); block = { type: "quote", first: no, lines: [] }; }
      block.lines.push(inner);
      continue;
    }

    const pipeless = !TABLE_RE.test(line) && line.includes("|") && SEPARATOR_LINE_RE.test(lines[i + 1] ?? "");
    if (TABLE_RE.test(line) || pipeless) {
      flush();
      const first = no;
      const rows = [];
      const rowLines = [];
      let j = i;
      while (j < lines.length && (TABLE_RE.test(lines[j]) || (pipeless && lines[j].trim() !== "" && lines[j].includes("|")))) {
        const cells = splitTableRow(lines[j]);
        if (!isSeparatorRow(cells)) { rows.push(cells); rowLines.push(j + 1); }
        j++;
      }
      const captionLine = (k) => (k >= 0 && k < lines.length && lines[k].trim() !== "" && !TABLE_RE.test(lines[k])
        && !HEADING_RE.test(lines[k]) && !BREAK_RE.test(lines[k]) ? cleanInline(lines[k]) : "");
      // The caption is the line directly above or below the table, or the line beyond exactly one
      // blank line (Markdown needs a blank line after a table, and the templates put one there).
      // Across a blank line only a caption-shaped line counts, so a paragraph's marker stays its own.
      const blank = (k) => k >= 0 && k < lines.length && lines[k].trim() === "";
      const shaped = (text) => (CAPTION_SHAPE_RE.test(text) ? text : "");
      const above = blank(i - 1) ? shaped(captionLine(i - 2)) : captionLine(i - 1);
      const below = blank(j) ? shaped(captionLine(j + 1)) : captionLine(j);
      const markers = [...markersIn(above), ...markersIn(below)];
      units.push({
        kind: "table", text: rows.map((r) => r.join(" ")).join("\n"), line: first, section,
        markers: [...new Set(markers)], cells: rows, rowLines
      });
      i = j - 1;
      continue;
    }

    // Inside a paragraph only "1." starts a list; any other marker is a wrapped line.
    if (LIST_RE.test(line) && (!block || block.type !== "para" || /^[ \t]*1[.)]/.test(line))) {
      flush();
      block = { type: "item", first: no, lines: [line.replace(LIST_RE, "")] };
      continue;
    }

    if (block) block.lines.push(line);
    else block = { type: "para", first: no, lines: [line] };
  }
  flush();
  return units;
}

// The body lines with fenced code and inline code (single or multi-line spans) blanked and every
// line kept, so line numbers stay true. HTML comments are kept: they are the author's text.
export function linesWithoutCode(body) {
  const lines = blankFences(String(body).split(/\r\n|\r|\n/));
  return lines.join("\n").replace(CODE_SPAN_RE, (c) => newlines(c)).split("\n");
}

// Every fenced code block in the text: its info string (`bash`, `output file=x.txt`, or "" when there is
// none), the 1-based line of its opening fence, and its content lines. As in CommonMark, each content
// line loses up to as many leading spaces as the opening fence was indented, so a block inside a list
// item reads as written. A block never closed runs to the end of the text.
export function fencedBlocks(text) {
  const lines = String(text).split(/\r\n|\r|\n/);
  const dedent = (indent) => new RegExp(`^ {0,${indent}}`);
  return fences(lines).map((f) => ({
    info: f.info,
    line: f.start + 1,
    lines: lines.slice(f.start + 1, f.closed ? f.end : f.end + 1).map((l) => l.replace(dedent(f.indent), ""))
  }));
}

// Every image in the text with its alt text and 1-based body line: `![alt](src)`, `![alt][ref]`
// and `<img ...>` (alt is "" when the attribute is missing). Code and comments are not scanned.
export function imageReferences(body) {
  const out = [];
  stripBlocks(body).forEach((raw, i) => {
    const line = raw.replace(CODE_SPAN_RE, (c) => " ".repeat(c.length));
    for (const m of line.matchAll(/!\[((?:[^\]\\]|\\.)*)\](?=\(|\[)/g)) out.push({ alt: m[1], line: i + 1 });
    for (const m of line.matchAll(/<img\b[^>]*>/gi)) {
      out.push({ alt: /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(m[0])?.slice(1).find((v) => v !== undefined) ?? "", line: i + 1 });
    }
  });
  return out;
}

export function parseMarkers(body) {
  const text = cleanInline(stripBlocks(body).join("\n"));
  const found = [];
  for (const m of text.matchAll(MARKER_RE)) {
    found.push({ id: m[1], line: 1 + newlines(text.slice(0, m.index)).length });
  }
  return found;
}

// The text of the `##` section titled `heading`, up to the next `#` or `##`
// heading, with the 1-based line where that text starts (the line after the heading).
export function sectionOf(body, heading) {
  const raw = String(body).split(/\r\n|\r|\n/);
  const stripped = stripBlocks(body);
  const want = collapse(heading).toLowerCase();
  let at = -1;
  for (let i = 0; i < stripped.length; i++) {
    const h = HEADING_RE.exec(stripped[i]);
    if (h && h[1].length === 2 && collapse(cleanInline(h[2])).toLowerCase() === want) { at = i; break; }
  }
  if (at < 0) return null;
  let end = raw.length;
  for (let i = at + 1; i < stripped.length; i++) {
    const h = HEADING_RE.exec(stripped[i]);
    if (h && h[1].length <= 2) { end = i; break; }
  }
  return { text: raw.slice(at + 1, end).join("\n"), startLine: at + 2 };
}

export function wordCount(text) {
  const t = String(text).trim();
  return t === "" ? 0 : t.split(/\s+/).length;
}
