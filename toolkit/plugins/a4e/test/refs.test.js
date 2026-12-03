// Task 31: the reference resolver (lib/refs.mjs) and `a4e refs`. No test touches the network: every request goes to an
// injected fake fetch that answers with real Response objects (stream bodies), waits go to a fake sleep, and the date
// comes from a fixed now. The status mapping and the metadata outcomes follow spec section 7.3.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseYaml } from "../checks/a4e-checks.mjs";
import {
  MAX_RESPONSE_BYTES, RETRY_WAITS_MS, SafetyError, TIMEOUT_MS, USER_AGENT, compareMetadata, resolveReferences
} from "../lib/refs.mjs";
import { HELP, run } from "../bin/a4e.mjs";

const HOSTS = ["api.crossref.org", "export.arxiv.org", "doi.org", "example.org"];
const NOW = () => new Date("2026-12-03T10:00:00Z");
const KEY = ["sk", "ant", "api03", "Zq7Lm2Vx9TpR4wYb8NcK1hGd5FsJ3aUe6OiXt0Bn"].join("-");

// A work folder holding evidence/references.yaml with `text`.
function workFolder(text) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-refs-"));
  mkdirSync(join(dir, "evidence"));
  writeFileSync(join(dir, "evidence", "references.yaml"), text);
  return { dir, file: join(dir, "evidence", "references.yaml"), cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

// One reference entry as YAML.
const entry = ({ key = "ref1", title = "Scaling Laws for Neural Language Models", year, kind = "doi", value = "10.1000/scaling.2020" } = {}) =>
  `- key: ${key}\n  title: ${JSON.stringify(title)}\n${year === undefined ? "" : `  year: ${year}\n`}  identifier:\n    kind: ${kind}\n    value: ${JSON.stringify(value)}\n  checked:\n    status: unchecked\n`;

// A fake fetch: `answer(url, init, n)` returns a Response (or a promise of one). Every call is recorded.
function fakeFetch(answer) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return answer(String(url), init, calls.length);
  };
  return { fetch, calls };
}

// A fake sleep: waits resolve at once and are recorded. The request timer (TIMEOUT_MS) never fires unless
// `timeouts` is true, when it fires at once.
function fakeSleep({ timeouts = false } = {}) {
  const waits = [];
  const sleep = (ms) => {
    waits.push(ms);
    if (ms === TIMEOUT_MS && !timeouts) return new Promise(() => {});
    return Promise.resolve();
  };
  return { sleep, waits };
}

const crossref = ({ title = ["Scaling Laws for Neural Language Models"], online, print, issued } = {}) => {
  const date = (y) => (y === undefined ? undefined : { "date-parts": [[y, 1, 1]] });
  const message = { DOI: "10.1000/scaling.2020", title, "published-online": date(online), "published-print": date(print), issued: date(issued) };
  return new Response(JSON.stringify({ status: "ok", "message-type": "work", message }), { status: 200, headers: { "content-type": "application/json" } });
};

