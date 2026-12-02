import { readFileSync } from "node:fs";
import { isText, resolveInside } from "./files.js";

// The safety scan (spec 5.2, 6.1; check C-S7, message M08). It is a limited, stated check and not
// data-loss prevention: it looks for a short list of secret patterns, e-mail addresses, phone numbers
// in an international or area-code form, and the restricted-data markers a deployment lists in
// safety.yaml. It does not read what an image shows, it cannot tell a customer id from any other
// number, and a string it does not know is not found. A hit is not appealable.
//
// A hit carries only its kind and line, so no caller can print the matched text by accident.

const SECRET_PATTERNS = [
  { name: "aws-access-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "private-key", re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----/ },
  { name: "github-token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: "slack-token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: "bearer-token", re: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/ },
  { name: "assigned-secret", re: /(?:api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{12,}["']/i },
  { name: "card-number", re: /\b(?:4[0-9]{3}|5[1-5][0-9]{2})[ -]?[0-9]{4}[ -]?[0-9]{4}[ -]?[0-9]{4}\b/ }
];

const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
// A leading plus and a country code, then digit groups; or a parenthesised area code. Dates (2026-11-20)
// and ISBNs (978-1-23456-789-0) have neither, so they never match.
const INTERNATIONAL_RE = /(?<![\w+.])\+\d{1,3}(?:[ .-]?\(\d{1,4}\))?(?:[ .-]?\d{1,5}){2,5}(?!\d)/g;
const AREA_CODE_RE = /(?<![\w)])\(\d{2,4}\)[ .-]?\d{3,4}[ .-]?\d{3,4}(?!\d)/g;

const digitsIn = (s) => s.replace(/\D/g, "").length;
const isYear = (s) => /^\(?(?:19|20)\d{2}\)/.test(s);

function emailFound(line, exampleDomains) {
  const examples = exampleDomains.map((d) => d.toLowerCase());
  for (const m of line.matchAll(EMAIL_RE)) {
    const domain = m[1].toLowerCase();
    if (/^\d+x\./.test(domain)) continue; // image@2x.png
    if (examples.some((d) => domain === d || domain.endsWith(`.${d}`))) continue;
    return true;
  }
  return false;
}

function phoneFound(line) {
  for (const m of line.matchAll(INTERNATIONAL_RE)) if (digitsIn(m[0]) >= 8 && digitsIn(m[0]) <= 15) return true;
  for (const m of line.matchAll(AREA_CODE_RE)) if (!isYear(m[0]) && digitsIn(m[0]) >= 8) return true;
  return false;
}

// Like scanText, plus `label` for a secret (the pattern's name). Used by the rule to tell the author
// what kind of secret it was; the label is a pattern name, never part of the matched text.
export function scanDetailed(text, safety) {
  const markers = (safety?.restricted_markers ?? []).filter((m) => m !== "").map((m) => m.toLowerCase());
  const exampleDomains = safety?.example_email_domains ?? [];
  const hits = [];
  String(text).split(/\r\n|\r|\n/).forEach((line, i) => {
    const at = i + 1;
    const secret = SECRET_PATTERNS.find((p) => p.re.test(line));
    if (secret) hits.push({ kind: "secret", line: at, label: secret.name });
    if (emailFound(line, exampleDomains)) hits.push({ kind: "email", line: at });
    if (phoneFound(line)) hits.push({ kind: "phone", line: at });
    const lower = line.toLowerCase();
    if (markers.some((m) => lower.includes(m))) hits.push({ kind: "restricted-marker", line: at });
  });
  return hits;
}

// [{ kind: "secret" | "email" | "phone" | "restricted-marker", line }], at most one per kind per line.
export function scanText(text, safety) {
  return scanDetailed(text, safety).map(({ kind, line }) => ({ kind, line }));
}

// Scans the named files under `baseDir`. Text files are scanned; every other file is reported as
// kind "unscanned-binary" (line null): information for the caller, not a failure. A path that is
// unsafe or missing throws, since the caller named it. Every skill calls this before sending material anywhere (M08).
export function scanFiles(baseDir, paths, safety) {
  const out = [];
  for (const path of paths) {
    const resolved = resolveInside(baseDir, path);
    if (!resolved.ok) throw new Error(`cannot scan ${path}: ${resolved.reason}`);
    if (!isText(path)) {
      out.push({ path, kind: "unscanned-binary", line: null });
      continue;
    }
    for (const hit of scanText(readFileSync(resolved.abs, "utf8"), safety)) out.push({ path, kind: hit.kind, line: hit.line });
  }
  return out;
}
