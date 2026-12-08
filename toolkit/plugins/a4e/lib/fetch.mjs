// `a4e fetch` (owner decision 30, Task 59): fetches one outside source for the Read skill and saves its bytes under
// <work-dir>/.a4e/fetch/, named by their SHA-256, so the skill reads a page through `show` and a PDF with the Read
// tool. What may leave the machine, and what may land on it:
// - Only https on the default port, with no user name, password or IP number (the rules of lib/refs.mjs), to
//   export.arxiv.org or to the one host the author named (--host). --host must be a host name with at least one dot:
//   an IP number (private, loopback and link-local ones included) or a single-label name such as localhost is
//   refused, so only a host named the way a public site is named can be allowed. What a name resolves to is not
//   checked. A redirect is followed only to one of those two
//   hosts, at most MAX_REDIRECTS times; a redirect anywhere else is not followed.
// - A request carries the address, the generic User-Agent and an Accept header: no cookie, credential or
//   authorisation header (getOnce in lib/refs.mjs).
// - The answer has the timeout of lib/refs.mjs (TIMEOUT_MS) and a cap of its own, FETCH_MAX_BYTES: refs' 2 MB cap is
//   for registry answers, and a plain arXiv PDF is often larger (1706.03762 is 2,215,244 bytes).
// - Text (valid UTF-8 with no NUL byte) is scanned whole, in memory, before anything is written; a hit keeps nothing
//   and names only the kind and the line. A PDF is saved unscanned: the safety scan cannot read it, so for a PDF the
//   scan guarantee sits at the brief (decision 30). Anything that is neither text nor a PDF is not kept.
// - Nothing is created on disk unless the fetch and the scan succeed, so a refusal writes nothing.
// No retry: a failed fetch is told to the author in one line, and the skill asks for a copy instead.
import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isTextContent } from "./bytes.mjs";
import { checkWritable, makeFolder } from "./contained.mjs";
import { MAX_REDIRECTS, REDIRECTS, TIMED_OUT, TIMEOUT_MS, TOO_LARGE, defaultSleep, getOnce, isHostName, isIpLiteral, refusal } from "./refs.mjs";

export const ARXIV_HOST = "export.arxiv.org";
export const FETCH_MAX_BYTES = 20 * 1024 * 1024;
export const FETCH_DIR = ".a4e/fetch";
const ACCEPT = "application/pdf, text/html, application/xhtml+xml, application/atom+xml, application/xml, text/plain, text/markdown, */*;q=0.1";

// A fetch that failed or was refused: the a4e command prints "a4e: fetch failed: <message>; nothing was saved" and
// exits 1.
export class FetchError extends Error {}

// --host: one bare lower-case host name with at least one dot; never an IP number or a single-label name. Whether a
// host is an IP number is decided as the URL parser sees it, so a short, octal, hex or whole-number spelling
// (127.1, 0177.0.0.1, 0x7f.0.0.1, 2130706433) is refused here too: the parser turns each into an IP address, and a
// host the parser changes in any way is refused.
export function isAllowedHostName(host) {
  if (!isHostName(host) || isIpLiteral(host) || !host.includes(".")) return false;
  let parsed;
  try {
    parsed = new URL(`https://${host}/`).hostname;
  } catch {
    return false;
  }
  return isIP(parsed.replace(/^\[|\]$/g, "")) === 0 && parsed === host.toLowerCase();
}

const MEDIA_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/;
// The Content-Type header as a plain type/subtype in lower case, or "unknown": nothing else from it is printed.
export function mediaType(header) {
  const type = String(header ?? "").split(";")[0].trim().toLowerCase();
  return MEDIA_TYPE.test(type) ? type : "unknown";
}

const isPdf = (bytes) => bytes.subarray(0, 5).equals(Buffer.from("%PDF-"));
function extension(type, bytes) {
  if (isPdf(bytes)) return ".pdf";
  if (type === "text/html" || type === "application/xhtml+xml") return ".html";
  if (type.endsWith("/xml") || type.endsWith("+xml")) return ".xml";
  if (type === "application/json" || type.endsWith("+json")) return ".json";
  if (type === "text/markdown") return ".md";
  return ".txt";
}