const atom = (entries) => new Response(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title type="html">ArXiv Query: search_query=&amp;id_list=1706.03762</title>
  ${entries}
</feed>
`, { status: 200, headers: { "content-type": "application/atom+xml" } });

const arxivEntry = ({ title, published, updated }) => `<entry>
    <id>http://arxiv.org/abs/1706.03762v7</id>
    <updated>${updated}</updated>
    <published>${published}</published>
    <title>${title}</title>
  </entry>`;

const status = (code, headers = {}) => new Response(code >= 300 && code < 400 ? null : "x", { status: code, headers });

// Resolves one reference and returns its result, the fake fetch's calls and the sleep's waits.
async function resolveOne(text, answer, { timeouts = false, hosts = HOSTS } = {}) {
  const w = workFolder(text);
  const f = fakeFetch(answer);
  const s = fakeSleep({ timeouts });
  try {
    const results = await resolveReferences(w.dir, { fetch: f.fetch, hosts, now: NOW, sleep: s.sleep });
    return { results, result: results[0], calls: f.calls, waits: s.waits, written: parseYaml(readFileSync(w.file, "utf8")) };
  } finally {
    w.cleanup();
  }
}

// --- compareMetadata, spec section 7.3 --------------------------------------------------------------------------

test("a valid DOI with an unrelated title gives mismatch", async () => {
  const r = await resolveOne(entry({ title: "Deep Residual Learning for Image Recognition", year: 2016 }),
    () => crossref({ title: ["A Survey of Protein Structure Prediction Methods"], issued: 2016 }));
  assert.equal(r.result.status, "resolved");
  assert.equal(r.result.method, "crossref");
  assert.equal(r.result.metadata, "mismatch");
  assert.equal(r.written[0].checked.metadata, "mismatch");
});

test("an invented title on a real DOI gives mismatch", () => {
  assert.equal(compareMetadata({ title: "Quantum Transformers Solve Protein Folding", year: 2017 },
    { titles: ["Attention Is All You Need"], years: [2017] }), "mismatch");
});

test("a journal title with a subtitle the preprint lacks gives equivalent", () => {
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2020 },
    { titles: ["Scaling Laws for Neural Language Models: Evidence from Six Benchmarks"], years: [2020] }), "equivalent");
  // The other way round, and with Crossref's separate subtitle field (see the crossref test below).
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models: Evidence from Six Benchmarks", year: 2020 },
    { titles: ["Scaling Laws for Neural Language Models"], years: [2020] }), "equivalent");
});

test("online-first 2025 and issue 2026 gives equivalent", async () => {
  const r = await resolveOne(entry({ year: 2026 }), () => crossref({ online: 2025, print: 2026, issued: 2025 }));
  assert.equal(r.result.metadata, "equivalent");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2025 }, { titles: ["Scaling Laws for Neural Language Models"], years: [2025, 2026] }), "equivalent");
});

test("years 2019 and 2023 give mismatch", () => {
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2019 },
    { titles: ["Scaling Laws for Neural Language Models"], years: [2023] }), "mismatch");
});

test("the title Attention against a long different title gives uncertain, not equivalent", () => {
  assert.equal(compareMetadata({ title: "Attention", year: 2019 },
    { titles: ["Attention: Graph Networks for Molecular Property Prediction in Drug Discovery"], years: [2019] }), "uncertain");
  assert.equal(compareMetadata({ title: "Attention", year: 2019 },
    { titles: ["Graph Attention Networks for Molecular Property Prediction in Drug Discovery"], years: [2019] }), "uncertain");
});

test("a registry record with no year gives uncertain", async () => {
  const r = await resolveOne(entry({ year: 2020 }), () => crossref({}));
  assert.equal(r.result.status, "resolved");
  assert.equal(r.result.metadata, "uncertain");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2020 }, { titles: ["Scaling Laws for Neural Language Models"], years: [] }), "uncertain");
});

test("metadata edges: normalisation, a short main title, the reference's year missing, one date off by one, two dates in one year", () => {
  const same = { titles: ["Scaling Laws for Neural Language Models"], years: [2020] };
  assert.equal(compareMetadata({ title: "SCALING laws, for neural language-models!", year: 2020 }, { titles: ["Scaling Laws for Neural Languagemodels"], years: [2020] }), "equivalent", "case and punctuation");
  assert.equal(compareMetadata({ title: "Über Café Résumé Learning", year: 2020 }, { titles: ["Uber Cafe Resume Learning"], years: [2020] }), "equivalent", "diacritics");
  assert.equal(compareMetadata({ title: "Ｓｃａｌｉｎｇ Laws for Neural Language Models", year: 2020 }, same), "equivalent", "NFKC");
  assert.equal(compareMetadata({ title: "Deep Nets", year: 2020 }, { titles: ["Deep Nets: A Study"], years: [2020] }), "uncertain", "a main title under four words is never equivalent");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models" }, same), "uncertain", "the reference has no year");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2021 }, same), "uncertain", "one registry date, off by one");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2021 }, { titles: same.titles, years: [2020, 2020] }), "equivalent",
    "two registry dates (online and print, or two versions) allow a difference of one, as the spec says");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2022 }, { titles: same.titles, years: [2020, 2020] }), "mismatch");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2020 }, { titles: [], years: [2020] }), "uncertain", "no registry title");
  assert.equal(compareMetadata({ title: "Neural Language Models Scaling Study", year: 2020 }, same), "uncertain", "shares most words but is not the same title");
});

// --- requests ---------------------------------------------------------------------------------------------------

test("429 twice then 200 resolves after retries", async () => {
  const r = await resolveOne(entry({ year: 2020 }), (url, init, n) => (n <= 2 ? status(429) : crossref({ issued: 2020 })));
  assert.equal(r.result.status, "resolved");
  assert.equal(r.result.metadata, "equivalent");
  assert.equal(r.calls.length, 3);
  assert.deepEqual(r.waits.filter((ms) => ms !== TIMEOUT_MS), RETRY_WAITS_MS);
  assert.deepEqual(RETRY_WAITS_MS, [1000, 2000]);
});

test("429 three times is inaccessible, not not-found", async () => {
  const r = await resolveOne(entry({ year: 2020 }), () => status(429));
  assert.equal(r.result.status, "inaccessible");
  assert.equal(r.calls.length, 3, "two retries");
  assert.equal(r.result.detail, "HTTP 429, after 3 attempts");
  assert.equal(r.written[0].checked.status, "inaccessible");
});

test("404 is not-found", async () => {
  const r = await resolveOne(entry(), () => status(404));
  assert.equal(r.result.status, "not-found");
  assert.equal(r.calls.length, 1, "a 404 is not retried");
  const gone = await resolveOne(entry({ kind: "url", value: "https://example.org/paper" }), () => status(410));
  assert.equal(gone.result.status, "not-found");
});

test("a site that rejects HEAD is handled because GET is used", async () => {
  const r = await resolveOne(entry({ kind: "url", value: "https://example.org/paper" }),
    (url, init) => ((init.method ?? "GET") === "HEAD" ? status(405) : new Response("<html>a paper</html>", { status: 200 })));
  assert.equal(r.result.status, "resolved");
  assert.equal(r.result.method, "http-get");
  assert.deepEqual(r.calls.map((c) => c.init.method), ["GET"]);
});

test("a host not on the list is unchecked and never fetched", async () => {
  const r = await resolveOne(entry({ kind: "url", value: "https://elsewhere.example/paper" }), () => assert.fail("fetched"));
  assert.equal(r.result.status, "unchecked");
  assert.equal(r.result.detail, "elsewhere.example is not in reference_hosts");
  assert.equal(r.calls.length, 0);
  // Exact host names only: no suffix or substring match.
  for (const value of ["https://sub.example.org/x", "https://example.org.evil.test/x", "https://xexample.org/x"]) {
    assert.equal((await resolveOne(entry({ kind: "url", value }), () => assert.fail("fetched"))).calls.length, 0, value);
  }
  // A registry host is checked like any other: a deployment that leaves it out gets unchecked.
  const noRegistry = await resolveOne(entry(), () => assert.fail("fetched"), { hosts: ["doi.org"] });
  assert.equal(noRegistry.result.status, "unchecked");
  assert.equal(noRegistry.result.detail, "api.crossref.org is not in reference_hosts");
});

test("an address with credentials, a port, an IP number or another scheme is unchecked and never fetched", async () => {
  for (const [value, detail] of [
    ["https://reader@example.org/x", "an address with a user name or password is never fetched"],
    ["https://example.org:8443/x", "an address with a port is never fetched"],
    ["https://127.0.0.1/x", "an address given as an IP number is never fetched"],
    ["https://[::1]/x", "an address given as an IP number is never fetched"]
  ]) {
    const r = await resolveOne(entry({ kind: "url", value }), () => assert.fail("fetched"), { hosts: [...HOSTS, "127.0.0.1", "[::1]"] });
    assert.equal(r.result.status, "unchecked", value);
    assert.equal(r.result.detail, detail, value);
    assert.equal(r.calls.length, 0, value);
  }
  // A user name and password in the address is already a safety scan hit: refused before anything is sent.
  await assert.rejects(resolveOne(entry({ kind: "url", value: "https://user:pass@example.org/x" }), () => assert.fail("fetched")), SafetyError);
});

test("a redirect to a host off the list is unchecked and the second host is never fetched", async () => {
  const r = await resolveOne(entry({ kind: "url", value: "https://doi.org/10.1000/x" }),
    (url) => (url.startsWith("https://doi.org/") ? status(302, { location: "https://publisher.example/article/1" }) : assert.fail(`fetched ${url}`)));
  assert.equal(r.result.status, "unchecked");
  assert.equal(r.result.detail, "redirect to publisher.example outside reference_hosts");
  assert.deepEqual(r.calls.map((c) => c.url), ["https://doi.org/10.1000/x"]);
  assert.equal(r.calls[0].init.redirect, "manual");
});

test("redirects: a relative Location is resolved, a non-https one is refused, more than three is inaccessible", async () => {
  const relative = await resolveOne(entry({ kind: "url", value: "https://example.org/a" }),
    (url) => (url === "https://example.org/a" ? status(301, { location: "/b?x=1" }) : new Response("ok", { status: 200 })));
  assert.equal(relative.result.status, "resolved");
  assert.deepEqual(relative.calls.map((c) => c.url), ["https://example.org/a", "https://example.org/b?x=1"]);

  const plain = await resolveOne(entry({ kind: "url", value: "https://example.org/a" }), () => status(302, { location: "http://example.org/b" }));
  assert.equal(plain.result.status, "unchecked");
  assert.equal(plain.result.detail, "redirect refused: only https addresses are fetched");
  assert.equal(plain.calls.length, 1);

  const loop = await resolveOne(entry({ kind: "url", value: "https://example.org/0" }), (url, init, n) => status(307, { location: `/${n}` }));
  assert.equal(loop.result.status, "inaccessible");
  assert.equal(loop.result.detail, "more than 3 redirects");
  assert.equal(loop.calls.length, 4, "the first request and three redirects");

  const nowhere = await resolveOne(entry({ kind: "url", value: "https://example.org/a" }), () => status(302));
  assert.equal(nowhere.result.status, "inaccessible");
});

test("a 3 MB response is inaccessible", async () => {
  const chunk = new Uint8Array(64 * 1024).fill(97);
  let sent = 0;
  let cancelled = false;
  const big = () => new Response(new ReadableStream({
    pull(controller) {
      sent += chunk.length;
      controller.enqueue(chunk);
      if (sent >= 3 * 1024 * 1024) controller.close();
    },
    cancel() {
      cancelled = true;
    }
  }), { status: 200, headers: { "content-length": "120" } });
  const r = await resolveOne(entry({ kind: "url", value: "https://example.org/big" }), big);
  assert.equal(r.result.status, "inaccessible");
  assert.equal(r.result.detail, "the response is over 2 MB");
  assert.equal(r.calls.length, 1, "not retried");
  assert.ok(sent <= MAX_RESPONSE_BYTES + 2 * chunk.length, `reading stopped near the limit (${sent} bytes)`);
  assert.ok(cancelled, "the body was cancelled");
});

test("no request carries an authorization or cookie header", async () => {
  const text = entry({ key: "a" }) + entry({ key: "b", kind: "arxiv", value: "1706.03762" }) + entry({ key: "c", kind: "url", value: "https://doi.org/10.1000/x" });
  const r = await resolveOne(text, (url) => (url.startsWith("https://api.crossref.org/") ? crossref({ issued: 2020 })
    : url.startsWith("https://export.arxiv.org/") ? atom(arxivEntry({ title: "Attention Is All You Need", published: "2017-06-12T17:57:34Z", updated: "2023-08-02T00:41:18Z" }))
      : url.startsWith("https://doi.org/") ? status(302, { location: "https://example.org/landing" }) : new Response("ok", { status: 200 })));
  assert.equal(r.calls.length, 4);
  for (const { init } of r.calls) {
    const headers = new Headers(init.headers);
    assert.ok(!headers.has("authorization") && !headers.has("cookie") && !headers.has("proxy-authorization"));
    assert.deepEqual([...headers.keys()].sort(), ["accept", "user-agent"]);
    assert.equal(headers.get("user-agent"), USER_AGENT);
    assert.equal(USER_AGENT, "a4e-reference-check");
    assert.equal(init.redirect, "manual");
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "omit");
  }
});

test("a timeout after retries is inaccessible", async () => {
  const hang = (url, init) => new Promise((resolve, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  const r = await resolveOne(entry(), hang, { timeouts: true });
  assert.equal(r.result.status, "inaccessible");
  assert.equal(r.result.detail, "no answer within 10 seconds, after 3 attempts");
  assert.equal(r.calls.length, 3);
  assert.ok(r.calls.every((c) => c.init.signal.aborted), "each request was aborted");
  assert.deepEqual(r.waits, [TIMEOUT_MS, 1000, TIMEOUT_MS, 2000, TIMEOUT_MS]);
  assert.equal(TIMEOUT_MS, 10_000);
  // A body that stalls after the headers times out too.
  const stall = await resolveOne(entry(), () => new Response(new ReadableStream({ pull() {
    return new Promise(() => {});
  } }), { status: 200 }), { timeouts: true });
  assert.equal(stall.result.status, "inaccessible");
});

test("a reference containing a secret is never sent", async () => {
  const w = workFolder(entry({ key: "a" }) + entry({ key: "b", title: `Leaked ${KEY}` }));
  const f = fakeFetch(() => assert.fail("fetched"));
  try {
    const before = readFileSync(w.file);
    await assert.rejects(resolveReferences(w.dir, { fetch: f.fetch, hosts: HOSTS, now: NOW, sleep: fakeSleep().sleep }), (err) => {
      assert.ok(err instanceof SafetyError);
      assert.ok(!err.message.includes(KEY) && !err.message.includes("Leaked"), "kind and location only");
      assert.match(err.message, /secret/);
      assert.deepEqual(err.hits.map(({ kind, where }) => ({ kind, where })), [{ kind: "secret", where: "evidence/references.yaml line 9" }]);
      return true;
    });
    assert.equal(f.calls.length, 0, "nothing was sent, not even for the clean first entry");
    assert.ok(readFileSync(w.file).equals(before), "the file is unchanged");
  } finally {
    w.cleanup();
  }
});

test("a secret written with YAML escapes is found in the parsed value and never sent", async () => {
  const escaped = [...KEY].map((c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, "0")}`).join("");
  const w = workFolder(`- key: a\n  title: "${escaped}"\n  identifier:\n    kind: doi\n    value: "10.1000/x"\n  checked:\n    status: unchecked\n`);
  const f = fakeFetch(() => assert.fail("fetched"));
  try {
    await assert.rejects(resolveReferences(w.dir, { fetch: f.fetch, hosts: HOSTS, now: NOW, sleep: fakeSleep().sleep }), (err) => {
      assert.ok(err instanceof SafetyError);
      assert.deepEqual(err.hits.map(({ kind, where }) => ({ kind, where })), [{ kind: "secret", where: "reference 1 (title)" }]);
      return true;
    });
    assert.equal(f.calls.length, 0);
  } finally {
    w.cleanup();
  }
});

