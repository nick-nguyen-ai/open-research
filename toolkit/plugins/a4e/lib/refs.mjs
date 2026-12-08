// The reference resolver (spec 7.3, "Reference resolution"; M07, M08, M28, N39, N41). For each entry of a work
// folder's evidence/references.yaml it asks the registry or the page whether the cited work exists, compares the
// registry's title and year with the entry's, and records the outcome under `checked`. The check C-S5 reads only that
// record and never the network.
//
// What may leave the machine, and when:
// - Nothing until the whole file has passed the safety scan, as text and value by value (YAML escapes can hide a
//   value from a scan of the text). A hit throws SafetyError naming the kind and where, never the matched text, and
//   no request is made for any entry.
// - A request carries only the identifier (a DOI or arXiv id that matched a strict pattern, then percent-encoded; a
//   DOI part by part, with no empty, . or .. part) or
//   the address the entry lists, a generic User-Agent and an Accept header: no cookie, no authorisation, no e-mail
//   address, name, project or version.
// - Only https on the default port to a host named exactly in `hosts` (deployment.json `reference_hosts`), with no
//   user name or password and no IP number. The registry hosts (api.crossref.org, export.arxiv.org) are no exception:
//   a deployment that leaves one out gets `unchecked`. Every redirect destination is resolved against the current
//   address and checked the same way before it is fetched.
//
// Status mapping: 404 and 410, an arXiv feed with no entry for the id, are `not-found`; 401, 403, 405, 429, 5xx, any
// other status, a response over 2 MB, more than three redirects, a registry answer that cannot be read, and timeouts
// or network errors after the retries are `inaccessible`; a refused host or address is `unchecked`. 429, 5xx,
// timeouts and network errors are retried twice, after 1 and 2 seconds. Every ambiguous case lands outside
// `not-found` and `mismatch`, the only outcomes that fail C-S5.
//
// Nothing from a response is written or printed raw: a registry title is stripped of control characters, shortened
// and scanned first, and a redirect's host is shortened and scanned.
import { randomBytes } from "node:crypto";
import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { IDENTIFIER_PATTERNS, getValidator, parseYaml, parseYamlDocument, scanText } from "../checks/a4e-checks.mjs";

export const REFERENCES = "evidence/references.yaml";
export const TIMEOUT_MS = 10_000;
export const RETRY_WAITS_MS = [1000, 2000];
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
export const USER_AGENT = "a4e-reference-check";
const MAX_FILE_BYTES = 1024 * 1024;
const CROSSREF = "https://api.crossref.org/works/";
const ARXIV = "https://export.arxiv.org/api/query?id_list=";
// DataCite registers the DOIs Crossref does not (arXiv's 10.48550, Zenodo's 10.5281): asked only after Crossref answers
// 404 or 410, and only when api.datacite.org is in `hosts`.
const DATACITE_HOST = "api.datacite.org";
const DATACITE = `https://${DATACITE_HOST}/dois/`;
// Crossref's own recommended DOI pattern (letters, digits and -._;()/:), within the checks' DOI pattern. A DOI with
// any other character is not sent.
const STRICT_DOI = /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]{1,200}$/;
const TITLE_SHOWN = 200;
const HOST_SHOWN = 100;

// A references file the person can fix: the a4e command prints the message and exits 2.
export class RefsError extends Error {}
// The safety scan found something in references.yaml. `hits` is [{ where, kind }]: where it is and what was found,
// never the value. Nothing was sent. The a4e command exits 1.
export class SafetyError extends RefsError {
  refusal = true;
  constructor(hits) {
    super(`references not checked, the safety scan found:\n${hits.map((h) => `  ${h.where}: ${h.kind}`).join("\n")}\n`
      + "remove the value (and revoke it, if it is a real secret), then check again; nothing was sent");
    this.hits = hits;
  }
}

// ---- metadata (spec 7.3) ----------------------------------------------------------------------------------------

// Unicode compatibility form (NFKD), diacritics removed, case-folded (lower case, and sharp s as ss), hyphens and
// dashes made spaces, other punctuation and symbols removed, spaces collapsed.
const normalise = (text) => String(text).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\xdf/g, "ss")
  .replace(/\p{Pd}/gu, " ").replace(/[\p{P}\p{S}]/gu, "").replace(/\s+/g, " ").trim().normalize("NFC");
// The part before the first colon (after NFKC, so a full-width colon counts), normalised; null without a colon.
const mainTitle = (text) => {
  const folded = String(text).normalize("NFKC");
  return folded.includes(":") ? normalise(folded.slice(0, folded.indexOf(":"))) : null;
};
const words = (normalised) => (normalised === "" ? [] : normalised.split(" "));

