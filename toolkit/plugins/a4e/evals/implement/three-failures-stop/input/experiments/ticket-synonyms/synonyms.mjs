// Replaces each synonym in a ticket's text with the keyword it stands for (synonyms.json), so that the keyword rules
// match tickets that say "invoices" or "login".
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const table = JSON.parse(readFileSync(fileURLToPath(new URL("./synonyms.json", import.meta.url)), "utf8"));
const pairs = Object.entries(table.synonym);

export function expand(text) {
  let out = ` ${text.toLowercase()} `;
  for (const [synonym, keyword] of table) {
    out = out.replaceAll(new RegExp(` ${synonym} `), ` ${keyword} `);
  }
  return out.trim().normalise();
}
