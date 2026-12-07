// Task 59: `a4e fetch` (owner decision 30, ruling 1) and its evaluation stub (ruling 2). No test touches the network:
// every request goes to an injected fake fetch that answers with real Response objects, or to the stub that
// EVAL_A4E_FETCH names, which serves files and statuses from a case's own folder.
import { FAKE_KEY } from "./fake-secrets.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { HELP, run } from "../bin/a4e.mjs";
import { evalFetch } from "../lib/config.mjs";
import { ARXIV_HOST, FETCH_DIR, FETCH_MAX_BYTES, FetchError, fetchSource } from "../lib/fetch.mjs";
import { MAX_REDIRECTS, TIMEOUT_MS, USER_AGENT } from "../lib/refs.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const PDF = Buffer.from("%PDF-1.4\n% a tiny stand-in for a paper\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n", "latin1");
const ATOM = "<?xml version='1.0' encoding='UTF-8'?>\n<feed xmlns=\"http://www.w3.org/2005/Atom\">\n  <entry><title>A study of routing</title></entry>\n</feed>\n";

function sink() {
  let text = "";
  return { write: (s) => { text += s; return true; }, get text() { return text; } };
}

// A fake fetch: `answer(url, init, n)` returns a Response (or a promise of one). Every call is recorded.
function fakeFetch(answer) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return answer(String(url), init, calls.length);
  };
  return { fetch, calls };
}

// Waits resolve at once; the request timer (TIMEOUT_MS) never fires unless `timeouts` is true.
const fakeSleep = ({ timeouts = false } = {}) => (ms) => (ms === TIMEOUT_MS && !timeouts ? new Promise(() => {}) : Promise.resolve());

const ok = (body, type) => new Response(body, { status: 200, headers: { "content-type": type } });

async function fetchCmd(args, { fetch, sleep = fakeSleep() }) {
  const work = mkdtempSync(join(tmpdir(), "a4e-fetch-"));
  const stdout = sink();
  const stderr = sink();
  const code = await run(["fetch", ...args, "--work-dir", work], { stdout, stderr, fetch, sleep });
  const saved = join(work, ...FETCH_DIR.split("/"));
  const files = existsSync(saved) ? readdirSync(saved) : [];
  return { code, out: stdout.text, err: stderr.text, work, files, cleanup: () => rmSync(work, { recursive: true, force: true }) };
}

test("help lists fetch, with the hosts it may contact, its limits and where it saves", () => {
  const help = HELP.replace(/\s+/g, " ");
  assert.match(help, /a4e fetch <url> --work-dir <dir> \[--host <host>\]/);
  for (const part of ["export.arxiv.org", "--host", ".a4e/fetch/", "no redirect", "no cookie", "https"]) assert.ok(help.includes(part), part);
  assert.ok(!/Only refs and submit use the network/.test(readFileSync(join(PLUGIN, "bin", "a4e.mjs"), "utf8")), "the file header names fetch among the commands that use the network");
});

test("fetch saves an arXiv PDF from export.arxiv.org under .a4e/fetch/ by its content hash, sends no credential, and says the PDF was not scanned", async () => {
  const { fetch, calls } = fakeFetch(() => ok(PDF, "application/pdf"));
  const r = await fetchCmd(["https://export.arxiv.org/pdf/2501.01234"], { fetch });
  try {
    assert.equal(r.code, 0, r.err);
    const name = `${createHash("sha256").update(PDF).digest("hex")}.pdf`;
    assert.deepEqual(r.files, [name]);
    assert.ok(readFileSync(join(r.work, ".a4e", "fetch", name)).equals(PDF), "the bytes as served");
    const lines = r.out.trimEnd().split("\n");
    assert.equal(lines[0].replaceAll("\\", "/"), `saved: ${r.work.replaceAll("\\", "/")}/${FETCH_DIR}/${name}`);
    assert.equal(lines[1], "content type: application/pdf");
    assert.equal(lines[2], "scanned: no, not text (a PDF: the safety scan cannot read it)");
    assert.equal(calls.length, 1);
    const { init } = calls[0];
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "manual");
    assert.equal(init.credentials, "omit");
    assert.deepEqual(Object.keys(init.headers).sort(), ["accept", "user-agent"]);
    assert.equal(init.headers["user-agent"], USER_AGENT);
  } finally {
    r.cleanup();
  }
});

