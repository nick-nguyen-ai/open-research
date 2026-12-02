// The one definition of prose, sentences and claim markers (spec 8.1, "Prose and
// sentences"). The style, numbers and claims checks and the governance document
// test all read prose through this module.

const MARKER_RE = /\[claim:([a-z0-9][a-z0-9-]*)\]/g;
const ABBREVIATION_RE = /(?:^|[^\p{L}\p{N}.])(?:e\.g|i\.e|etc|vs|Fig|No)\.$/iu;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const LIST_RE = /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/;
const QUOTE_RE = /^[ \t]{0,3}>/;
const TABLE_RE = /^[ \t]*\|/;
const BREAK_RE = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const REFDEF_RE = /^[ \t]{0,3}\[[^\]]+\]:[ \t]+\S+/;
const CODE_SPAN_RE = /(?<!`)(`+)(?!`)((?:(?!\n[ \t]*\n)[\s\S])+?)(?<!`)\1(?!`)/g;

const newlines = (s) => (s.match(/\n/g) || []).join("");

// Split into lines (CRLF and CR tolerated), blank fenced code and HTML comments
// while keeping the line count, so line numbers stay true.
function stripBlocks(body) {
  const lines = String(body).split(/\r\n|\r|\n/);
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const m = FENCE_RE.exec(lines[i]);
    if (fence) {
      const closes = m && m[1][0] === fence.char && m[1].length >= fence.len && lines[i].trim() === m[1];
      lines[i] = "";
      if (closes) fence = null;
    } else if (m) {
      fence = { char: m[1][0], len: m[1].length };
      lines[i] = "";
    }
  }
  const text = lines.join("\n").replace(/<!--[\s\S]*?(?:-->|$)/g, (c) => newlines(c));
  return text.split("\n");
}

// Inline code becomes the single token CODE (newlines inside a span are kept after
// it so later line arithmetic holds); link targets go; link and image text stays.
function cleanInline(text) {
  return text
    .replace(CODE_SPAN_RE, (c) => "CODE" + newlines(c))
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<(?:https?:\/\/|mailto:)[^>\s]*>/g, "");
}

const collapse = (s) => s.replace(/\s+/g, " ").trim();

function markersIn(text) {
  return [...text.matchAll(MARKER_RE)].map((m) => m[1]);
}

// Split cleaned paragraph text into [{ text, offset }] sentences.
function splitSentences(s) {
  const out = [];
  let start = 0;
  const re = /[.?!]+[)"'”’*_]*(?=\s|$)/g;
  let m;
  const push = (end) => {
    const raw = s.slice(start, end);
    const text = collapse(raw);
    if (text) out.push({ text, offset: start + (raw.length - raw.trimStart().length) });
    start = end;
  };
  while ((m = re.exec(s))) {
    if (m[0][0] === "." && m[0].replace(/[^.]/g, "").length === 1 && ABBREVIATION_RE.test(s.slice(0, m.index + 1))) continue;
    // Markers written after the full stop still belong to the sentence they close.
    const end = m.index + m[0].length + /^(?:[ \t]*\[claim:[a-z0-9][a-z0-9-]*\])*/.exec(s.slice(m.index + m[0].length))[0].length;
    const rest = s.slice(end);
    const next = /^\s+(.*)$/s.exec(rest);
    if (!next || next[1].trim() === "" || /^[("'“*_]*\p{Lu}/u.test(next[1])) push(end);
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
    const text = collapse(cleaned);
    if (!text) return;
    units.push({ kind: b.type === "item" ? "list-item" : "quote", text, line: b.first, section, markers: markersIn(text) });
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
      if (text) units.push({ kind: "heading", text, line: no, section, markers: markersIn(text) });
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

    if (TABLE_RE.test(line)) {
      flush();
      const first = no;
      const rows = [];
      let j = i;
      while (j < lines.length && TABLE_RE.test(lines[j])) {
        const cells = splitTableRow(lines[j]);
        if (!isSeparatorRow(cells)) rows.push(cells);
        j++;
      }
      const captionLine = (k) => (k >= 0 && k < lines.length && lines[k].trim() !== "" && !TABLE_RE.test(lines[k])
        && !HEADING_RE.test(lines[k]) && !BREAK_RE.test(lines[k]) ? cleanInline(lines[k]) : "");
      const markers = [...markersIn(captionLine(i - 1)), ...markersIn(captionLine(j))];
      units.push({
        kind: "table", text: rows.map((r) => r.join(" ")).join("\n"), line: first, section,
        markers: [...new Set(markers)], cells: rows
      });
      i = j - 1;
      continue;
    }

    if (LIST_RE.test(line)) {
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