// --- identifiers in URLs ----------------------------------------------------------------------------------------

test("a DOI and an arXiv id are encoded: no path traversal, no extra query parameter", async () => {
  const doi = await resolveOne(entry({ value: "10.1000/a;b/(c):d" }), () => crossref({ issued: 2020 }));
  const url = new URL(doi.calls[0].url);
  assert.equal(url.hostname, "api.crossref.org");
  assert.equal(url.pathname, "/works/10.1000/a%3Bb/(c)%3Ad", "each part encoded, the slashes kept as /works/<doi> writes them");
  assert.equal(url.search, "");
  for (const value of ["10.1000/../../admin", "10.1000/./x", "10.1000//x", "10.1000/x/"]) {
    const r = await resolveOne(entry({ value }), () => assert.fail("fetched"));
    assert.equal(r.result.status, "unchecked", value);
    assert.equal(r.result.detail, "the DOI has an empty, . or .. part, which this check does not send", value);
    assert.equal(r.calls.length, 0, value);
  }
  for (const value of ["10.1000/x?rows=1000", "10.1000/x#y", "10.1000/x y", "10.1000/x%2F..", "10.1000/x&a=b"]) {
    const r = await resolveOne(entry({ value }), () => assert.fail("fetched"));
    assert.equal(r.result.status, "unchecked", value);
    assert.equal(r.result.detail, "the DOI holds characters this check does not send", value);
    assert.equal(r.calls.length, 0, value);
  }
  const old = await resolveOne(entry({ kind: "arxiv", value: "hep-th/9901001" }), () => atom(""));
  const query = new URL(old.calls[0].url);
  assert.equal(query.origin + query.pathname, "https://export.arxiv.org/api/query");
  assert.deepEqual([...query.searchParams.entries()], [["id_list", "hep-th/9901001"]]);
  const bad = await resolveOne(entry({ kind: "arxiv", value: "1706.03762&max_results=1000" }), () => assert.fail("fetched"));
  assert.equal(bad.result.status, "unchecked");
  assert.equal(bad.calls.length, 0);
});