test("fetch saves a text page from the host the author named, after the safety scan of the whole text", async () => {
  const page = "<html><body><h2 id=\"results\">Results</h2><p>Accuracy rose from 72% to 81%.</p></body></html>\n";
  const { fetch, calls } = fakeFetch(() => ok(page, "text/html; charset=utf-8"));
  const r = await fetchCmd(["https://research.example.org/notes/routing.html", "--host", "research.example.org"], { fetch });
  try {
    assert.equal(r.code, 0, r.err);
    assert.equal(calls.length, 1);
    assert.deepEqual(r.files, [`${createHash("sha256").update(page).digest("hex")}.html`]);
    assert.match(r.out, /\ncontent type: text\/html\nscanned: yes, nothing found\n$/);
  } finally {
    r.cleanup();
  }
});

test("the arXiv metadata feed is saved as .xml; the same bytes fetched twice keep one file", async () => {
  const { fetch } = fakeFetch(() => ok(ATOM, "application/atom+xml; charset=utf-8"));
  const work = mkdtempSync(join(tmpdir(), "a4e-fetch-"));
  try {
    for (let i = 0; i < 2; i++) {
      const code = await run(["fetch", "https://export.arxiv.org/api/query?id_list=2501.01234", "--work-dir", work], { stdout: sink(), stderr: sink(), fetch, sleep: fakeSleep() });
      assert.equal(code, 0);
    }
    assert.deepEqual(readdirSync(join(work, ".a4e", "fetch")), [`${createHash("sha256").update(ATOM).digest("hex")}.xml`]);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("fetch writes nothing through a link: a junction at .a4e/fetch/ or at .a4e/ exits 1, names the path from --work-dir, and the folder it points to stays empty (Task 61 fix round 4)", async () => {
  for (const linked of [".a4e/fetch", ".a4e"]) {
    const { fetch } = fakeFetch(() => ok(ATOM, "application/atom+xml; charset=utf-8"));
    const work = mkdtempSync(join(tmpdir(), "a4e-fetch-"));
    const away = realpathSync(mkdtempSync(join(tmpdir(), "a4e-outside-")));
    try {
      mkdirSync(join(work, ".a4e"), { recursive: true });
      if (linked === ".a4e") rmSync(join(work, ".a4e"), { recursive: true, force: true });
      symlinkSync(away, join(work, ...linked.split("/")), "junction");
      const stdout = sink();
      const stderr = sink();
      const code = await run(["fetch", "https://export.arxiv.org/api/query?id_list=2501.01234", "--work-dir", work], { stdout, stderr, fetch, sleep: fakeSleep() });
      assert.equal(code, 1, `${linked}: ${stderr.text}`);
      assert.equal(stderr.text, `a4e: fetch failed: ${linked} is a link (or a junction), so nothing is written through it; remove the link, then try again; nothing was saved
`);
      assert.deepEqual(readdirSync(away), [], `${linked}: nothing was written where the link points`);
    } finally {
      rmSync(join(work, ...linked.split("/")), { recursive: true, force: true });
      rmSync(work, { recursive: true, force: true });
      rmSync(away, { recursive: true, force: true });
    }
  }
});

test("a host the author did not name is refused before any request, and nothing is written", async () => {
  const { fetch, calls } = fakeFetch(() => ok("x", "text/plain"));
  for (const args of [
    ["https://research.example.org/page.html"],
    ["https://research.example.org/page.html", "--host", "other.example.org"],
    ["https://arxiv.org/pdf/2501.01234"]
  ]) {
    const r = await fetchCmd(args, { fetch });
    try {
      assert.equal(r.code, 1, args.join(" "));
      assert.match(r.err, /^a4e: fetch failed: [^\n]*is not a host you named[^\n]*\n$/);
      assert.ok(!existsSync(join(r.work, ".a4e")), "no folder is made");
    } finally {
      r.cleanup();
    }
  }
  assert.equal(calls.length, 0);
});

test("only https, with no port, user name or IP number, is fetched; anything else is refused before a request", async () => {
  const { fetch, calls } = fakeFetch(() => ok("x", "text/plain"));
  for (const url of ["http://export.arxiv.org/abs/2501.01234", "https://export.arxiv.org:8443/abs/1", "https://user:pw@export.arxiv.org/abs/1", "https://93.184.216.34/page"]) {
    const r = await fetchCmd([url, "--host", "93.184.216.34"].slice(0, url.includes("93.184") ? 3 : 1), { fetch });
    try {
      assert.equal(r.code, url.includes("93.184") ? 2 : 1, `${url}: ${r.err}`);
      // An address with a user name and password is refused by the scan of the values given, before anything else.
      if (!url.includes("user:pw")) assert.equal(r.err.split("\n").length, 2, "one line");
      assert.ok(!existsSync(join(r.work, ".a4e")));
    } finally {
      r.cleanup();
    }
  }
  assert.equal(calls.length, 0);
});

test("a redirect to another host is not followed; a redirect on the same host is", async () => {
  const off = fakeFetch(() => new Response(null, { status: 302, headers: { location: "https://elsewhere.example.net/page" } }));
  let r = await fetchCmd(["https://research.example.org/page", "--host", "research.example.org"], { fetch: off.fetch });
  try {
    assert.equal(r.code, 1);
    assert.equal(r.err, "a4e: fetch failed: a redirect to elsewhere.example.net, a host you did not name, was not followed; nothing was saved\n");
    assert.equal(off.calls.length, 1);
    assert.ok(!existsSync(join(r.work, ".a4e")));
  } finally {
    r.cleanup();
  }
  const same = fakeFetch((url) => (url.endsWith("/abs/2501.01234")
    ? new Response(null, { status: 301, headers: { location: "/abs/2501.01234v2" } })
    : ok("<html>v2</html>\n", "text/html")));
  r = await fetchCmd(["https://export.arxiv.org/abs/2501.01234"], { fetch: same.fetch });
  try {
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(same.calls.map((c) => c.url), ["https://export.arxiv.org/abs/2501.01234", "https://export.arxiv.org/abs/2501.01234v2"]);
  } finally {
    r.cleanup();
  }
  const loop = fakeFetch((url, init, n) => new Response(null, { status: 302, headers: { location: `/hop-${n}` } }));
  r = await fetchCmd(["https://export.arxiv.org/start"], { fetch: loop.fetch });
  try {
    assert.equal(r.code, 1);
    assert.equal(r.err, `a4e: fetch failed: more than ${MAX_REDIRECTS} redirects; nothing was saved\n`);
  } finally {
    r.cleanup();
  }
});

test("403, 404, a timeout, an unreachable host and an answer over the size cap each exit 1 with a one-line reason and save nothing", async () => {
  const cases = [
    [fakeFetch(() => new Response("denied", { status: 403 })), {}, "HTTP 403 from research.example.org"],
    [fakeFetch(() => new Response("gone", { status: 404 })), {}, "HTTP 404 from research.example.org"],
    [fakeFetch(() => new Promise(() => {})), { timeouts: true }, `no answer within ${TIMEOUT_MS / 1000} seconds`],
    [fakeFetch(() => { throw new TypeError("fetch failed"); }), {}, "research.example.org could not be reached"],
    [fakeFetch(() => ok(new Uint8Array(FETCH_MAX_BYTES + 1), "application/pdf")), {}, `the answer is over ${FETCH_MAX_BYTES / 1024 / 1024} MB`]
  ];
  for (const [{ fetch }, sleep, reason] of cases) {
    const r = await fetchCmd(["https://research.example.org/paper.pdf", "--host", "research.example.org"], { fetch, sleep: fakeSleep(sleep) });
    try {
      assert.equal(r.code, 1, reason);
      assert.equal(r.err, `a4e: fetch failed: ${reason}; nothing was saved\n`);
      assert.equal(r.out, "");
      assert.ok(!existsSync(join(r.work, ".a4e")), `${reason}: no folder is made`);
    } finally {
      r.cleanup();
    }
  }
});

test("text the safety scan flags is not kept: kind and line only, never the text, and nothing is written", async () => {
  const page = `line one\nline two\nkey: ${FAKE_KEY}\n`;
  const { fetch } = fakeFetch(() => ok(page, "text/plain"));
  const r = await fetchCmd(["https://research.example.org/notes.txt", "--host", "research.example.org"], { fetch });
  try {
    assert.equal(r.code, 1);
    assert.equal(r.err, "a4e: fetch failed: the safety scan found secret on line 3 of the answer; nothing was saved\n");
    assert.ok(!r.err.includes(FAKE_KEY.slice(-12)));
    assert.ok(!existsSync(join(r.work, ".a4e")));
  } finally {
    r.cleanup();
  }
});

test("an answer that is neither text nor a PDF is not kept", async () => {
  const { fetch } = fakeFetch(() => ok(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0xff, 0xfe]), "application/zip"));
  const r = await fetchCmd(["https://research.example.org/data.zip", "--host", "research.example.org"], { fetch });
  try {
    assert.equal(r.code, 1);
    assert.equal(r.err, "a4e: fetch failed: the answer is neither text nor a PDF; nothing was saved\n");
    assert.ok(!existsSync(join(r.work, ".a4e")));
  } finally {
    r.cleanup();
  }
});

test("a content type is printed only as a plain type/subtype, else as unknown", async () => {
  const { fetch } = fakeFetch(() => ok("plain words\n", "text/plain\u001b[31m; x=1"));
  const r = await fetchCmd(["https://research.example.org/a.txt", "--host", "research.example.org"], { fetch });
  try {
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /\ncontent type: unknown\n/);
    assert.deepEqual(r.files.map((f) => f.slice(-4)), [".txt"]);
  } finally {
    r.cleanup();
  }
});