// Compares an entry's { title, year } with what a registry reports, { titles, unsureTitles, years }: titles are the
// registry's titles (a title with its subtitle counts as one more), unsureTitles titles whose markup could not be read
// for certain (they can match, but never make a mismatch), years one per date it reports (online and print, or each
// arXiv version). Returns "equivalent", "mismatch" or "uncertain", exactly as spec section 7.3 defines them:
// - equivalent: some registry title equals the entry's title once normalised, or one is the other's main title
//   (before a colon) and that main title has at least four words; and the entry's year equals a registry year, or
//   lies within the span of the registry's years when it reports two or more (online and print, or arXiv versions);
// - mismatch: the titles share less than half their words and neither is the other's main title, for every registry
//   title (and no registry title is unsure), or the year is more than one year from the nearest registry year (and
//   outside the span);
// - uncertain: anything else, including a year within one year of the nearest registry year, a missing title or year
//   on either side, and a title that differs from an unsure registry title.
// The year rule is the coordinator's ruling on the spec's "differ by one where the registry reports both an online
// and a print date": a year inside the reported span is equivalent, one year outside it is uncertain.
// "Share less than half their words" is read as less than half of the shorter title's distinct words, so a short
// title that a longer one contains (`Attention`) is never a mismatch through the title alone.
// A hyphen joins or separates words depending on the writer ("Self-Supervised" and "Selfsupervised", "Co-training"
// and "Cotraining", but "Language-Models" and "Language Models"), so each title is compared both with its hyphens and
// dashes read as spaces and with them removed, and the better outcome is kept.
export function compareMetadata({ title, year }, { titles = [], unsureTitles = [], years = [] }) {
  const forms = (list) => [...new Set(list.flatMap((t) => (typeof t === "string" ? [t, joinHyphens(t)] : [])))];
  const theirs = { titles: forms(titles), unsureTitles: forms(unsureTitles), years };
  const ours = typeof title === "string" ? [...new Set([title, joinHyphens(title)])] : [title];
  const outcomes = ours.map((t) => compareOnce({ title: t, year }, theirs));
  return outcomes.includes("equivalent") ? "equivalent" : outcomes.includes("uncertain") ? "uncertain" : "mismatch";
}

const joinHyphens = (text) => text.replace(/\p{Pd}/gu, "");

function compareOnce({ title, year }, { titles, unsureTitles, years }) {
  const ours = typeof title === "string" ? normalise(title) : "";
  const usable = (list) => list.filter((t) => normalise(t) !== "");
  const sure = usable(titles);
  const unsure = usable(unsureTitles);
  const dates = years.filter((y) => Number.isInteger(y));
  const hasYear = Number.isInteger(year);

  const isMain = (t) => mainTitle(t) === ours || mainTitle(title ?? "") === normalise(t);
  const lowShare = (t) => {
    const a = new Set(words(ours));
    const b = new Set(words(normalise(t)));
    const shared = [...a].filter((w) => b.has(w)).length;
    return shared < Math.min(a.size, b.size) / 2;
  };
  const titlesMismatch = ours !== "" && sure.length > 0 && unsure.length === 0 && sure.every((t) => lowShare(t) && !isMain(t));
  const inSpan = hasYear && (dates.includes(year) || (dates.length >= 2 && year >= Math.min(...dates) && year <= Math.max(...dates)));
  const yearsMismatch = hasYear && dates.length > 0 && !inSpan && dates.every((y) => Math.abs(y - year) > 1);
  if (titlesMismatch || yearsMismatch) return "mismatch";

  const longMain = (main, other) => main !== null && main === other && words(main).length >= 4;
  const titlesEqual = ours !== "" && [...sure, ...unsure].some((t) => normalise(t) === ours || longMain(mainTitle(t), ours) || longMain(mainTitle(title), normalise(t)));
  return titlesEqual && inSpan ? "equivalent" : "uncertain";
}

// ---- requests ---------------------------------------------------------------------------------------------------

export const isIpLiteral = (host) => host.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(host);

// Why `url` may not be fetched, as { reason, host } (host only when it is not in `hosts`), or null. `a4e fetch`
// (lib/fetch.mjs) applies the same rules.
export function refusal(url, hosts) {
  if (url.protocol !== "https:") return { reason: "only https addresses are fetched" };
  if (url.username !== "" || url.password !== "") return { reason: "an address with a user name or password is never fetched" };
  if (url.port !== "") return { reason: "an address with a port is never fetched" };
  if (isIpLiteral(url.hostname)) return { reason: "an address given as an IP number is never fetched" };
  if (!hosts.includes(url.hostname)) return { host: url.hostname };
  return null;
}

