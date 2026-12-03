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

// Unicode NFKC, case-folded, diacritics and punctuation (and symbols) removed, spaces collapsed.
const normalise = (text) => String(text).normalize("NFKC").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/[\p{P}\p{S}]/gu, "").replace(/\s+/g, " ").trim().normalize("NFC");
// The part before the first colon (after NFKC, so a full-width colon counts), normalised; null without a colon.
const mainTitle = (text) => {
  const folded = String(text).normalize("NFKC");
  return folded.includes(":") ? normalise(folded.slice(0, folded.indexOf(":"))) : null;
};
const words = (normalised) => (normalised === "" ? [] : normalised.split(" "));

// Compares an entry's { title, year } with what a registry reports, { titles, years }: titles are the registry's
// titles (a title with its subtitle counts as one more), years one per date it reports (online and print, or each
// arXiv version). Returns "equivalent", "mismatch" or "uncertain", exactly as spec section 7.3 defines them:
// - equivalent: some registry title equals the entry's title once normalised, or one is the other's main title
//   (before a colon) and that main title has at least four words; and the years are equal, or differ by one where
//   the registry reports two or more dates;
// - mismatch: the titles share less than half their words and neither is the other's main title, for every registry
//   title, or the years differ by more than one from every registry year;
// - uncertain: anything else, including a missing title or year on either side.
// "Share less than half their words" is read as less than half of the shorter title's distinct words, so a short
// title that a longer one contains (`Attention`) is never a mismatch through the title alone.
export function compareMetadata({ title, year }, { titles = [], years = [] }) {
  const ours = typeof title === "string" ? normalise(title) : "";
  const theirs = titles.filter((t) => typeof t === "string" && normalise(t) !== "");
  const dates = years.filter((y) => Number.isInteger(y));
  const hasYear = Number.isInteger(year);

  const isMain = (t) => mainTitle(t) === ours || mainTitle(title ?? "") === normalise(t);
  const lowShare = (t) => {
    const a = new Set(words(ours));
    const b = new Set(words(normalise(t)));
    const shared = [...a].filter((w) => b.has(w)).length;
    return shared < Math.min(a.size, b.size) / 2;
  };
  const titlesMismatch = ours !== "" && theirs.length > 0 && theirs.every((t) => lowShare(t) && !isMain(t));
  const yearsMismatch = hasYear && dates.length > 0 && dates.every((y) => Math.abs(y - year) > 1);
  if (titlesMismatch || yearsMismatch) return "mismatch";

  const longMain = (main, other) => main !== null && main === other && words(main).length >= 4;
  const titlesEqual = ours !== "" && theirs.some((t) => normalise(t) === ours || longMain(mainTitle(t), ours) || longMain(mainTitle(title), normalise(t)));
  const yearsEqual = hasYear && (dates.includes(year) || (dates.length >= 2 && dates.some((y) => Math.abs(y - year) === 1)));
  return titlesEqual && yearsEqual ? "equivalent" : "uncertain";
}

// ---- requests ---------------------------------------------------------------------------------------------------

const isIpLiteral = (host) => host.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(host);

// Why `url` may not be fetched, as { reason, host } (host only when it is not in `hosts`), or null.
function refusal(url, hosts) {
  if (url.protocol !== "https:") return { reason: "only https addresses are fetched" };
  if (url.username !== "" || url.password !== "") return { reason: "an address with a user name or password is never fetched" };
  if (url.port !== "") return { reason: "an address with a port is never fetched" };
  if (isIpLiteral(url.hostname)) return { reason: "an address given as an IP number is never fetched" };
  if (!hosts.includes(url.hostname)) return { host: url.hostname };
  return null;
}