test("arXiv: a known id gives metadata, an empty feed is not-found, an error entry is not-found, a page that is not a feed is inaccessible", async () => {
  const known = await resolveOne(entry({ kind: "arxiv", value: "1706.03762", title: "Attention Is All You Need", year: 2018 }),
    () => atom(arxivEntry({ title: "Attention Is All\n      You Need", published: "2017-06-12T17:57:34Z", updated: "2018-12-06T08:00:00Z" })));
  assert.equal(known.result.status, "resolved");
  assert.equal(known.result.method, "arxiv-api");
  assert.equal(known.result.metadata, "equivalent");
  const empty = await resolveOne(entry({ kind: "arxiv", value: "2401.99999" }), () => atom(""));
  assert.equal(empty.result.status, "not-found");
  const error = await resolveOne(entry({ kind: "arxiv", value: "2401.99999" }),
    () => atom("<entry><id>http://arxiv.org/api/errors#incorrect_id_format_for_2401.99999</id><title>Error</title></entry>"));
  assert.equal(error.result.status, "not-found");
  const page = await resolveOne(entry({ kind: "arxiv", value: "2401.99999" }), () => new Response("<html>maintenance</html>", { status: 200 }));
  assert.equal(page.result.status, "inaccessible");
});

test("an unreadable registry answer is inaccessible, not not-found; other statuses are inaccessible", async () => {
  const garbled = await resolveOne(entry(), () => new Response("{not json", { status: 200 }));
  assert.equal(garbled.result.status, "inaccessible");
  assert.equal(garbled.result.detail, "the registry's answer could not be read");
  for (const code of [400, 401, 403, 405, 451, 500, 503]) {
    assert.equal((await resolveOne(entry(), () => status(code))).result.status, "inaccessible", String(code));
  }
});