const CONTROL = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
// A value from a response, fit to write and print. The safety scan runs first, over the whole value as it came
// (`raw`, and any earlier forms in `also`, such as a title before its markup was stripped), over it with control
// characters made spaces and with them removed, so neither a cut nor a reformatting can split what the scan would
// find. Only then are control characters made spaces, spaces collapsed and the length capped. Returns { text }, or
// { withheld: kinds } when the scan flags any form.
function fromResponse(raw, limit, safety, also = []) {
  const value = String(raw);
  const spaced = value.replace(CONTROL, " ").replace(/\s+/g, " ").trim();
  const forms = [value, spaced, value.replace(CONTROL, ""), ...also.map(String)];
  const kinds = [...new Set(forms.flatMap((form) => scanText(form, safety).map((h) => h.kind)))];
  if (kinds.length) return { withheld: kinds.join(" and ") };
  return { text: spaced.length > limit ? `${spaced.slice(0, limit)}...` : spaced };
}

// Markup a registry puts in a title: HTML, JATS (`jats:italic`), MathML (`mml:mi`, bare `mi`) and tags a registry
// invents (`<ovl>`). Any well-formed tag-shaped token is markup: `<name>`, `</name>`, `<name attr="v" ...>`,
// `<ns:name>`, each optionally self-closing, closed by ">" before any further "<". A block-like tag (`br`, `p`, a
// table cell, a MathML row) becomes a space, so `Title<br/>Subtitle` stays two words; any other tag is removed, so
// `<ovl>Spin</ovl>` is `Spin`. A MathML `annotation` (or `annotation-xml`) is dropped with its content, which is the
// formula's source (TeX) and not the title. A "<" that does not start a tag (`a < b`, `p<0.05`, `x <- y`) is text.
//
// A title is "unsure" when its markup cannot be read for certain: a "<" followed by a letter, "/", "!" or "?" that
// does not form a tag (`a<b holds`, `<i`, a comment), a tag with a bare attribute (`<td nowrap>`, which might be
// `a<td nowrap>b` written as text), or an `annotation` that is never closed. compareMetadata lets an unsure title
// match but never makes it a mismatch, so a title whose meaning is uncertain gives `uncertain`.
const BLOCK_TAGS = new Set(["br", "p", "div", "li", "ul", "ol", "dl", "dt", "dd", "tr", "td", "th", "table", "thead", "tbody", "tfoot", "hr",
  "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "section", "sec", "title", "break", "label", "mtable", "mtr", "mtd", "mlabeledtr", "mspace"]);
const DROPPED_WITH_CONTENT = new Set(["annotation", "annotation-xml"]);
const isNameStart = (c) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_";
const isNameChar = (c) => isNameStart(c) || (c >= "0" && c <= "9") || c === "." || c === "-";
const isSpace = (c) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";

// Reads a tag starting at the "<" at `i`. Returns { end (index of ">"), name (lower case, with any prefix), local,
// closing, selfClosing, bare } or null when the text there is not a well-formed tag. Never reads past the next "<".
function readTag(text, i) {
  let j = i + 1;
  const closing = text[j] === "/";
  if (closing) j++;
  const nameAt = j;
  const readName = () => {
    if (!isNameStart(text[j] ?? "")) return false;
    while (j < text.length && isNameChar(text[j])) j++;
    return true;
  };
  if (!readName()) return null;
  if (text[j] === ":") {
    j++;
    if (!readName()) return null;
  }
  const name = text.slice(nameAt, j).toLowerCase();
  const local = name.includes(":") ? name.slice(name.indexOf(":") + 1) : name;
  let bare = false;
  for (;;) {
    const before = j;
    while (j < text.length && isSpace(text[j])) j++;
    const c = text[j];
    if (c === ">") return { end: j, name, local, closing, selfClosing: false, bare };
    if (c === "/" && !closing) return text[j + 1] === ">" ? { end: j + 1, name, local, closing, selfClosing: true, bare } : null;
    if (closing || j === before || c === undefined || c === "<" || c === "=" || c === '"' || c === "'") return null;
    // An attribute: a name, then optionally = and a quoted or unquoted value.
    while (j < text.length && !isSpace(text[j]) && !'"\'<>/='.includes(text[j])) j++;
    let k = j;
    while (k < text.length && isSpace(text[k])) k++;
    if (text[k] !== "=") {
      bare = true;
      continue;
    }
    j = k + 1;
    while (j < text.length && isSpace(text[j])) j++;
    const quote = text[j];
    if (quote === '"' || quote === "'") {
      j++;
      while (j < text.length && text[j] !== quote && text[j] !== "<") j++;
      if (text[j] !== quote) return null;
      j++;
    } else {
      const valueAt = j;
      while (j < text.length && !isSpace(text[j]) && !'"\'<>=`'.includes(text[j])) j++;
      if (j === valueAt) return null;
    }
  }
}

// A registry title as text, and whether its markup could be read for certain: { text, unsure }. Tags removed (see
// above), entities decoded, spaces collapsed. One pass over the text: a tag attempt stops at the next "<", and the
// search for an annotation's end only moves forward (closers), so the time is linear.
export function readRegistryTitle(title) {
  const text = String(title);
  const closer = closers(text);
  let out = "";
  let unsure = false;
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "<") {
      const next = text.indexOf("<", i);
      const end = next < 0 ? text.length : next;
      out += text.slice(i, end);
      i = end;
      continue;
    }
    const tag = readTag(text, i);
    if (tag === null) {
      if (/[A-Za-z_/!?]/.test(text[i + 1] ?? "")) unsure = true;
      out += "<";
      i += 1;
      continue;
    }
    if (tag.bare) unsure = true;
    if (DROPPED_WITH_CONTENT.has(tag.local) && !tag.closing && !tag.selfClosing) {
      const close = closer(tag.local, tag.end + 1);
      if (close >= 0) {
        out += " ";
        i = close + 1;
        continue;
      }
      unsure = true;
    }
    out += BLOCK_TAGS.has(tag.local) ? " " : "";
    i = tag.end + 1;
  }
  return { text: decodeEntities(out).replace(/\s+/g, " ").trim(), unsure };
}

