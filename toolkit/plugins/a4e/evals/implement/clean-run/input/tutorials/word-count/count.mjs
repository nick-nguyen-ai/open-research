// Counts the words in a text file. --top <n> lists the n most frequent words; --expect <n> checks the count.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  if (i === -1) return null;
  const value = Number(args[i + 1]);
  args.splice(i, 2);
  return value;
};
const top = option("--top");
const expect = option("--expect");
const file = args[0];
const words = readFileSync(file, "utf8").toLowerCase().match(/[a-z']+/g) ?? [];
const name = basename(file);

if (expect !== null) {
  if (words.length !== expect) {
    console.log(`fail: ${name} has ${words.length} words, not ${expect}`);
    process.exit(1);
  }
  console.log(`ok: ${name} has ${words.length} words`);
} else if (top !== null) {
  const counts = new Map();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, top);
  for (const [word, n] of ranked) console.log(`${n} ${word}`);
} else {
  console.log(`${name}: ${words.length} words`);
}
