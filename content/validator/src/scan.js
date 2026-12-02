import { readFileSync } from "node:fs";
import { isBinary, resolveInside } from "./files.js";

// The safety scan (spec 5.2, 6.1; check C-S7, message M08). It is a limited, stated check and not
// data-loss prevention: it looks for a short list of secret patterns, e-mail addresses, phone numbers
// in an international or area-code form, and the restricted-data markers a deployment lists in
// safety.yaml. It does not read what an image shows, it cannot tell a customer id from any other
// number, and a string it does not know is not found. A hit is not appealable.
//
// Known limits: a secret split over two lines is not found; an unquoted value is found only when the key names a secret
// and the value has a digit (12 or more characters, 10 when all digits) or mixed case (16 or more); a secret in a format not listed above is not found.
//
// A hit carries only its kind and line, so no caller can print the matched text by accident.

// Values that are references or placeholders, not secrets: <your-password>, $VAR, ${VAR}, {{ x }}, %VAR%,
// process.env.X, os.environ[...], os.getenv(...), ENV[...].
const PLACEHOLDER_RE = /^(?:<[^>]*>|\$\{?\w[^\s]*|\{\{.*\}\}|%\w+%|(?:process\.env|os\.environ|os\.getenv|ENV|env)\b.*)$/i;
// A value holding one of these words is an example, not a secret, but only as a whole word: bounded on both sides by the
// start or end of the value or a separator (_ - . space < >), so "Gx7kLmYOURq2pZ8wN4" is not skipped. A value that starts
// with "changeme" is a placeholder, a run of four or more x between two boundaries, or a value of x and digits only, is a mask, and "here" counts only as a last word.
const PLACEHOLDER_WORDS = /^changeme|^x{4,}[0-9]{0,4}$|(?:^|[_\-. <>])(?:(?:your|example|placeholder|redacted|dummy)(?=$|[_\-. <>])|x{4,}(?=$|[_\-. <>])|here$)/i;
// A date or timestamp, an hyphenated ISBN (see isIsbn) or a version string (suffix of at most
// 20 characters) is a value that can follow a key such as token, not a secret.
const PLAIN_VALUE_RE = /^(?:\d{4}-\d{2}-\d{2}(?:[T ][\d:.+Zz-]*)?|v?\d+(?:\.\d+)+(?:[+-][\w.]{1,20})?)$/;
// A hyphenated ISBN: ISBN-10 is exactly 10 characters without hyphens (the last may be X); ISBN-13 is exactly 13 digits
// starting 978 or 979. An unhyphenated digit run is never exempt.
const isIsbn = (v) => {
  const digits = v.replace(/-/g, "");
  if (/^\d{1,5}(?:-\d{1,7}){2}-[\dXx]$/.test(v)) return digits.length === 10;
  return /^97[89](?:-\d{1,7}){4}$/.test(v) && digits.length === 13;
};
const isPlaceholder = (v) => {
  const value = v.trim().replace(/^["']|["']$/g, "");
  return PLACEHOLDER_RE.test(value) || PLACEHOLDER_WORDS.test(value) || PLAIN_VALUE_RE.test(value) || isIsbn(value);
};
const isHashOrUuid = (v) => /^[0-9a-f]{32,64}$/i.test(v) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

function luhn(digits) {
  let sum = 0;
  [...digits].reverse().forEach((ch, i) => {
    let d = Number(ch);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  });
  return sum % 10 === 0;
}

// An unquoted value is a secret only when it looks like one: 12 or more characters (10 when all digits), no placeholder, not a hash or a
// UUID, and either a digit in it or a mix of upper and lower case at 16 or more characters.
function looksSecret(v) {
  if (v.length < (/^\d+$/.test(v) ? 10 : 12) || isPlaceholder(v) || isHashOrUuid(v)) return false;
  return /\d/.test(v) || (v.length >= 16 && /[a-z]/.test(v) && /[A-Z]/.test(v));
}

// Linear matching (Task 25 fix). A pattern that begins with a run of characters followed by a character outside them
// (an e-mail local part before "@", a URL scheme before ":") fails or succeeds the same way from every start inside one
// run, because each start consumes the rest of the run and meets the same text after it. `matchAll` still retries
// from each character of the run, which is quadratic: a one-line 1 MB scorecard field took minutes. Such a pattern
// names its `lead`: `run`, the run's characters, and `start(line, at)`, true where the pattern's first atom can match
// (a position where it is false cannot begin a match). After a start that fails, the rest of its run is skipped.
// Every other pattern was audited for such a recurring start and has none; the timing table in test/scan.test.js
// covers each pattern in SCAN_PATTERNS.
const isWordChar = (ch) => ch !== undefined && /\w/.test(ch);
const SCHEME_LEAD = { run: /[a-z0-9+.-]/i, start: (line, at) => /[a-z]/i.test(line[at]) && !isWordChar(line[at - 1]) };
const EMAIL_LEAD = { run: /[A-Za-z0-9._%+-]/, start: (line, at) => /[A-Za-z0-9._%+-]/.test(line[at]) };
// The first part of a JWT, "eyJ" and 8 or more of [A-Za-z0-9_-], must end at a "." (outside that class). Every "eyJ"
// at a word boundary inside one run (after a "-") is a start; each meets the same "." at the end of the run (or none),
// with fewer characters before it the later it starts, so once one start fails every later start in the run fails.
const JWT_LEAD = { run: /[A-Za-z0-9_-]/, start: (line, at) => line.startsWith("eyJ", at) && !isWordChar(line[at - 1]) };
const stickyCache = new Map();
const sticky = (re) => {
  if (!stickyCache.has(re)) stickyCache.set(re, new RegExp(re.source, `${re.flags.replace("g", "")}y`));
  return stickyCache.get(re);
};

// The matches `line.matchAll(re)` gives, in the same order, in linear time when `lead` is given.
export function* matchesIn(line, re, lead) {
  if (!lead) {
    yield* line.matchAll(re);
    return;
  }
  const stickyRe = sticky(re);
  let at = 0;
  while (at < line.length) {
    if (!lead.start(line, at)) {
      at += 1;
      continue;
    }
    stickyRe.lastIndex = at;
    const m = stickyRe.exec(line);
    if (m) {
      yield m;
      at = Math.max(stickyRe.lastIndex, at + 1);
      continue;
    }
    at += 1;
    while (at < line.length && lead.run.test(line[at])) at += 1;
  }
}

// `line.replace(re, by)` for a global `re` with a `lead`, in linear time.
function replaceIn(line, re, lead, by) {
  let out = "";
  let from = 0;
  for (const m of matchesIn(line, re, lead)) {
    out += line.slice(from, m.index) + by;
    from = m.index + m[0].length;
  }
  return out + line.slice(from);
}

// `accept` sees the match and may reject it (a placeholder, a failed Luhn check). Every pattern is global, so one
// line can hold several matches and only a rejected one is skipped.
const KEYWORD = "(?:api[_-]?key|secret|passwd|password|token)";
const SECRET_PATTERNS = [
  { name: "aws-access-key", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { name: "aws-secret-key", re: /aws_?secret_?(?:access_?)?key["']?\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})(?![A-Za-z0-9/+=])/gi },
  { name: "private-key", re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP |DSA |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/g },
  { name: "github-token", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/g },
  { name: "slack-token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: "slack-webhook", re: /hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+/g },
  { name: "bearer-token", re: /\bbearer\s+(?=[A-Za-z0-9._~+/=-]*\d)[A-Za-z0-9._~+/=-]{20,}/gi },
  { name: "provider-key", re: /\b(?:sk-ant-[A-Za-z0-9_-]{20,}|sk-(?:proj|svcacct)-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|AIza[0-9A-Za-z_-]{35}|[sr]k_live_[A-Za-z0-9]{16,})/g },
  { name: "jwt", re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, lead: JWT_LEAD },
  { name: "connection-string", re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:([^\s@/]+)@/gi, lead: SCHEME_LEAD, accept: (m) => !isPlaceholder(m[1]) },
  { name: "assigned-secret", re: new RegExp(`${KEYWORD}["']?\\s*[:=]\\s*["']([^"']{10,})["']`, "gi"), accept: (m) => (m[1].length >= 12 || /^\d+$/.test(m[1])) && !isPlaceholder(m[1]) },
  { name: "assigned-secret", re: new RegExp(`${KEYWORD}["']?\\s*[:=]\\s*([^\\s"'#,;]{10,})`, "gi"), accept: (m) => looksSecret(m[1]) },
  { name: "card-number", re: /\b(?:4[0-9]{3}|5[1-5][0-9]{2})[ -]?[0-9]{4}[ -]?[0-9]{4}[ -]?[0-9]{4}\b/g, accept: (m) => luhn(m[0].replace(/\D/g, "")) }
];

const secretIn = (line) => SECRET_PATTERNS.find((p) => [...matchesIn(line, p.re, p.lead)].some((m) => !p.accept || p.accept(m)));

const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
// A leading plus and a country code, then digit groups; or a parenthesised area code. Dates (2026-11-20)
// and ISBNs (978-1-23456-789-0) have neither, so they never match.
const INTERNATIONAL_RE = /(?<![\w+.])\+\d{1,3}(?:[ .-]?\(\d{1,4}\))?(?:[ .-]?\d{1,5}){2,5}(?!\d)/g;
const AREA_CODE_RE = /(?<![\w)])\(\d{2,4}\)[ .-]?\d{3,4}[ .-]?\d{3,4}(?!\d)/g;
const USERINFO_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]*@/gi;

// Every regular expression the scan runs over a whole line, with the lead it is matched with (for tests: the
// timing table and the comparison of matchesIn with matchAll cover each one).
export const SCAN_PATTERNS = [
  ...SECRET_PATTERNS.map(({ name, re, lead }) => ({ name, re, lead })),
  { name: "email", re: EMAIL_RE, lead: EMAIL_LEAD },
  { name: "international-phone", re: INTERNATIONAL_RE },
  { name: "area-code-phone", re: AREA_CODE_RE },
  { name: "url-userinfo", re: USERINFO_RE, lead: SCHEME_LEAD }
];

const digitsIn = (s) => s.replace(/\D/g, "").length;
const isYear = (s) => /^\(?(?:19|20)\d{2}\)/.test(s);

function emailFound(rawLine, exampleDomains) {
  const line = replaceIn(rawLine, USERINFO_RE, SCHEME_LEAD, "//"); // scheme://user@host is a URL, and user:password@ is a secret
  const examples = exampleDomains.map((d) => d.toLowerCase());
  for (const m of matchesIn(line, EMAIL_RE, EMAIL_LEAD)) {
    const domain = m[1].toLowerCase();
    if (/^\d+x\./.test(domain)) continue; // image@2x.png
    if (/^:(?:[\w.~-]*\/|[\w.~-]+\.git\b)/.test(line.slice(m.index + m[0].length))) continue; // git@github.com:org/repo.git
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
    const secret = secretIn(line);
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

// Scans the named files under `baseDir`. Every file is scanned as text (bytes that are not UTF-8 are replaced) except an
// image (.png, .jpg, .jpeg, .gif, .webp), which is reported as kind "unscanned-binary" (line null): information for the
// caller, not a failure. A file the allow-list rejects (.env, .ipynb, .pdf) is scanned all the same, so a secret in it is
// found before the file is sent anywhere. A path that is unsafe or missing throws, since the caller named it. Every
// skill calls this before sending material anywhere (M08).
export function scanFiles(baseDir, paths, safety) {
  const out = [];
  for (const path of paths) {
    const resolved = resolveInside(baseDir, path);
    if (!resolved.ok) throw new Error(`cannot scan ${path}: ${resolved.reason}`);
    if (isBinary(path)) {
      out.push({ path, kind: "unscanned-binary", line: null });
      continue;
    }
    for (const hit of scanText(readFileSync(resolved.abs, "utf8"), safety)) out.push({ path, kind: hit.kind, line: hit.line });
  }
  return out;
}