// A registry title as text (readRegistryTitle without the unsure flag).
export const cleanRegistryTitle = (title) => readRegistryTitle(title).text;

// Finds closing tags by local name, whatever their prefix (`</mml:annotation>` closes `<annotation>`): returns
// find(local, from), the index of the ">" of the first closing tag with that local name at or after `from`, or -1.
// Each name has one forward scan position, and `from` only grows as the title is read, so every "</" is read at most
// once per name, however many openers there are.
function closers(text) {
  const state = new Map();
  return (local, from) => {
    let s = state.get(local);
    if (s === undefined) state.set(local, (s = { scanned: 0, found: null }));
    if (s.found !== null && s.found.start >= from) return s.found.end;
    let k = Math.max(s.scanned, from);
    for (;;) {
      k = text.indexOf("</", k);
      if (k < 0) {
        s.scanned = text.length;
        s.found = null;
        return -1;
      }
      const tag = readTag(text, k);
      if (tag !== null && tag.closing && tag.local === local) {
        s.scanned = tag.end + 1;
        s.found = { start: k, end: tag.end };
        return tag.end;
      }
      k += 1;
    }
  };
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", hellip: "..." };
const decodeEntities = (text) => text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, name) => {
  if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
  const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});

export const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const RETRY = Symbol("retry");
export const TIMED_OUT = Symbol("timed out");
export const TOO_LARGE = Symbol("too large");

