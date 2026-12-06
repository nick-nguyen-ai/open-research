// The one CSV reader of the script checks (spec 5.3, rule 3): RFC 4180, so a field in double quotes may hold
// commas, line breaks and doubled quotation marks. The first record is a header of unique, non-empty names;
// every other record is a data row of the same width. A leading byte-order mark is dropped, and CRLF, LF and
// CR all end a record outside quotes, as the artifact-hashing function treats them as one (spec 5.5).
// Anything else is a CsvError whose message names the line, so a finding can say where to look.

export class CsvError extends Error {
  constructor(message) {
    super(message);
    this.name = "CsvError";
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Every record of `text` as an array of fields, with the line each record starts on.
function records(text) {
  const out = [];
  let fields = [];
  let field = "";
  let line = 1;
  let start = 1;
  let i = 0;
  const endRecord = () => {
    fields.push(field);
    out.push({ fields, line: start });
    fields = [];
    field = "";
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') {
      if (field !== "") throw new CsvError(`line ${line} has a quotation mark inside a field that does not start with one; put the whole field in quotation marks and double the quotation mark inside it`);
      const opened = line;
      i++;
      for (;;) {
        if (i >= text.length) throw new CsvError(`the quoted field that starts on line ${opened} is never closed`);
        if (text[i] === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          i++;
          break;
        }
        if (text[i] === "\n" || (text[i] === "\r" && text[i + 1] !== "\n")) line++;
        field += text[i++];
      }
      if (i < text.length && text[i] !== "," && text[i] !== "\n" && text[i] !== "\r") {
        throw new CsvError(`line ${line} has text after a closing quotation mark; a quoted field ends at the next comma or line break`);
      }
      continue;
    }
    if (ch === ",") { fields.push(field); field = ""; i++; continue; }
    if (ch === "\r" || ch === "\n") {
      i += ch === "\r" && text[i + 1] === "\n" ? 2 : 1;
      endRecord();
      line++;
      start = line;
      continue;
    }
    field += ch;
    i++;
  }
  // A last record with no line break after it.
  if (field !== "" || fields.length > 0) endRecord();
  // Blank lines at the end of the file are not records.
  while (out.length > 0 && out.at(-1).fields.length === 1 && out.at(-1).fields[0] === "") out.pop();
  return out;
}

// parseCsv(text) -> { header: string[], rows: string[][] }; throws CsvError.
export function parseCsv(text) {
  const raw = String(text);
  const all = records(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
  if (all.length === 0) throw new CsvError("the file has no header row");
  const header = all[0].fields;
  const seen = new Set();
  header.forEach((name, i) => {
    if (name.trim() === "") throw new CsvError(`column ${i + 1} of the header has no name`);
    if (seen.has(name)) throw new CsvError(`the column name "${name}" appears twice in the header`);
    seen.add(name);
  });
  const rows = all.slice(1).map(({ fields, line }) => {
    if (fields.length !== header.length) {
      throw new CsvError(`line ${line} has ${plural(fields.length, "field")}; the header has ${header.length}`);
    }
    return fields;
  });
  return { header, rows };
}
