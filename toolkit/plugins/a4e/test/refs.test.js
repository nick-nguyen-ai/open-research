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
  MAX_RESPONSE_BYTES, RETRY_WAITS_MS, RefsError, SafetyError, TIMEOUT_MS, USER_AGENT, checkReferenceHosts, cleanRegistryTitle, compareMetadata,
  resolveReferences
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

test("metadata edges: normalisation, a short main title, the reference's year missing, the year span (fix round 1 ruling B)", () => {
  const same = { titles: ["Scaling Laws for Neural Language Models"], years: [2020] };
  assert.equal(compareMetadata({ title: "SCALING laws, for neural language-models!", year: 2020 }, { titles: ["Scaling Laws for Neural Language Models"], years: [2020] }), "equivalent", "case and punctuation");
  assert.equal(compareMetadata({ title: "Über Café Résumé Learning", year: 2020 }, { titles: ["Uber Cafe Resume Learning"], years: [2020] }), "equivalent", "diacritics");
  assert.equal(compareMetadata({ title: "Ｓｃａｌｉｎｇ Laws for Neural Language Models", year: 2020 }, same), "equivalent", "NFKC");
  assert.equal(compareMetadata({ title: "Deep Nets", year: 2020 }, { titles: ["Deep Nets: A Study"], years: [2020] }), "uncertain", "a main title under four words is never equivalent");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models" }, same), "uncertain", "the reference has no year");
  assert.equal(compareMetadata({ title: "Scaling Laws for Neural Language Models", year: 2021 }, same), "uncertain", "one registry date, off by one");
  // Ruling B: equal to a registry year, or inside the span of two or more, is equivalent; within one year of the
  // nearest registry year is uncertain; further is mismatch.
  const year = (y, years) => compareMetadata({ title: "Scaling Laws for Neural Language Models", year: y }, { titles: same.titles, years });
  assert.equal(year(2021, [2020, 2020]), "uncertain", "two dates in one year do not widen the span");
  assert.equal(year(2022, [2020, 2020]), "mismatch");
  assert.equal(year(2024, [2025, 2026]), "uncertain", "one year before the span");
  assert.equal(year(2027, [2025, 2026]), "uncertain", "one year after the span");
  assert.equal(year(2023, [2025, 2026]), "mismatch");
  assert.equal(year(2026, [2024, 2027]), "equivalent", "inside the span");
  assert.equal(year(2025, [2024, 2027]), "equivalent");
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
  // A DOI is not-found only when Crossref and DataCite both answer 404 (fix round 1, ruling A).
  const r = await resolveOne(entry(), () => status(404), { hosts: [...HOSTS, "api.datacite.org"] });
  assert.equal(r.result.status, "not-found");
  assert.equal(r.calls.length, 2, "a 404 is not retried; DataCite is asked once");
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
    const r = await resolveOne(entry({ kind: "url", value }), () => assert.fail("fetched"), { hosts: HOSTS });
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
      "2 references: 1 resolved, 0 not-found, 0 inaccessible, 1 unchecked; metadata: 1 equivalent, 0 mismatch, 0 uncertain; not-found and mismatch fail check C-S5",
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

// --- fix round 1 ------------------------------------------------------------------------------------------------

test("a registry title with HTML, JATS or MathML markup and entities is compared and shown as text", async () => {
  const r = await resolveOne(entry({ title: "In vivo CRISPR screening", year: 2020 }), () => crossref({ title: ["<i>In vivo</i> <i>CRISPR</i> screening"], issued: 2020 }));
  assert.equal(r.result.metadata, "equivalent");
  for (const [ours, theirs] of [
    ["In vivo CRISPR screening of Treg cells", "<jats:italic>In vivo</jats:italic> CRISPR screening of T<jats:sub>reg</jats:sub> cells"],
    ["Learning x2 squared fast", "Learning <mml:math><mml:msup><mml:mi>x</mml:mi><mml:mn>2</mml:mn></mml:msup></mml:math> squared fast"],
    ["Cats & Dogs in Images", "Cats &amp; Dogs in Images"],
    ["Cats & Dogs in Images", "Cats &#38; Dogs &#x49;n Images"],
    ["Nested bold italic words here", "<b><i>Nested</b> bold</i> <scp>italic</scp> words here"],
    ["Bounds when a<b holds", "Bounds when a<b holds"]
  ]) {
    assert.equal(compareMetadata({ title: ours, year: 2020 }, { titles: [cleanRegistryTitle(theirs)], years: [2020] }), "equivalent", theirs);
  }
  assert.equal(cleanRegistryTitle("Bounds when a<b holds"), "Bounds when a<b holds", "a < in a real title stays");
  assert.equal(cleanRegistryTitle("An <i>unclosed tag"), "An unclosed tag");
  assert.equal(cleanRegistryTitle("A dangling <i"), "A dangling <i");
  const shown = await resolveOne(entry({ title: "Something else entirely", year: 2020 }), () => crossref({ title: ["<i>In vivo</i> CRISPR &amp; more"], issued: 2020 }));
  assert.equal(shown.result.metadata, "mismatch");
  assert.equal(shown.result.detail, 'the registry gives "In vivo CRISPR & more", 2020', "no raw tags or entities in detail");
});

test("stripping markup is linear on a long hostile title", () => {
  for (const hostile of ["<".repeat(200_000), "<a ".repeat(100_000), `<${"a".repeat(300_000)}`, "<i>".repeat(100_000), "&#".repeat(150_000)]) {
    const started = Date.now();
    cleanRegistryTitle(hostile);
    assert.ok(Date.now() - started < 1000, `${hostile.slice(0, 6)}... took ${Date.now() - started} ms`);
  }
});

test("a secret that straddles the shortening point of a registry title or a redirect host is still withheld", async () => {
  const title = `${"Word ".repeat(37)}xx ${KEY} tail`; // the key starts before character 200 and ends after it
  assert.ok(title.indexOf(KEY) < 200 && title.indexOf(KEY) + KEY.length > 200);
  const r = await resolveOne(entry({ year: 2020 }), () => crossref({ title: [title], issued: 2020 }));
  assert.equal(r.result.detail, "the registry gives a title the safety scan withheld (secret), 2020");
  assert.ok(!JSON.stringify(r.written).includes(KEY.slice(0, 20)));
  const host = `${"a".repeat(60)}.${KEY.toLowerCase()}.example`;
  const redirect = await resolveOne(entry({ kind: "url", value: "https://example.org/a" }), () => status(302, { location: `https://${host}/x` }));
  assert.equal(redirect.result.status, "unchecked");
  assert.match(redirect.result.detail, /^redirect to a host the safety scan withheld \(.+\) outside reference_hosts$/);
});

test("Crossref 404 then DataCite 200 resolves with method datacite", async () => {
  const datacite = { data: { id: "10.5281/zenodo.123", type: "dois", attributes: { titles: [{ title: "A Dataset of Things" }], publicationYear: 2021 } } };
  const r = await resolveOne(entry({ title: "A Dataset of Things", year: 2021, value: "10.5281/zenodo.123" }), (url) => (url.startsWith("https://api.crossref.org/") ? status(404)
    : url === "https://api.datacite.org/dois/10.5281/zenodo.123" ? new Response(JSON.stringify(datacite), { status: 200 }) : assert.fail(url)), { hosts: [...HOSTS, "api.datacite.org"] });
  assert.deepEqual(r.result, { key: "ref1", status: "resolved", method: "datacite", metadata: "equivalent" });
  assert.equal(r.written[0].checked.method, "datacite");
});

test("Crossref and DataCite both 404 is not-found", async () => {
  const r = await resolveOne(entry({ value: "10.5281/zenodo.123" }), () => status(404), { hosts: [...HOSTS, "api.datacite.org"] });
  assert.equal(r.result.status, "not-found");
  assert.equal(r.result.method, "datacite");
  assert.equal(r.result.detail, "neither Crossref nor DataCite has a record of this DOI");
  assert.equal(r.calls.length, 2);
});

test("Crossref 404 with DataCite unlisted is unchecked and DataCite is never fetched", async () => {
  const r = await resolveOne(entry({ value: "10.48550/arXiv.1706.03762" }), () => status(404));
  assert.equal(r.result.status, "unchecked");
  assert.equal(r.result.method, "crossref");
  assert.equal(r.result.detail, "Crossref has no record of this DOI, and api.datacite.org is not in reference_hosts");
  assert.deepEqual(r.calls.map((c) => new URL(c.url).hostname), ["api.crossref.org"]);
});

test("Crossref 404 then DataCite 429 three times is inaccessible", async () => {
  const r = await resolveOne(entry({ value: "10.5281/zenodo.123" }), (url) => (url.startsWith("https://api.crossref.org/") ? status(404) : status(429)), { hosts: [...HOSTS, "api.datacite.org"] });
  assert.equal(r.result.status, "inaccessible");
  assert.equal(r.result.method, "datacite");
  assert.equal(r.calls.length, 4);
  const garbled = await resolveOne(entry({ value: "10.5281/zenodo.123" }), (url) => (url.startsWith("https://api.crossref.org/") ? status(404) : new Response("<html>", { status: 200 })), { hosts: [...HOSTS, "api.datacite.org"] });
  assert.equal(garbled.result.status, "inaccessible");
});

test("the default reference_hosts list includes api.datacite.org", () => {
  const d = JSON.parse(readFileSync(new URL("../deployment.json", import.meta.url), "utf8"));
  assert.ok(d.reference_hosts.includes("api.datacite.org"));
});

test("the word-share threshold: exactly half of the shorter title's words is not a mismatch, just under half is", () => {
  // Shorter title: 4 distinct words, 2 shared (exactly half).
  assert.equal(compareMetadata({ title: "alpha beta gamma delta", year: 2020 }, { titles: ["alpha beta omega sigma tau"], years: [2020] }), "uncertain");
  // Shorter title: 5 distinct words, 2 shared (under half).
  assert.equal(compareMetadata({ title: "alpha beta gamma delta epsilon", year: 2020 }, { titles: ["alpha beta omega sigma tau upsilon"], years: [2020] }), "mismatch");
});

test("normalisation: hyphens and dashes are spaces, and sharp s folds to ss", () => {
  const same = (a, b) => compareMetadata({ title: a, year: 2020 }, { titles: [b], years: [2020] });
  assert.equal(same("Scaling Language-Models for Search", "Scaling Language Models for Search"), "equivalent");
  assert.equal(same("Scaling Language\u2013Models for Search", "Scaling Language Models for Search"), "equivalent");
  assert.equal(same("Die Straße der Modelle", "Die Strasse der Modelle"), "equivalent");
  assert.equal(same("DIE STRASSE DER MODELLE", "Die Straße der Modelle"), "equivalent");
});

test("a byte order mark is accepted; YAML anchors and aliases are refused before any request", async () => {
  const bom = await resolveOne(String.fromCharCode(0xfeff) + entry({ year: 2020 }), () => crossref({ issued: 2020 }));
  assert.equal(bom.result.status, "resolved");
  const f = fakeFetch(() => assert.fail("fetched"));
  for (const text of [
    `${entry({ key: "a" })}- key: b\n  title: x\n  identifier: &id\n    kind: doi\n    value: "10.1000/y"\n  checked:\n    status: unchecked\n- key: c\n  title: y\n  identifier: *id\n  checked:\n    status: unchecked\n`,
    `- &first\n  key: a\n  title: x\n  identifier:\n    kind: doi\n    value: "10.1000/y"\n  checked:\n    status: unchecked\n`
  ]) {
    const w = workFolder(text);
    try {
      await assert.rejects(resolveReferences(w.dir, { fetch: f.fetch, hosts: HOSTS, now: NOW, sleep: fakeSleep().sleep }), (err) => err instanceof RefsError && /anchors or aliases/.test(err.message));
    } finally {
      w.cleanup();
    }
  }
  assert.equal(f.calls.length, 0);
});

test("an empty or blank Location is no destination, not followed", async () => {
  for (const location of ["", "   "]) {
    const r = await resolveOne(entry({ kind: "url", value: "https://example.org/a" }), () => status(302, { location }));
    assert.equal(r.result.status, "inaccessible", JSON.stringify(location));
    assert.equal(r.calls.length, 1);
  }
});

test("reference_hosts entries must be bare lower-case host names", () => {
  assert.doesNotThrow(() => checkReferenceHosts(["api.crossref.org", "doi.org", "a-b.example"]));
  for (const [hosts, n] of [[["https://doi.org"], 1], [["doi.org", "doi.org:443"], 2], [["DOI.org"], 1], [["doi.org."], 1], [["*.doi.org"], 1], [["doi.org/x"], 1], [[""], 1], [[7], 1], [["127.0.0.1"], 1], [["doi org"], 1]]) {
    assert.throws(() => checkReferenceHosts(hosts), (err) => err instanceof RefsError && err.message.includes(`entry ${n}`), JSON.stringify(hosts));
  }
  assert.throws(() => checkReferenceHosts("doi.org"), RefsError);
});

test("an upper-case scheme is fetched like a lower-case one", async () => {
  const r = await resolveOne(entry({ kind: "url", value: "HTTPS://example.org/x" }), () => new Response("ok", { status: 200 }));
  assert.equal(r.result.status, "resolved");
  assert.equal(r.calls[0].url, "https://example.org/x");
});

test("a4e refs ends with a line counting each status and says exit 0 does not mean every reference passed", async () => {
  const w = workFolder(entry({ key: "a", year: 2020 }) + entry({ key: "b", value: "10.1000/gone" }) + entry({ key: "c", kind: "url", value: "https://elsewhere.example/x" }));
  const stdout = capture();
  try {
    const code = await run(["refs", w.dir], { stdout, stderr: capture(), fetch: fakeFetch((url) => (url.includes("gone") ? status(404) : crossref({ issued: 2020 }))).fetch, sleep: fakeSleep().sleep, now: NOW });
    assert.equal(code, 0);
    const lines = stdout.text.trimEnd().split("\n");
    assert.equal(lines.at(-1), "3 references: 1 resolved, 1 not-found, 0 inaccessible, 1 unchecked; metadata: 1 equivalent, 0 mismatch, 0 uncertain; not-found and mismatch fail check C-S5");
    assert.match(HELP.replace(/\s+/g, " "), /exits 0 whatever statuses it records/);
  } finally {
    w.cleanup();
  }
});

// --- carried review fixes from Task 31 (before Task 32) ----------------------------------------------------------

test("a hyphenated and a joined spelling of the same word give the same title", () => {
  const same = (a, b) => compareMetadata({ title: a, year: 2020 }, { titles: [b], years: [2020] });
  assert.equal(same("Self-Supervised Pre-Training", "Selfsupervised Pretraining"), "equivalent");
  assert.equal(same("Selfsupervised Pretraining", "Self-Supervised Pre-Training"), "equivalent");
  assert.equal(same("Co-training", "Cotraining"), "equivalent");
  assert.equal(same("Cotraining", "Co-training"), "equivalent");
  assert.equal(same("Self-Supervised Pre-Training", "Self-supervised Pretraining"), "equivalent", "one word joined, the other hyphenated");
  assert.equal(same("Scaling Language-Models for Search", "Scaling Language Models for Search"), "equivalent", "a hyphen read as a space still counts");
  assert.equal(same("Self-Supervised Pre-Training of Speech Models", "Graph Coloring with Integer Programs"), "mismatch", "a different title is still a mismatch");
});

test("registry markup: unknown tags, block tags and MathML annotations", () => {
  assert.equal(cleanRegistryTitle("<ovl>Spin</ovl> <ovl>glasses</ovl>"), "Spin glasses", "an unknown bare tag is markup");
  assert.equal(cleanRegistryTitle("Title<br/>Subtitle"), "Title Subtitle", "a removed br separates its neighbours");
  assert.equal(cleanRegistryTitle("<p>First</p><p>Second</p>").trim(), "First Second", "a removed p separates its neighbours");
  assert.equal(cleanRegistryTitle("Learning <mml:math><mml:semantics><mml:mi>x</mml:mi><mml:annotation encoding=\"application/x-tex\">x^{2}</mml:annotation></mml:semantics></mml:math> fast"),
    "Learning x fast", "the TeX source in an annotation is dropped");
  assert.equal(cleanRegistryTitle("A <annotation-xml encoding=\"MathML\"><mi>q</mi></annotation-xml>B"), "A B");
  assert.equal(cleanRegistryTitle("A <annotation>x^2</mml:annotation> B"), "A B", "a closer with another prefix closes it");
  assert.equal(cleanRegistryTitle("İstanbul İİ <annotation>x^2</annotation> Graphs"), "İstanbul İİ Graphs", "text whose lower case is longer does not move the cut");
  assert.equal(cleanRegistryTitle("Tag <x:y a='1' b=2 /> gone"), "Tag gone", "namespaced, attributes, self-closing");
  for (const text of ["When a < b holds", "Effects at p<0.05 and p <= 0.01", "Bounds when a<b holds", "x <- y"]) {
    assert.equal(cleanRegistryTitle(text), text, `real text stays: ${text}`);
  }
});

test("a title with unknown, block or annotation markup is compared as text", async () => {
  for (const [ours, theirs] of [
    ["Spin glasses", "<ovl>Spin</ovl> <ovl>glasses</ovl>"],
    ["Title Subtitle Words Here", "Title<br/>Subtitle Words Here"],
    ["Learning x fast today", "Learning <mml:math><mml:mi>x</mml:mi><mml:annotation encoding=\"application/x-tex\">x</mml:annotation></mml:math> fast today"]
  ]) {
    const r = await resolveOne(entry({ title: ours, year: 2020 }), () => crossref({ title: [theirs], issued: 2020 }));
    assert.equal(r.result.metadata, "equivalent", theirs);
  }
});

test("a registry title whose markup cannot be read for certain is uncertain, never a mismatch", async () => {
  for (const theirs of [
    "Totally <b unclosed different words here",
    "Totally different <annotation>words with no end here",
    "Totally different <td nowrap>words here",
    "Totally different <!-- note --> words here",
    "Totally different <i words here"
  ]) {
    const r = await resolveOne(entry({ title: "Spin glasses in low dimensions", year: 2020 }), () => crossref({ title: [theirs], issued: 2020 }));
    assert.equal(r.result.metadata, "uncertain", theirs);
  }
  const plain = await resolveOne(entry({ title: "Spin glasses in low dimensions", year: 2020 }), () => crossref({ title: ["Totally different words here"], issued: 2020 }));
  assert.equal(plain.result.metadata, "mismatch", "a clean title that differs is still a mismatch");
});

test("cleaning registry markup stays linear on hostile titles", () => {
  const prefixed = Array.from({ length: 100_000 }, (_, i) => `<p${i}:annotation>`).join("");
  for (const hostile of [prefixed, "<annotation>".repeat(60_000), "<a b=\"".repeat(100_000), "<x y".repeat(100_000), "<br/>".repeat(100_000), "</annotation".repeat(60_000), `<a ${"b ".repeat(300_000)}`]) {
    const started = Date.now();
    cleanRegistryTitle(hostile);
    assert.ok(Date.now() - started < 1000, `${hostile.slice(0, 8)}... took ${Date.now() - started} ms`);
  }
});

test("a byte order mark is dropped when references.yaml is rewritten", async () => {
  const w = workFolder(String.fromCharCode(0xfeff) + entry({ year: 2020 }));
  try {
    await resolveReferences(w.dir, { fetch: fakeFetch(() => crossref({ issued: 2020 })).fetch, hosts: HOSTS, now: NOW, sleep: fakeSleep().sleep });
    const text = readFileSync(w.file, "utf8");
    assert.notEqual(text.charCodeAt(0), 0xfeff);
    assert.equal(parseYaml(text)[0].checked.status, "resolved");
  } finally {
    w.cleanup();
  }
});