// Reads a body as a stream, as bytes, stopping as soon as it passes `max` bytes (Content-Length is not trusted).
async function readCapped(response, track, max) {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  track.reader = reader;
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      return TOO_LARGE;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

// One GET of one address, with the timeout covering the headers and the body. Returns { status, location } for a
// redirect, { status, body, type } otherwise (body the bytes, or TOO_LARGE when over `max`; type the raw
// Content-Type header or null), TIMED_OUT, or { error } when the request failed. No cookie, credential or
// authorisation header is ever sent: only the generic User-Agent and `accept`.
export async function getOnce(url, accept, { fetch, sleep }, max = MAX_RESPONSE_BYTES) {
  const controller = new AbortController();
  const track = {};
  const work = (async () => {
    const response = await fetch(url.href, {
      method: "GET", redirect: "manual", credentials: "omit", signal: controller.signal,
      headers: { "user-agent": USER_AGENT, accept }
    });
    if (REDIRECTS.has(response.status) || !(response.status >= 200 && response.status < 300)) {
      response.body?.cancel().catch(() => {});
      return { status: response.status, location: REDIRECTS.has(response.status) ? response.headers.get("location") : undefined };
    }
    const body = await readCapped(response, track, max);
    if (body === TOO_LARGE) controller.abort();
    return { status: response.status, body, type: response.headers.get("content-type") };
  })().catch((error) => ({ error }));
  const stop = new AbortController();
  const timer = Promise.resolve(sleep(TIMEOUT_MS, { signal: stop.signal })).then(() => TIMED_OUT, () => new Promise(() => {}));
  try {
    const first = await Promise.race([work, timer]);
    if (first === TIMED_OUT) {
      controller.abort();
      track.reader?.cancel().catch(() => {});
    }
    return first;
  } finally {
    stop.abort();
  }
}

// One attempt: the address and up to MAX_REDIRECTS redirects, each checked before it is fetched. Returns
// { status, detail } for a final outcome, { status: RETRY, detail } for one worth retrying, or { ok: body }.
async function attempt(start, accept, options) {
  let url = start;
  for (let hop = 0; ; hop++) {
    const refused = refusal(url, options.hosts);
    if (refused) {
      if (hop === 0) return { status: "unchecked", detail: refused.host === undefined ? refused.reason : `${refused.host} is not in reference_hosts` };
      if (refused.host === undefined) return { status: "unchecked", detail: `redirect refused: ${refused.reason}` };
      const host = fromResponse(refused.host, HOST_SHOWN, options.safety);
      return { status: "unchecked", detail: host.text === undefined ? `redirect to a host the safety scan withheld (${host.withheld}) outside reference_hosts` : `redirect to ${host.text} outside reference_hosts` };
    }
    const answer = await getOnce(url, accept, options);
    if (answer === TIMED_OUT) return { status: RETRY, detail: `no answer within ${TIMEOUT_MS / 1000} seconds` };
    if (answer.error) return { status: RETRY, detail: "the host could not be reached" };
    const code = answer.status;
    if (REDIRECTS.has(code)) {
      if (typeof answer.location !== "string" || answer.location.trim() === "") return { status: "inaccessible", detail: `HTTP ${code} with no destination` };
      if (hop === MAX_REDIRECTS) return { status: "inaccessible", detail: `more than ${MAX_REDIRECTS} redirects` };
      try {
        url = new URL(answer.location, url);
      } catch {
        return { status: "inaccessible", detail: "a redirect to an address that cannot be read" };
      }
      continue;
    }
    if (code === 404 || code === 410) return { status: "not-found", detail: `HTTP ${code}` };
    if (code === 429 || (code >= 500 && code <= 599)) return { status: RETRY, detail: `HTTP ${code}` };
    if (code < 200 || code > 299) return { status: "inaccessible", detail: `HTTP ${code}` };
    if (answer.body === TOO_LARGE) return { status: "inaccessible", detail: `the response is over ${MAX_RESPONSE_BYTES / 1024 / 1024} MB` };
    return { ok: answer.body.toString("utf8") };
  }
}

// GETs `url` with the retries. Returns { ok: body } or { status, detail }.
async function request(url, accept, options) {
  const attempts = RETRY_WAITS_MS.length + 1;
  for (let i = 0; ; i++) {
    const outcome = await attempt(url, accept, options);
    if (outcome.status !== RETRY) return outcome;
    if (i === attempts - 1) return { status: "inaccessible", detail: `${outcome.detail}, after ${attempts} attempts` };
    await options.sleep(RETRY_WAITS_MS[i]);
  }
}

// ---- registries -------------------------------------------------------------------------------------------------

const yearOf = (date) => {
  const y = date?.["date-parts"]?.[0]?.[0];
  return Number.isInteger(y) && y >= 1000 && y <= 9999 ? y : undefined;
};

// Crossref's work record: its titles (and each with its subtitle) and its online and print years, else the issued
// or published year. null when the answer is not such a record.
function crossrefMetadata(body) {
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const message = parsed?.message;
  if (message === null || typeof message !== "object" || Array.isArray(message)) return null;
  const strings = (list) => (Array.isArray(list) ? list.filter((t) => typeof t === "string" && t.trim() !== "") : []);
  const rawTitles = strings(message.title);
  let years = [yearOf(message["published-online"]), yearOf(message["published-print"])].filter((y) => y !== undefined);
  if (years.length === 0) years = [yearOf(message.issued) ?? yearOf(message.published)].filter((y) => y !== undefined);
  return { ...registryTitles(rawTitles, strings(message.subtitle)[0]), rawTitles, years };
}

// The registry's titles as text, each also joined to the subtitle when there is one: { titles, unsureTitles, shown }.
// A title whose markup could not be read for certain (readRegistryTitle) goes to unsureTitles, and so does its joined
// form; `shown` is the first title as text, for the detail line.
function registryTitles(rawTitles, rawSubtitle) {
  const sub = rawSubtitle === undefined ? undefined : readRegistryTitle(rawSubtitle);
  const titles = [];
  const unsureTitles = [];
  let shown;
  for (const raw of rawTitles) {
    const main = readRegistryTitle(raw);
    shown ??= main.text;
    (main.unsure ? unsureTitles : titles).push(main.text);
    if (sub) (main.unsure || sub.unsure ? unsureTitles : titles).push(`${main.text}: ${sub.text}`);
  }
  return { titles, unsureTitles, shown };
}

// DataCite's JSON:API record (unverified until a live run): data.attributes.titles[].title (a "Subtitle" titleType
// is joined to the main title) and publicationYear, else the "Issued" dates. null when the answer is not such a
// record.
function dataciteMetadata(body) {
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const attributes = parsed?.data?.attributes;
  if (attributes === null || typeof attributes !== "object" || Array.isArray(attributes)) return null;
  const entries = (Array.isArray(attributes.titles) ? attributes.titles : []).filter((t) => typeof t?.title === "string" && t.title.trim() !== "");
  const main = entries.filter((t) => t.titleType === undefined || t.titleType === null);
  const subtitle = entries.find((t) => t.titleType === "Subtitle");
  const rawTitles = (main.length ? main : entries.filter((t) => t !== subtitle)).map((t) => t.title);
  const asYear = (value) => {
    const y = typeof value === "number" ? value : /^\d{4}/.test(String(value ?? "")) ? Number(String(value).slice(0, 4)) : undefined;
    return Number.isInteger(y) && y >= 1000 && y <= 9999 ? y : undefined;
  };
  let years = [asYear(attributes.publicationYear)].filter((y) => y !== undefined);
  if (years.length === 0 && Array.isArray(attributes.dates)) {
    years = attributes.dates.filter((d) => d?.dateType === "Issued").map((d) => asYear(d.date)).filter((y) => y !== undefined);
  }
  return { ...registryTitles(rawTitles, subtitle?.title), rawTitles, years };
}

const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const xmlText = (text) => text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
  if (name[0] !== "#") return XML_ENTITIES[name.toLowerCase()] ?? whole;
  const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
const rawElement = (xml, name) => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)?.[1];
const element = (xml, name) => {
  const found = rawElement(xml, name);
  return found === undefined ? undefined : xmlText(found);
};