// A redirect's host, when it can be named safely (a plain host name the scan does not flag), else "another host".
function hostShown(host, scan) {
  return isHostName(host) && scan(host).length === 0 ? host : "another host";
}

// Fetches `address` and saves it under <workDir>/.a4e/fetch/. `host` is the host the author named (or undefined);
// `scan(text)` is the safety scan, returning [{ kind, line }]. Returns { name, type, scanned }, with `name` the saved
// file's name under <workDir>/.a4e/fetch/ (its SHA-256 and an extension); throws FetchError with a one-line reason.
export async function fetchSource(address, { host, workDir, fetch, sleep = defaultSleep, scan }) {
  if (host !== undefined && !isAllowedHostName(host)) throw new FetchError(`${hostShown(host, scan)} cannot be named as a host (an IP number or a name without a dot)`);
  const allowed = host === undefined || host === ARXIV_HOST ? [ARXIV_HOST] : [ARXIV_HOST, host];
  let url = new URL(address);
  let answer;
  for (let hop = 0; ; hop++) {
    const refused = refusal(url, allowed);
    if (refused) {
      if (hop === 0) {
        throw new FetchError(refused.host === undefined ? refused.reason : `${hostShown(refused.host, scan)} is not a host you named (allowed: ${allowed.join(" and ")})`);
      }
      throw new FetchError(refused.host === undefined
        ? `a redirect was not followed: ${refused.reason}`
        : `a redirect to ${hostShown(refused.host, scan)}, a host you did not name, was not followed`);
    }
    answer = await getOnce(url, ACCEPT, { fetch, sleep }, FETCH_MAX_BYTES);
    if (answer === TIMED_OUT) throw new FetchError(`no answer within ${TIMEOUT_MS / 1000} seconds`);
    if (answer.error) throw new FetchError(`${url.hostname} could not be reached`);
    if (!REDIRECTS.has(answer.status)) break;
    if (typeof answer.location !== "string" || answer.location.trim() === "") throw new FetchError(`HTTP ${answer.status} from ${url.hostname} with no destination`);
    if (hop === MAX_REDIRECTS) throw new FetchError(`more than ${MAX_REDIRECTS} redirects`);
    try {
      url = new URL(answer.location, url);
    } catch {
      throw new FetchError("a redirect to an address that cannot be read was not followed");
    }
  }
  if (answer.status < 200 || answer.status > 299) throw new FetchError(`HTTP ${answer.status} from ${url.hostname}`);
  if (answer.body === TOO_LARGE) throw new FetchError(`the answer is over ${FETCH_MAX_BYTES / 1024 / 1024} MB`);
  const bytes = answer.body;
  const type = mediaType(answer.type);
  const text = !isPdf(bytes) && isTextContent(bytes);
  if (!text && !isPdf(bytes)) throw new FetchError("the answer is neither text nor a PDF");
  if (text) {
    const hits = scan(bytes.toString("utf8"));
    if (hits.length) {
      const more = hits.length > 1 ? ` (and ${hits.length - 1} more finding${hits.length > 2 ? "s" : ""})` : "";
      throw new FetchError(`the safety scan found ${hits[0].kind} on line ${hits[0].line} of the answer${more}`);
    }
  }
  // Nothing is written through a link (lib/contained.mjs, Task 61 fix round 4): .a4e/ and .a4e/fetch/ are made, and
  // the file written, only with no link on the way from --work-dir; a link is a FetchError (exit 1, nothing saved).
  const dir = join(workDir, ...FETCH_DIR.split("/"));
  const name = `${createHash("sha256").update(bytes).digest("hex")}${extension(type, bytes)}`;
  const refuse = (message) => new FetchError(message);
  makeFolder({ workDir, root: dir, dir, refuse });
  const file = join(dir, name);
  checkWritable({ workDir, root: dir, dest: file, refuse });
  // The name is the content's hash: a file already there holds these bytes.
  if (!existsSync(file)) writeFileSync(file, bytes, { flag: "wx" });
  return { name, type, scanned: text };
}
