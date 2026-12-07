// Lists every key that appears twice in the same mapping of a YAML file, with the line of each copy.
//
//   node find-duplicate-keys.mjs prompts.yaml
//
// Prints a JSON report: the file, the number of top-level keys and the duplicate keys. The yaml package is told to
// keep duplicate keys (uniqueKeys: false), so the script can name each one instead of stopping at the first.
import { readFileSync } from "node:fs";
import { LineCounter, isMap, isSeq, parseDocument } from "yaml";

const file = process.argv[2];
if (!file) {
  console.error("usage: node find-duplicate-keys.mjs <file.yaml>");
  process.exit(2);
}
const lineCounter = new LineCounter();
const doc = parseDocument(readFileSync(file, "utf8"), { uniqueKeys: false, lineCounter });
const lineOf = (node) => lineCounter.linePos(node.range[0]).line;

const duplicates = [];
function walk(node, path) {
  if (isMap(node)) {
    const seen = new Map();
    for (const pair of node.items) {
      const key = String(pair.key?.value ?? pair.key);
      const name = [...path, key].join(".");
      if (seen.has(key)) duplicates.push({ key: name, first_line: seen.get(key), line: lineOf(pair.key) });
      else seen.set(key, lineOf(pair.key));
      walk(pair.value, [...path, key]);
    }
  } else if (isSeq(node)) {
    node.items.forEach((item, i) => walk(item, [...path, String(i)]));
  }
}
walk(doc.contents, []);
const topLevelKeys = isMap(doc.contents) ? doc.contents.items.length : 0;
console.log(JSON.stringify({ file, top_level_keys: topLevelKeys, duplicates }, null, 2));