// The arXiv API's Atom feed: null when the answer is not a feed, "not-found" when it has no entry for the id (or an
// error entry), else the entry's title and its first and latest version years.
function arxivMetadata(body) {
  if (!/<feed[\s>]/.test(body)) return null;
  const entry = /<entry[\s>][\s\S]*?<\/entry>/.exec(body)?.[0];
  if (entry === undefined || /arxiv\.org\/api\/errors/.test(element(entry, "id") ?? "")) return "not-found";
  const title = element(entry, "title");
  const published = element(entry, "published")?.trim();
  const updated = element(entry, "updated")?.trim();
  const year = (stamp) => (/^\d{4}-/.test(stamp ?? "") ? Number(stamp.slice(0, 4)) : undefined);
  // A later version has its own date; a single version has updated equal to published.
  const years = [year(published), ...(updated && updated !== published ? [year(updated)] : [])].filter((y) => y !== undefined);
  return { titles: title === undefined ? [] : [title], shown: title, rawTitles: title === undefined ? [] : [rawElement(entry, "title")], years };
}

// What a mismatch or an uncertain outcome tells the author about the registry's record. The title is scanned as it
// came (before its markup was stripped) and as text, before it is shortened.
function registryDetail({ shown: title, rawTitles = [], years }, safety) {
  const when = years.length ? [...new Set(years)].join(" and ") : "no year";
  if (title === undefined) return `the registry gives no title, ${when}`;
  const shown = fromResponse(title, TITLE_SHOWN, safety, rawTitles.slice(0, 1));
  return shown.text === undefined ? `the registry gives a title the safety scan withheld (${shown.withheld}), ${when}` : `the registry gives "${shown.text}", ${when}`;
}

// Checks one entry. Returns { status, method, metadata?, detail? }.
async function resolveEntry(entry, options) {
  const { kind, value } = entry.identifier;
  if (kind === "url") {
    let url;
    try {
      url = new URL(value);
    } catch {
      return { status: "unchecked", method: "http-get", detail: "the address cannot be read" };
    }
    // The scheme is judged on the parsed address (lower case), so HTTPS://... is fetched like https://...
    url.hash = "";
    const outcome = await request(url, "*/*", options);
    return outcome.ok === undefined ? { method: "http-get", ...outcome } : { status: "resolved", method: "http-get" };
  }
  const registry = kind === "doi"
    ? { method: "crossref", ok: STRICT_DOI.test(value) && IDENTIFIER_PATTERNS.doi.test(value), base: CROSSREF, accept: "application/json", read: crossrefMetadata }
    : { method: "arxiv-api", ok: IDENTIFIER_PATTERNS.arxiv.some((p) => p.test(value)), base: ARXIV, accept: "application/atom+xml", read: arxivMetadata };
  if (!registry.ok) return { status: "unchecked", method: registry.method, detail: `the ${kind === "doi" ? "DOI" : "arXiv id"} holds characters this check does not send` };
  // A DOI keeps its slashes in the path, as /works/<doi> is written; each part is encoded, and an empty, "." or ".."
  // part is never sent, so the path cannot leave /works/. An arXiv id is one encoded query value.
  const parts = value.split("/");
  if (kind === "doi" && parts.some((part) => part === "" || part === "." || part === "..")) {
    return { status: "unchecked", method: registry.method, detail: "the DOI has an empty, . or .. part, which this check does not send" };
  }
  const encoded = kind === "doi" ? parts.map(encodeURIComponent).join("/") : encodeURIComponent(value);
  const first = await lookup(registry, encoded, entry, options);
  if (kind !== "doi" || first.status !== "not-found") return first;
  // A Crossref 404 is not evidence that the DOI does not exist: DataCite registers others.
  const datacite = new URL(DATACITE + encoded);
  if (refusal(datacite, options.hosts)) {
    return { status: "unchecked", method: "crossref", detail: `Crossref has no record of this DOI, and ${DATACITE_HOST} is not in reference_hosts` };
  }
  const second = await lookup({ method: "datacite", accept: "application/vnd.api+json, application/json", read: dataciteMetadata }, encoded, entry, options, datacite);
  return second.status === "not-found" ? { status: "not-found", method: "datacite", detail: "neither Crossref nor DataCite has a record of this DOI" } : second;
}

