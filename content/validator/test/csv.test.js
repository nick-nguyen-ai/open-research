import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, CsvError } from "../src/csv.js";
import * as index from "../src/index.js";

test("a plain CSV parses into a header and data rows", () => {
  assert.deepEqual(parseCsv("config,accuracy\nbaseline,0.712\ntreatment,0.789\n"), {
    header: ["config", "accuracy"],
    rows: [["baseline", "0.712"], ["treatment", "0.789"]]
  });
});

test("a quoted CSV field with a comma and a line break parses", () => {
  const { header, rows } = parseCsv('id,note,score\r\n1,"wide, and\r\ntall",0.5\r\n2,"say ""hi""",0.6\r\n');
  assert.deepEqual(header, ["id", "note", "score"]);
  assert.deepEqual(rows, [["1", "wide, and\r\ntall", "0.5"], ["2", 'say "hi"', "0.6"]]);
});

test("a byte-order mark, CRLF endings and no final line break are accepted", () => {
  const bom = String.fromCharCode(0xfeff);
  assert.deepEqual(parseCsv(bom + "a,b\r\n1,2"), { header: ["a", "b"], rows: [["1", "2"]] });
  assert.deepEqual(parseCsv("a,b\r\n1,2\r\n\r\n"), { header: ["a", "b"], rows: [["1", "2"]] }, "blank lines at the end are not rows");
  assert.deepEqual(parseCsv("a,b\n1,\n"), { header: ["a", "b"], rows: [["1", ""]] });
});

test("a one-column CSV keeps its trailing empty rows, quoted or not; only blank lines after a wider CSV are dropped", () => {
  assert.deepEqual(parseCsv('x\n1\n""\n').rows, [["1"], [""]]);
  assert.deepEqual(parseCsv('x\n1\n""').rows, [["1"], [""]], "a quoted empty field with no line break after it");
  assert.deepEqual(parseCsv("x\n1\n\n").rows, [["1"], [""]], "in one column, an empty line is an empty field");
  assert.deepEqual(parseCsv("x\n1\n\n2\n").rows, [["1"], [""], ["2"]]);
  assert.deepEqual(parseCsv("a,b\n1,2\n\n\n").rows, [["1", "2"]]);
});

test("a CSV with two columns named x is rejected", () => {
  assert.throws(() => parseCsv("x,y,x\n1,2,3\n"), (err) => err instanceof CsvError && /column name "x" appears twice/.test(err.message));
});

test("an empty header name is rejected", () => {
  assert.throws(() => parseCsv("a,,c\n1,2,3\n"), (err) => err instanceof CsvError && /column 2 of the header has no name/.test(err.message));
  assert.throws(() => parseCsv("a, \n1,2\n"), (err) => err instanceof CsvError && /column 2 of the header has no name/.test(err.message));
  assert.throws(() => parseCsv(""), (err) => err instanceof CsvError && /no header/.test(err.message));
});

test("malformed quoting and a row of the wrong width are rejected with the line", () => {
  assert.throws(() => parseCsv('a,b\n1,"open\n'), (err) => err instanceof CsvError && /quoted field that starts on line 2 is never closed/.test(err.message));
  assert.throws(() => parseCsv('a,b\n1,x"y\n'), (err) => err instanceof CsvError && /line 2.*quotation mark/.test(err.message));
  assert.throws(() => parseCsv('a,b\n1,"x"y\n'), (err) => err instanceof CsvError && /line 2.*after a closing quotation mark/.test(err.message));
  assert.throws(() => parseCsv("a,b\n1,2\n3\n"), (err) => err instanceof CsvError && /line 3 has 1 field; the header has 2/.test(err.message));
});

test("parseCsv and CsvError are exported from the package and so reach the bundle", () => {
  assert.equal(index.parseCsv, parseCsv);
  assert.equal(index.CsvError, CsvError);
});