// A value from a response, fit to write and print: control characters become spaces, spaces collapse, the length is
// capped. Returns { text } or { withheld: kinds } when the safety scan flags it.
function fromResponse(value, limit, safety) {
  let text = String(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim();
  if (text.length > limit) text = `${text.slice(0, limit)}...`;
  const kinds = [...new Set(scanText(text, safety).map((h) => h.kind))];
  return kinds.length ? { withheld: kinds.join(" and ") } : { text };
}

const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const RETRY = Symbol("retry");
const TIMED_OUT = Symbol("timed out");
const TOO_LARGE = Symbol("too large");

// Reads a body as a stream, stopping as soon as it passes MAX_RESPONSE_BYTES (Content-Length is not trusted).
async function readCapped(response, track) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  track.reader = reader;
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      reader.cancel().catch(() => {});
      return TOO_LARGE;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// One GET of one address, with the timeout covering the headers and the body. Returns { status, location } for a
// redirect, { status, body } otherwise (body TOO_LARGE when over the limit), TIMED_OUT, or { error } when the request
// failed.
async function getOnce(url, accept, { fetch, sleep }) {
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
    const body = await readCapped(response, track);
    if (body === TOO_LARGE) controller.abort();
    return { status: response.status, body };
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
      if (answer.location === null || answer.location === undefined) return { status: "inaccessible", detail: `HTTP ${code} with no destination` };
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
    return { ok: answer.body };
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
  const subtitle = strings(message.subtitle)[0];
  const titles = strings(message.title).flatMap((t) => (subtitle ? [t, `${t}: ${subtitle}`] : [t]));
  let years = [yearOf(message["published-online"]), yearOf(message["published-print"])].filter((y) => y !== undefined);
  if (years.length === 0) years = [yearOf(message.issued) ?? yearOf(message.published)].filter((y) => y !== undefined);
  return { titles, years };
}

const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const xmlText = (text) => text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
  if (name[0] !== "#") return XML_ENTITIES[name.toLowerCase()] ?? whole;
  const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
const element = (xml, name) => {
  const found = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  return found ? xmlText(found[1]) : undefined;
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
  return { titles: title === undefined ? [] : [title], years };
}

// What a mismatch or an uncertain outcome tells the author about the registry's record.
function registryDetail({ titles, years }, safety) {
  const when = years.length ? [...new Set(years)].join(" and ") : "no year";
  if (titles.length === 0) return `the registry gives no title, ${when}`;
  const shown = fromResponse(titles[0], TITLE_SHOWN, safety);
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
    if (!IDENTIFIER_PATTERNS.url.test(value)) return { status: "unchecked", method: "http-get", detail: "only https addresses are fetched" };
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
  const outcome = await request(new URL(registry.base + encoded), registry.accept, options);
  if (outcome.ok === undefined) return { method: registry.method, ...outcome };
  const found = registry.read(outcome.ok);
  if (found === null) return { status: "inaccessible", method: registry.method, detail: "the registry's answer could not be read" };
  if (found === "not-found") return { status: "not-found", method: registry.method, detail: "the registry does not know this id" };
  const metadata = compareMetadata({ title: entry.title, year: entry.year }, found);
  return { status: "resolved", method: registry.method, metadata, ...(metadata === "equivalent" ? {} : { detail: registryDetail(found, options.safety) }) };
}

// ---- references.yaml --------------------------------------------------------------------------------------------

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
// the standard's restricted-data markers to the scan. The file is rewritten, through a temporary file renamed into
// place, only when some entry's `checked` changed (its date included); every other field, comment and the order of
// the entries are kept.
export async function resolveReferences(dir, { fetch, hosts, now = () => new Date(), sleep = defaultSleep, safety } = {}) {
  if (typeof fetch !== "function") throw new TypeError("resolveReferences needs a fetch function");
  if (!Array.isArray(hosts)) throw new TypeError("resolveReferences needs the list of hosts");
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

  const doc = parseYamlDocument(text);
  if (doc.errors.length) {
    // The parser's message quotes the line it stopped at, so only its position is given.
    const at = doc.errors[0].linePos?.[0];
    throw new RefsError(`${REFERENCES} is not valid YAML${at ? ` (line ${at.line}, column ${at.col})` : ""}`);
  }
  const entries = doc.toJS();
  const validate = getValidator("references");
  if (!validate(entries)) throw new RefsError(`${REFERENCES} does not match the references schema: ${schemaProblems(validate)}`);
  const valueHits = [];
  for (const [i, entry] of entries.entries()) {
    for (const [where, value] of fieldsOf(entry, i + 1)) valueHits.push(...scanText(String(value), safety).map((h) => ({ where, kind: h.kind })));
  }
  if (valueHits.length) throw new SafetyError(valueHits);

  const date = now().toISOString().slice(0, 10);
  const options = { fetch, hosts, sleep, safety };
  const results = [];
  let changed = false;
  for (const [i, entry] of entries.entries()) {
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
function defaultSleep(ms, { signal } = {}) {
  return delay(ms, undefined, { signal }).catch(() => new Promise(() => {}));
}