test("a registry title is scanned and shortened before it is written; a mismatch names it", async () => {
  const long = `${"Protein ".repeat(60)}Folding`;
  const r = await resolveOne(entry({ year: 2020 }), () => crossref({ title: [long], issued: 2020 }));
  assert.equal(r.result.metadata, "mismatch");
  assert.ok(r.result.detail.startsWith('the registry gives "Protein Protein'));
  assert.ok(r.result.detail.length < 260, r.result.detail.length);
  assert.equal(r.written[0].checked.detail, r.result.detail);
  const leaked = await resolveOne(entry({ year: 2020 }), () => crossref({ title: [`Totally different ${KEY}`], issued: 2020 }));
  assert.equal(leaked.result.metadata, "mismatch");
  assert.ok(!leaked.result.detail.includes(KEY));
  assert.equal(leaked.result.detail, "the registry gives a title the safety scan withheld (secret), 2020");
  const control = await resolveOne(entry({ year: 2020 }), () => crossref({ title: ["Other\u001b[31m words\nhere"], issued: 2020 }));
  assert.equal(control.result.detail, 'the registry gives "Other [31m words here", 2020');
});

// --- references.yaml --------------------------------------------------------------------------------------------

test("checked is written into references.yaml; other fields, comments and order are untouched; an unchanged result is not rewritten", async () => {
  const text = `# references for the note\n${entry({ key: "zeta", year: 2020 })}${entry({ key: "alpha", kind: "url", value: "https://example.org/x" }).replace("  title:", "  authors: [\"Ada Lovelace\"]\n  title:")}`;
  const w = workFolder(text);
  const answer = (url) => (url.startsWith("https://api.crossref.org/") ? crossref({ issued: 2020 }) : new Response("ok", { status: 200 }));
  try {
    const results = await resolveReferences(w.dir, { fetch: fakeFetch(answer).fetch, hosts: HOSTS, now: NOW, sleep: fakeSleep().sleep });
    assert.deepEqual(results, [
      { key: "zeta", status: "resolved", method: "crossref", metadata: "equivalent" },
      { key: "alpha", status: "resolved", method: "http-get" }
    ]);
    const written = readFileSync(w.file, "utf8");
    assert.ok(written.startsWith("# references for the note\n"), "the comment is kept");
    const data = parseYaml(written);
    assert.deepEqual(data.map((e) => e.key), ["zeta", "alpha"]);
    assert.deepEqual(data[0].checked, { status: "resolved", method: "crossref", date: "2026-12-03", metadata: "equivalent" });
    assert.deepEqual(data[1].checked, { status: "resolved", method: "http-get", date: "2026-12-03" });
    assert.deepEqual(data[1].authors, ["Ada Lovelace"]);
    assert.deepEqual(data.map(({ checked, ...rest }) => rest), parseYaml(text).map(({ checked, ...rest }) => rest), "every other field is unchanged");
    assert.deepEqual(readdirSync(join(w.dir, "evidence")), ["references.yaml"], "no temporary file is left");

    // Same results on the same day: the file is not rewritten.
    writeFileSync(w.file, written);
    const rewritten = statSync(w.file).mtimeMs;
    await new Promise((r) => setTimeout(r, 20));
    await resolveReferences(w.dir, { fetch: fakeFetch(answer).fetch, hosts: HOSTS, now: NOW, sleep: fakeSleep().sleep });
    assert.equal(statSync(w.file).mtimeMs, rewritten, "not rewritten");
    // A later day is a new check: the date changes, so the file is rewritten.
    await resolveReferences(w.dir, { fetch: fakeFetch(answer).fetch, hosts: HOSTS, now: () => new Date("2026-12-04T10:00:00Z"), sleep: fakeSleep().sleep });
    assert.equal(parseYaml(readFileSync(w.file, "utf8"))[0].checked.date, "2026-12-04");
  } finally {
    w.cleanup();
  }
});