// Asks one registry and compares what it reports. Returns { status, method, metadata?, detail? }.
async function lookup(registry, encoded, entry, options, url = new URL(registry.base + encoded)) {
  const outcome = await request(url, registry.accept, options);
  if (outcome.ok === undefined) return { method: registry.method, ...outcome };
  const found = registry.read(outcome.ok);
  if (found === null) return { status: "inaccessible", method: registry.method, detail: "the registry's answer could not be read" };
  if (found === "not-found") return { status: "not-found", method: registry.method, detail: "the registry does not know this id" };
  const metadata = compareMetadata({ title: entry.title, year: entry.year }, found);
  return { status: "resolved", method: registry.method, metadata, ...(metadata === "equivalent" ? {} : { detail: registryDetail(found, options.safety) }) };
}

// ---- references.yaml --------------------------------------------------------------------------------------------

// A bare lower-case host name: labels of letters, digits and inner hyphens, joined by dots; no scheme, port, path,
// trailing dot, wildcard or IP number.
const HOST_NAME = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;
export const isHostName = (host) => typeof host === "string" && HOST_NAME.test(host);

// Checks deployment.json's reference_hosts: a list of bare lower-case host names. Anything else is a configuration
// error naming the entry's position (1-based), never a silent `unchecked`.
// `name` is the file the hosts were read from, named in the message.
export function checkReferenceHosts(hosts, name = "deployment.json") {
  if (!Array.isArray(hosts)) throw new RefsError(`${name} reference_hosts must be a list of host names`);
  for (const [i, host] of hosts.entries()) {
    if (typeof host !== "string" || !HOST_NAME.test(host) || isIpLiteral(host)) {
      throw new RefsError(`${name} reference_hosts entry ${i + 1} is not a bare lower-case host name (no scheme, port, path, trailing dot, wildcard or IP number)`);
    }
  }
  return hosts;
}

// True when a YAML node (or any node below it) has an anchor or is an alias.
function hasAnchorOrAlias(node) {
  if (node === null || typeof node !== "object") return false;
  if (node.anchor) return true;
  if (typeof node.source === "string" && !("items" in node) && !("value" in node)) return true;
  if (Array.isArray(node.items)) return node.items.some(hasAnchorOrAlias);
  return ("key" in node && hasAnchorOrAlias(node.key)) || ("value" in node && hasAnchorOrAlias(node.value));
}