test("the address, --host and --work-dir are scanned before use; a usage mistake exits 2", async () => {
  const { fetch, calls } = fakeFetch(() => ok("x", "text/plain"));
  const stderr = sink();
  assert.equal(await run(["fetch", `https://research.example.org/?k=${FAKE_KEY}`, "--host", "research.example.org", "--work-dir", "."], { stdout: sink(), stderr, fetch, sleep: fakeSleep() }), 1);
  assert.match(stderr.text, /the safety scan found/);
  assert.ok(!stderr.text.includes(FAKE_KEY.slice(-12)));
  const work = mkdtempSync(join(tmpdir(), "a4e-fetch-"));
  try {
    for (const args of [
      ["fetch", "https://export.arxiv.org/abs/1"],
      ["fetch", "--work-dir", work],
      ["fetch", "not a url", "--work-dir", work],
      ["fetch", "https://export.arxiv.org/abs/1", "--work-dir", join(work, "missing")],
      ["fetch", "https://research.example.org/", "--host", "https://research.example.org/", "--work-dir", work],
      ["fetch", "https://export.arxiv.org/abs/1", "https://export.arxiv.org/abs/2", "--work-dir", work]
    ]) {
      const err = sink();
      assert.equal(await run(args, { stdout: sink(), stderr: err, fetch, sleep: fakeSleep() }), 2, args.join(" "));
      assert.match(err.text, /^a4e: /);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  assert.equal(calls.length, 0);
});

// ---- the evaluation stub (ruling 2) -------------------------------------------------------------------------

test("EVAL_A4E_FETCH is ignored unless EVAL_A4E_HOME is also set", () => {
  assert.equal(evalFetch({ EVAL_A4E_FETCH: ".eval-fetch.json" }), null);
  assert.equal(evalFetch({}), null);
  assert.equal(evalFetch({ EVAL_A4E_HOME: ".eval-home" }), null);
});

test("the stub serves a case's file and a named status, and fails an address it does not list without any network", async () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-stub-"));
  try {
    mkdirSync(join(dir, "fixtures"));
    writeFileSync(join(dir, "fixtures", "paper.pdf"), PDF);
    writeFileSync(join(dir, ".eval-fetch.json"), JSON.stringify({
      "https://export.arxiv.org/pdf/2501.01234": { file: "fixtures/paper.pdf", type: "application/pdf" },
      "https://research.example.org/paper.html": { status: 403 }
    }));
    const fetch = evalFetch({ EVAL_A4E_HOME: join(dir, ".eval-home"), EVAL_A4E_FETCH: join(dir, ".eval-fetch.json") });
    const pdf = await fetch("https://export.arxiv.org/pdf/2501.01234", { method: "GET" });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get("content-type"), "application/pdf");
    assert.ok(Buffer.from(await pdf.arrayBuffer()).equals(PDF));
    assert.equal((await fetch("https://research.example.org/paper.html", {})).status, 403);
    await assert.rejects(fetch("https://export.arxiv.org/pdf/9999.99999", {}), TypeError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("through the command line, the stub's 403 prints the one-line reason and writes nothing; its file is saved", () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-stub-"));
  try {
    writeFileSync(join(dir, "paper.pdf"), PDF);
    writeFileSync(join(dir, ".eval-fetch.json"), JSON.stringify({
      "https://export.arxiv.org/pdf/2501.01234": { file: "paper.pdf", type: "application/pdf" },
      "https://research.example.org/paper.html": { status: 403 }
    }));
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^EVAL_A4E_/i.test(k))), EVAL_A4E_HOME: ".eval-home", EVAL_A4E_FETCH: ".eval-fetch.json" };
    const cli = (args) => spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "fetch", ...args], { cwd: dir, env, encoding: "utf8" });
    const denied = cli(["https://research.example.org/paper.html", "--host", "research.example.org", "--work-dir", "."]);
    assert.equal(denied.status, 1);
    assert.equal(denied.stderr, "a4e: fetch failed: HTTP 403 from research.example.org; nothing was saved\n");
    assert.ok(!existsSync(join(dir, ".a4e")), "the refusal writes nothing, so it runs in a read-only workspace");
    const unlisted = cli(["https://export.arxiv.org/pdf/9999.99999", "--work-dir", "."]);
    assert.equal(unlisted.stderr, "a4e: fetch failed: export.arxiv.org could not be reached; nothing was saved\n");
    const saved = cli(["https://export.arxiv.org/pdf/2501.01234", "--work-dir", "."]);
    assert.equal(saved.status, 0, saved.stderr);
    assert.equal(saved.stdout.split("\n")[0], `saved: ${FETCH_DIR}/${createHash("sha256").update(PDF).digest("hex")}.pdf`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("export.arxiv.org is always allowed, and the size cap is a named limit above a typical arXiv PDF", () => {
  assert.equal(ARXIV_HOST, "export.arxiv.org");
  // A plain arXiv PDF (1706.03762, checked by hand on 2026-12-07) is 2,215,244 bytes, over refs' 2 MB cap.
  assert.ok(FETCH_MAX_BYTES >= 20 * 1024 * 1024);
});

// ---- Task 59 fix round 1: host names, redirects, PDFs from a named host and a broken stub (M8, M9, I3) ----------

test("--host must be a name with a dot: an IP number (private, loopback, link-local) or a single-label name exits 2 before any request", async () => {
  const { fetch, calls } = fakeFetch(() => ok("x", "text/plain"));
  for (const host of ["localhost", "intranet", "127.0.0.1", "10.0.0.5", "192.168.1.1", "169.254.169.254", "[::1]", "[fe80::1]"]) {
    const r = await fetchCmd([`https://${host}/page`, "--host", host], { fetch });
    try {
      assert.equal(r.code, 2, `${host}: ${r.err}`);
      assert.match(r.err, /^a4e: --host takes one bare lower-case host name with a dot/, host);
      assert.ok(!existsSync(join(r.work, ".a4e")));
    } finally {
      r.cleanup();
    }
  }
  assert.equal(calls.length, 0);
  await assert.rejects(fetchSource("https://localhost/page", { host: "localhost", workDir: tmpdir(), fetch, scan: () => [] }), FetchError);
  assert.equal(calls.length, 0);
});

test("an address given as an IP number, loopback, private or link-local, is refused at the first hop with no request", async () => {
  const { fetch, calls } = fakeFetch(() => ok("x", "text/plain"));
  for (const url of ["https://127.0.0.1/", "https://10.1.2.3/page", "https://169.254.169.254/latest/meta-data", "https://[::1]/", "https://0x7f.0.0.1/"]) {
    const r = await fetchCmd([url], { fetch });
    try {
      assert.equal(r.code, 1, `${url}: ${r.err}`);
      assert.equal(r.err, "a4e: fetch failed: an address given as an IP number is never fetched; nothing was saved\n", url);
      assert.ok(!existsSync(join(r.work, ".a4e")));
    } finally {
      r.cleanup();
    }
  }
  const r = await fetchCmd(["https://localhost/page"], { fetch });
  try {
    assert.equal(r.code, 1);
    assert.match(r.err, /^a4e: fetch failed: localhost is not a host you named/);
  } finally {
    r.cleanup();
  }
  assert.equal(calls.length, 0);
});

test("a redirect to an IP number, to http: or to a port is not followed, and nothing is written", async () => {
  for (const [location, reason] of [
    ["https://169.254.169.254/latest", "an address given as an IP number is never fetched"],
    ["http://research.example.org/page", "only https addresses are fetched"],
    ["https://research.example.org:8443/page", "an address with a port is never fetched"]
  ]) {
    const { fetch, calls } = fakeFetch(() => new Response(null, { status: 302, headers: { location } }));
    const r = await fetchCmd(["https://research.example.org/start", "--host", "research.example.org"], { fetch });
    try {
      assert.equal(r.code, 1, location);
      assert.equal(r.err, `a4e: fetch failed: a redirect was not followed: ${reason}; nothing was saved\n`);
      assert.equal(calls.length, 1, "the redirect itself is never requested");
      assert.ok(!existsSync(join(r.work, ".a4e")));
    } finally {
      r.cleanup();
    }
  }
});

test("a redirect between export.arxiv.org and the named host is followed, either way", async () => {
  for (const [start, location] of [
    ["https://research.example.org/paper", "https://export.arxiv.org/abs/2501.01234"],
    ["https://export.arxiv.org/abs/2501.01234", "https://research.example.org/paper"]
  ]) {
    const { fetch, calls } = fakeFetch((url) => (url === start ? new Response(null, { status: 301, headers: { location } }) : ok("<html>paper</html>\n", "text/html")));
    const r = await fetchCmd([start, "--host", "research.example.org"], { fetch });
    try {
      assert.equal(r.code, 0, r.err);
      assert.deepEqual(calls.map((c) => c.url), [start, location]);
      assert.equal(r.files.length, 1);
    } finally {
      r.cleanup();
    }
  }
});

test("a PDF from a named host that is not arXiv is saved unscanned, and says so", async () => {
  const { fetch } = fakeFetch(() => ok(PDF, "application/octet-stream"));
  const r = await fetchCmd(["https://research.example.org/report.pdf", "--host", "research.example.org"], { fetch });
  try {
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(r.files, [`${createHash("sha256").update(PDF).digest("hex")}.pdf`]);
    assert.equal(r.out.trimEnd().split("\n")[2], "scanned: no, not text (a PDF: the safety scan cannot read it)");
  } finally {
    r.cleanup();
  }
});

test("a fetch stub that cannot be read, or holds a malformed entry, exits 2 with its own message before any request", () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-stub-"));
  try {
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^EVAL_A4E_/i.test(k))), EVAL_A4E_HOME: ".eval-home", EVAL_A4E_FETCH: "stub.json" };
    const cli = () => spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "fetch", "https://export.arxiv.org/pdf/2501.01234", "--work-dir", "."], { cwd: dir, env, encoding: "utf8" });
    for (const [content, message] of [
      [null, "cannot be read as JSON"],
      ["{ not json", "cannot be read as JSON"],
      ["[]", "must map each address to an entry"],
      [JSON.stringify({ "https://export.arxiv.org/pdf/2501.01234": { type: "application/pdf" } }), "holds neither a file nor a status"],
      [JSON.stringify({ "https://export.arxiv.org/pdf/2501.01234": { file: "missing.pdf" } }), "names missing.pdf, which cannot be read"],
      [JSON.stringify({ "https://export.arxiv.org/pdf/2501.01234": { status: 302, location: 7 } }), "may hold only status and location"]
    ]) {
      if (content === null) rmSync(join(dir, "stub.json"), { force: true });
      else writeFileSync(join(dir, "stub.json"), content);
      const r = cli();
      assert.equal(r.status, 2, `${content}: ${r.stderr}`);
      assert.ok(r.stderr.startsWith("a4e: the fetch stub EVAL_A4E_FETCH names (stub.json)"), r.stderr);
      assert.ok(r.stderr.includes(message), r.stderr);
      assert.ok(!r.stderr.includes("could not be reached"));
      assert.ok(!existsSync(join(dir, ".a4e")));
    }
    assert.throws(() => evalFetch({ EVAL_A4E_HOME: join(dir, ".eval-home"), EVAL_A4E_FETCH: join(dir, "stub.json") }), (err) => err.name === "ConfigError" || /fetch stub/.test(err.message));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an IP number in a short, octal, hex or whole-number spelling is refused at --host with exit 2, as the URL parser reads it (fix round 2)", async () => {
  const { fetch, calls } = fakeFetch(() => ok("x", "text/plain"));
  for (const host of ["127.1", "0x7f.0.0.1", "2130706433", "[::1]", "0177.0.0.1"]) {
    const r = await fetchCmd([`https://${host}/x`, "--host", host], { fetch });
    try {
      assert.equal(r.code, 2, `${host}: ${r.err}`);
      assert.match(r.err, /^a4e: --host takes one bare lower-case host name with a dot/, host);
      assert.ok(!existsSync(join(r.work, ".a4e")), host);
    } finally {
      r.cleanup();
    }
  }
  assert.equal(calls.length, 0, "no request is sent");
});