test("a references.yaml that is missing, not YAML or against the schema is refused before any request", async () => {
  const f = fakeFetch(() => assert.fail("fetched"));
  const options = { fetch: f.fetch, hosts: HOSTS, now: NOW, sleep: fakeSleep().sleep };
  const empty = mkdtempSync(join(tmpdir(), "a4e-refs-"));
  try {
    await assert.rejects(resolveReferences(empty, options), /no evidence\/references\.yaml/);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
  for (const [text, pattern] of [["- key: [unclosed\n", /not valid YAML/], ["- key: a\n  title: x\n", /references schema/]]) {
    const w = workFolder(text);
    try {
      await assert.rejects(resolveReferences(w.dir, options), pattern);
    } finally {
      w.cleanup();
    }
  }
  assert.equal(f.calls.length, 0);
});

// --- the command ------------------------------------------------------------------------------------------------

const capture = () => {
  let text = "";
  return { write: (s) => { text += s; }, get text() { return text; } };
};

test("a4e refs prints one line per reference, records the results and passes the deployment's hosts", async () => {
  const w = workFolder(entry({ key: "kaplan2020", year: 2020 }) + entry({ key: "site", kind: "url", value: "https://elsewhere.example/x" }));
  const f = fakeFetch(() => crossref({ issued: 2020 }));
  const stdout = capture();
  const stderr = capture();
  try {
    const code = await run(["refs", w.dir], { stdout, stderr, fetch: f.fetch, sleep: fakeSleep().sleep, now: NOW });
    assert.equal(code, 0, stderr.text);
    assert.equal(stdout.text, [
      "kaplan2020: resolved (crossref), metadata equivalent",
      "site: unchecked (http-get): elsewhere.example is not in reference_hosts",
      "results recorded in evidence/references.yaml",
      ""
    ].join("\n"));
    assert.deepEqual(f.calls.map((c) => new URL(c.url).hostname), ["api.crossref.org"]);
    assert.ok(HELP.includes("a4e refs <dir>"));
  } finally {
    w.cleanup();
  }
});

test("a4e refs: a secret is a refusal (exit 1, kind and location only); a missing folder is exit 2", async () => {
  const w = workFolder(entry({ title: `Leaked ${KEY}` }));
  const f = fakeFetch(() => assert.fail("fetched"));
  try {
    const stdout = capture();
    const stderr = capture();
    assert.equal(await run(["refs", w.dir], { stdout, stderr, fetch: f.fetch, sleep: fakeSleep().sleep, now: NOW }), 1);
    assert.ok(!stderr.text.includes(KEY) && !stderr.text.includes("Leaked"));
    assert.match(stderr.text, /evidence\/references\.yaml line 2: secret/);
    assert.equal(stdout.text, "");
    assert.equal(f.calls.length, 0);
    const usage = capture();
    assert.equal(await run(["refs", join(w.dir, "nope")], { stdout: capture(), stderr: usage, fetch: f.fetch }), 2);
    assert.match(usage.text, /is not a folder/);
  } finally {
    w.cleanup();
  }
});

// The real wait (no injected sleep): the request timer is released when the request ends, so a process that checks
// references exits at once instead of waiting out the 10 second timeout. Run in a child process, which would stay
// alive while a timer is pending.
test("without an injected sleep, the request timer is released and the process exits at once", async () => {
  const w = workFolder(entry({ year: 2020 }));
  try {
    const script = `
      import { resolveReferences } from ${JSON.stringify(new URL("../lib/refs.mjs", import.meta.url).href)};
      const fetch = async () => new Response(JSON.stringify({ message: { title: ["Scaling Laws for Neural Language Models"], issued: { "date-parts": [[2020]] } } }), { status: 200 });
      const [r] = await resolveReferences(${JSON.stringify(w.dir)}, { fetch, hosts: ["api.crossref.org"] });
      console.log(r.status, r.metadata);
    `;
    const started = Date.now();
    const { spawnSync } = await import("node:child_process");
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", timeout: 30_000 });
    assert.equal(child.status, 0, child.stderr);
    assert.equal(child.stdout.trim(), "resolved equivalent");
    assert.ok(Date.now() - started < 5000, `exited after ${Date.now() - started} ms`);
  } finally {
    w.cleanup();
  }
});