const schemaProblems = (validate) => (validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ");

// Every value of an entry that the scan must see, with where it is.
function* fieldsOf(entry, n) {
  const at = (field) => `reference ${n} (${field})`;
  yield [at("key"), entry.key];
  yield [at("title"), entry.title];
  for (const [i, author] of (entry.authors ?? []).entries()) yield [at(`author ${i + 1}`), author];
  if (entry.year !== undefined) yield [at("year"), entry.year];
  yield [at("identifier"), entry.identifier.value];
  for (const [field, value] of Object.entries(entry.checked ?? {})) yield [at(`checked ${field}`), value];
}

// A stable text of a value, for comparing an entry's old and new `checked`.
const canonical = (value) => JSON.stringify(value, Object.keys(value ?? {}).sort());

// Resolves every reference in `<dir>/evidence/references.yaml`, writes each entry's `checked` back and returns
// [{ key, status, method, metadata?, detail? }] in the file's order. `fetch`, `sleep` and `now` are injected (tests
// pass fakes; the a4e command passes the real fetch); `hosts` is deployment.json's `reference_hosts`; `safety` adds
// the standard's restricted-data markers to the scan. `key`, when given, resolves only the entry with that key (the
// Write skill checks each reference as it is added): the whole file is still read, validated and scanned first, the
// other entries are left exactly as they are, and a key no entry has is a RefsError. The file is rewritten, through a
// temporary file renamed into place, only when some entry's `checked` changed (its date included); every other
// field, comment and the order of the entries are kept.
export async function resolveReferences(dir, { fetch, hosts, now = () => new Date(), sleep = defaultSleep, safety, key } = {}) {
  if (typeof fetch !== "function") throw new TypeError("resolveReferences needs a fetch function");
  checkReferenceHosts(hosts);
  const file = join(dir, REFERENCES);
  const info = (() => {
    try {
      return statSync(file);
    } catch {
      return null;
    }
  })();
  if (!info?.isFile()) throw new RefsError(`no ${REFERENCES} in ${dir}`);
  if (info.size > MAX_FILE_BYTES) throw new RefsError(`${REFERENCES} is ${info.size} bytes; at most ${MAX_FILE_BYTES} bytes are checked`);
  const text = readFileSync(file, "utf8");
  const textHits = scanText(text, safety);
  if (textHits.length) throw new SafetyError(textHits.map((h) => ({ where: `${REFERENCES} line ${h.line}`, kind: h.kind })));

  // A leading byte order mark is not part of the YAML.
  const doc = parseYamlDocument(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  if (doc.errors.length) {
    // The parser's message quotes the line it stopped at, so only its position is given.
    const at = doc.errors[0].linePos?.[0];
    throw new RefsError(`${REFERENCES} is not valid YAML${at ? ` (line ${at.line}, column ${at.col})` : ""}`);
  }
  // An anchor or alias would make one entry's checked block another's, and an edit through it fail after requests.
  if (hasAnchorOrAlias(doc.contents)) throw new RefsError(`${REFERENCES} uses YAML anchors or aliases (& or *); write each entry out in full`);
  const entries = doc.toJS({ maxAliasCount: 0 });
  const validate = getValidator("references");
  if (!validate(entries)) throw new RefsError(`${REFERENCES} does not match the references schema: ${schemaProblems(validate)}`);
  const valueHits = [];
  for (const [i, entry] of entries.entries()) {
    for (const [where, value] of fieldsOf(entry, i + 1)) valueHits.push(...scanText(String(value), safety).map((h) => ({ where, kind: h.kind })));
  }
  if (valueHits.length) throw new SafetyError(valueHits);
  if (key !== undefined && !entries.some((entry) => entry.key === key)) {
    const named = scanText(String(key), safety).length ? "you gave (the safety scan withheld it)" : `"${key}"`;
    throw new RefsError(`no reference in ${REFERENCES} has the key ${named}; add its entry first, with checked: { status: unchecked }`);
  }

  const date = now().toISOString().slice(0, 10);
  const options = { fetch, hosts, sleep, safety };
  const results = [];
  let changed = false;
  for (const [i, entry] of entries.entries()) {
    if (key !== undefined && entry.key !== key) continue;
    const outcome = await resolveEntry(entry, options);
    const result = { key: entry.key, status: outcome.status, method: outcome.method,
      ...(outcome.metadata ? { metadata: outcome.metadata } : {}), ...(outcome.detail ? { detail: outcome.detail } : {}) };
    results.push(result);
    const checked = { status: result.status, method: result.method, date, ...(result.metadata ? { metadata: result.metadata } : {}), ...(result.detail ? { detail: result.detail } : {}) };
    if (canonical(checked) !== canonical(entry.checked)) {
      doc.setIn([i, "checked"], checked);
      changed = true;
    }
  }
  if (!changed) return results;

  const updated = doc.toString({ lineWidth: 0 });
  // The text written must still be a valid reference list with nothing the scan flags.
  if (!validate(parseYaml(updated))) throw new Error(`the updated ${REFERENCES} does not match the references schema: ${schemaProblems(validate)}`);
  if (scanText(updated, safety).length) throw new RefsError(`the results were not written: the safety scan flagged the updated ${REFERENCES}`);
  const partial = `${file}.${randomBytes(6).toString("hex")}.partial`;
  writeFileSync(partial, updated, { flag: "wx" });
  try {
    renameSync(partial, file);
  } catch (err) {
    rmSync(partial, { force: true });
    throw err;
  }
  return results;
}

// The real wait: resolves after `ms`, or never once `signal` aborts (the request it timed has finished).
export function defaultSleep(ms, { signal } = {}) {
  return delay(ms, undefined, { signal }).catch(() => new Promise(() => {}));
}
