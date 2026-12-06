import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { matchesIn, scanText, scanDetailed, scanFiles, SCAN_PATTERNS } from "../src/scan.js";
import { loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const safety = loadStandard(STANDARD_DIR).safety;
const withMarker = { ...safety, restricted_markers: ["PROJECT-ATLAS", "Patient Record"] };
const kinds = (text, s = safety) => scanText(text, s).map((h) => h.kind);

test("an ISO date is not a phone number", () => {
  assert.deepEqual(scanText("Measured on 2026-11-20 and again on 20261120.", safety), []);
});

test("an ISBN is not a phone number", () => {
  assert.deepEqual(scanText("ISBN 978-1-23456-789-0, ISBN-10 0-306-40615-2", safety), []);
});

test("a public support address at an example domain is allowed, subdomains included", () => {
  assert.deepEqual(scanText("Write to research-support@example.com or a@b.example.org.", safety), []);
});

test("an address at a domain that is not an example domain is flagged", () => {
  const hits = scanText("Contact jane.doe@corp.test for access.", safety);
  assert.deepEqual(hits, [{ kind: "email", line: 1 }]);
  assert.deepEqual(scanText("Contact jane.doe@corp.test.", { ...safety, example_email_domains: ["corp.test"] }), []);
});

test("citation keys, scoped packages and retina image names are not e-mail addresses", () => {
  assert.deepEqual(scanText("As shown [@smith2020; @lee2021], install @scope/pkg, see icon@2x.png.", safety), []);
});

test("a phone number needs a leading plus and country code or a parenthesised area code", () => {
  assert.deepEqual(kinds("Call +61 2 9999 9999 today."), ["phone"]);
  assert.deepEqual(kinds("Call +1-415-555-2671."), ["phone"]);
  assert.deepEqual(kinds("Call (02) 9999 9999 today."), ["phone"]);
  assert.deepEqual(kinds("Call (415) 555-2671 today."), ["phone"]);
  assert.deepEqual(kinds("Reach 0412 345 678."), []);
  assert.deepEqual(kinds("The gain was +3 points, then (2020) 1234 later."), []);
});

test("a line containing a configured restricted marker is flagged, in any letter case", () => {
  assert.deepEqual(scanText("ok\nsee project-atlas notes\nok", withMarker), [{ kind: "restricted-marker", line: 2 }]);
  assert.deepEqual(scanText("see PROJECT-ATLAS notes", safety), []);
});

test("each secret pattern is flagged as a secret with its line", () => {
  const cases = {
    "aws-access-key": "id = AKIAIOSFODNN7EXAMPLE",
    "private-key": "-----BEGIN RSA PRIVATE KEY-----",
    "github-token": `token ghp_${"a1B2".repeat(9)}`,
    "slack-token": "xoxb-1234567890-abcdefghij",
    "bearer-token": "Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345",
    "assigned-secret": 'api_key: "sk-fake-1234567890abcdef"',
    "card-number": "card 4111 1111 1111 1111"
  };
  for (const [name, text] of Object.entries(cases)) {
    const hits = scanDetailed(`first\n${text}\n`, safety);
    assert.equal(hits.length, 1, name);
    assert.deepEqual([hits[0].kind, hits[0].line, hits[0].label], ["secret", 2, name]);
  }
});

test("a hit is only its kind and line, never the matched text", () => {
  for (const hit of scanText("a@corp.test +61 2 9999 9999 AKIAIOSFODNN7EXAMPLE", withMarker)) {
    assert.deepEqual(Object.keys(hit).sort(), ["kind", "line"]);
  }
});

test("one hit per kind per line, lines count from 1 across CRLF and CR", () => {
  assert.deepEqual(scanText("a@corp.test b@corp.test\r\nx\rc@corp.test", safety), [
    { kind: "email", line: 1 }, { kind: "email", line: 3 }
  ]);
});

function folder(files) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-scan-"));
  for (const [name, bytes] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), bytes);
  }
  return dir;
}

test("scanFiles reports a .png as unscanned-binary, and scans text files", () => {
  const dir = folder({ "plot.png": Buffer.from([0x89, 0x50, 0x4e, 0x47]), "a/notes.md": "fine\nkey AKIAIOSFODNN7EXAMPLE\n", "clean.txt": "hello" });
  try {
    assert.deepEqual(scanFiles(dir, ["plot.png", "a/notes.md", "clean.txt"], safety), [
      { path: "plot.png", kind: "unscanned-binary", line: null },
      { path: "a/notes.md", kind: "secret", line: 2 }
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("scanFiles refuses a path that leaves the folder or does not exist", () => {
  const dir = folder({ "a.md": "x" });
  try {
    assert.throws(() => scanFiles(dir, ["../a.md"], safety), /parent-segment/);
    assert.throws(() => scanFiles(dir, ["missing.md"], safety), /missing/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- fix round 1: coverage, false positives, files outside the allow-list ----

const labelsOf = (text) => scanDetailed(text, safety).filter((h) => h.kind === "secret").map((h) => h.label);
const FAKE40 = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";

test("more secret shapes are flagged: AWS secret key, ASIA, github_pat, other private keys, bearer in any case, connection strings, .env lines, unquoted assignments, provider prefixes", () => {
  const cases = [
    `aws_secret_access_key = ${FAKE40}`,
    `AWS_SECRET_ACCESS_KEY="${FAKE40}"`,
    "id ASIAIOSFODNN7EXAMPLE",
    `export T=github_pat_${"A1b2C3d4E5".repeat(3)}`,
    "-----BEGIN ENCRYPTED PRIVATE KEY-----",
    "-----BEGIN DSA PRIVATE KEY-----",
    "-----BEGIN PRIVATE KEY-----",
    'curl -H "authorization: bearer abc123def456ghi789jkl012"',
    "DATABASE_URL=postgres://admin:s3cretpw@db.internal:5432/app",
    "uri: mongodb+srv://user:pa55word@cluster0.mongodb.net/test",
    "OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwxyz0123456789ABCD",
    "DB_PASSWORD=Tr0ub4dor3xyzabc",
    "api_key: 9f8e7d6c5b4a3b2c1d0e",
    "key sk-ant-api03-abcdefghijklmnopqrstuvwxyz",
    `maps AIza${"a1B2c3D4e5".repeat(3)}abcde`,
    "stripe sk_live_abcdefghijklmnop1234",
    "jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk",
    "hook https://hooks.slack" + ".com/services/T01234567/B01234567/abcdefghijklmnopqrstuvwx"
  ];
  for (const text of cases) assert.deepEqual(scanText(`x\n${text}\n`, safety).map((h) => h.kind + h.line), ["secret2"], text);
});

test("a user:password in a URL is a secret, not an e-mail address", () => {
  assert.deepEqual(scanText("uri: mongodb+srv://user:pa55word@cluster0.mongodb.net/test", safety), [{ kind: "secret", line: 1 }]);
});

test("scp-style git addresses and URL userinfo are not e-mail addresses", () => {
  assert.deepEqual(scanText("git clone git@github.com:org/repo.git\nssh://git@gitlab.internal.io/x.git\nhttps://deploy@host.internal.io/x", safety), []);
  assert.deepEqual(kinds("mail jane@corp.test: thanks"), ["email"]);
});

test("a card-number-shaped id needs a valid Luhn check digit", () => {
  assert.deepEqual(kinds("id 4111 1111 1111 1111"), ["secret"]);
  assert.deepEqual(kinds("id 4111 1111 1111 1112"), []);
  assert.deepEqual(kinds("order 5555555555554444"), ["secret"]);
  assert.deepEqual(kinds("order 5123456789012345"), []);
});

test("placeholders and env references are not secrets", () => {
  const text = [
    'password: "<your-password-here>"', "password = <your-password>", "api_key: ${API_KEY}", "token: $GITHUB_TOKEN",
    'password = "${DB_PASSWORD}"', "api_key = process.env.API_KEY", 'secret = os.environ["APP_SECRET_VALUE"]',
    "export API_KEY=$API_KEY", "OPENAI_API_KEY={{ secrets.openai_key }}", 'api_key = os.getenv("OPENAI_API_KEY")',
    "postgres://user:<password>@host/db", "postgres://user:${DB_PASSWORD}@host/db"
  ].join("\n");
  assert.deepEqual(scanText(text, safety), []);
});

test("ordinary text, short and empty values, hashes and ids are not flagged", () => {
  const text = [
    "The password is stored in the vault, and the token is rotated weekly.",
    "api_key: null", 'password: ""', "password: hunter2", "token: abc123", "max_tokens: 4096000000000", "tokenizer: bert-base-uncased-model",
    "commit: 3f786850e387550fdab836ed7e6dc881de23001b", "token_sha: 3f786850e387550fdab836ed7e6dc881de23001b",
    "id: 123e4567-e89b-12d3-a456-426614174000", "secret_id: 123e4567-e89b-12d3-a456-426614174000",
    "image: data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "Authorization: Bearer ${TOKEN}", "bearer of bad news about the results", "Bearer authentication is described below"
  ].join("\n");
  assert.deepEqual(scanText(text, safety), []);
});

test("dates, timestamps, ISBN, versions, DOI, SHA, UUID and local addresses are not personal data", () => {
  const text = [
    "2026-11-20", "2026-11-20T10:00:00+10:00", "2026-11-20 10:00:00 +0000", "ISBN 978-1-23456-789-0", "version 1.2.3+build.5",
    "doi:10.1000/xyz123", "user@example.com", "name@localhost", "sha 3f786850e387550fdab836ed7e6dc881de23001b",
    "uuid 123e4567-e89b-12d3-a456-426614174000", "$API_KEY and process.env.API_KEY"
  ].join("\n");
  assert.deepEqual(scanText(text, safety), []);
});

test("scanFiles scans every file except images: .env and .ipynb are scanned, a .png is unscanned-binary", () => {
  const dir = folder({ ".env": "KEY=AKIAIOSFODNN7EXAMPLE\n", "notebook.ipynb": '{"x": "AKIAIOSFODNN7EXAMPLE"}', "plot.png": Buffer.from([0x89, 0x50]), "a.pdf": Buffer.from("%PDF AKIAIOSFODNN7EXAMPLE") });
  try {
    assert.deepEqual(scanFiles(dir, [".env", "notebook.ipynb", "plot.png", "a.pdf"], safety), [
      { path: ".env", kind: "secret", line: 1 },
      { path: "notebook.ipynb", kind: "secret", line: 1 },
      { path: "plot.png", kind: "unscanned-binary", line: null },
      { path: "a.pdf", kind: "secret", line: 1 }
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- fix round 2 ----

test("a connection string with an empty user and a password is a secret", () => {
  assert.deepEqual(scanText("REDIS=redis://:pw123456@cache.internal.io:6379", safety), [{ kind: "secret", line: 1 }]);
  assert.deepEqual(scanText("REDIS=redis://:${REDIS_PASSWORD}@cache.internal.io:6379", safety), []);
});

test("an address followed by a colon is skipped only for a git path, not for ordinary text", () => {
  assert.deepEqual(kinds("jane@corp.test:ok"), ["email"]);
  assert.deepEqual(kinds("Email: jane@corp.test:(work)"), ["email"]);
  assert.deepEqual(scanText("git clone git@github.com:org/repo.git and git@host.internal.io:repo.git", safety), []);
});

test("a value with an obvious placeholder word is not a secret, quoted or not", () => {
  const text = [
    "api_key: your_api_key_here_123", "password: changeme123456", "password: example-password-123",
    'api_key: "YOUR_API_KEY_HERE"', 'token = "REDACTED-token-value-1"', "secret: dummy-secret-value-9", "password: xxxxxxxxxxxx1",
    'password = "placeholder-password-1"', "token: paste-token-here", "postgres://user:your-password-1@host/db"
  ].join("\n");
  assert.deepEqual(scanText(text, safety), []);
});

test("a date, timestamp, ISBN or version after a secret keyword is not a secret", () => {
  const text = [
    "password: 2026-11-20T10:00:00", "token: 2026-11-20", "token: 1.2.3+build.567890", "secret: 978-1-23456-789-0", "token: v2.10.3-rc.1234567"
  ].join("\n");
  assert.deepEqual(scanText(text, safety), []);
});

test("a placeholder word inside a longer token does not exempt a real-looking secret", () => {
  for (const text of [
    "DB_PASSWORD=Gx7kLmYOURq2pZ8wN4", 'token = "Hk3exampleZ9q8w7e6r5t"', "password: Pa55xxxxword9", "DB_PASSWORD=Summer2026here"
  ]) {
    assert.deepEqual(scanText(text, safety), [{ kind: "secret", line: 1 }], text);
  }
  assert.deepEqual(scanText("password: <your-password-here>\npassword: changeme123456\ntoken: your_api_key_here_123", safety), []);
});

test("an all-digit value or a long version suffix after a secret keyword is still a secret", () => {
  for (const text of ["password: 4829173650", "DB_PASSWORD=73920184657201", "token: 1.2.3-a8Fk29dLq0Zx77PqLm3xx"]) {
    assert.deepEqual(scanText(text, safety), [{ kind: "secret", line: 1 }], text);
  }
  assert.deepEqual(scanText("secret: 978-1-23456-789-0\ntoken: 0-306-40615-2", safety), []);
});

test("a mask needs a boundary on both sides, and an ISBN needs its real digit count", () => {
  for (const text of [
    "password: Pa55-xxxxQ9z8w7k", "password: 4829-1736-5021-7", "password: 12345-1234567-1234567-9",
    "token: 978-12345-1234567-1234567-1", "secret: 9781234567897", 'password: "4829173650"'
  ]) {
    assert.deepEqual(scanText(text, safety), [{ kind: "secret", line: 1 }], text);
  }
  assert.deepEqual(scanText(["token: gpt-4-turbo", "api_key: v1-default", "model_token: claude-3-5", "password: xxxx-xxxx-1"].join("\n"), safety), []);
});

test("a mask is x characters and at most four digits; a long digit tail after x characters is a secret", () => {
  assert.deepEqual(scanText(["password: xxxxxxxxxxxx1", "password: xxxx1234", 'password: "xxxxxxxxxx1234"'].join("\n"), safety), []);
  assert.deepEqual(kinds("password: xxxx8273649182"), ["secret"]);
  assert.deepEqual(kinds('password: "xxxx48291736"'), ["secret"]);
  assert.deepEqual(kinds("password: XXXX482917365012"), ["secret"]);
});

// ---- long lines (Task 25 fix): bounded scan time on adversarial 1 MB lines --------------------------------
//
// What is tested: scanText on one-line 1 MB inputs built to make a pattern restart inside a long run (the shapes below
// and, for every pattern in SCAN_PATTERNS, its own prefixes repeated with and without a separator), each within a
// generous 10-second bound. A quadratic pattern takes minutes on such a line, so a failure here means one came back.
// This is a timing bound on the shapes listed, not a proof of linear time for every input.

const MB = 1_000_000;
const timedScan = (line, s = safety) => {
  const started = Date.now();
  const hits = scanText(line, s);
  return { hits, ms: Date.now() - started };
};

// Shapes from the first two rounds of the fix: runs of e-mail local-part, URL-scheme and JWT characters.
const LONG_FILLERS = ["a", "1", "a.", "a-", "aB1", "%a", "eyJa.", "sk-", "xoxz-", "AKIA", "x", "eyJ-", "-eyJ", "eyJa-eyJ"];
for (const filler of LONG_FILLERS) {
  test(`a 1 MB line of ${JSON.stringify(filler)} is scanned in under 10 seconds`, () => {
    const { hits, ms } = timedScan(filler.repeat(Math.ceil(MB / filler.length)));
    assert.deepEqual(hits, []);
    assert.ok(ms < 10_000, `took ${ms} ms`);
  });
}

// For each pattern, the prefixes that reach its first unbounded quantifier (and, for the assignments, values that
// reach the placeholder and plain-value checks). Every pattern in SCAN_PATTERNS must have an entry here.
const ADVERSARIAL_PREFIXES = {
  "aws-access-key": ["AKIA", "ASIA"],
  "aws-secret-key": ["aws_secret_key=", "aws_secret_access_key: \"", "aws_secret_key=a"],
  "private-key": ["-----BEGIN ", "-----BEGIN RSA PRIVATE KEY"],
  "github-token": ["ghp_a", "github_pat_a"],
  "slack-token": ["xoxb-", "xoxb-a"],
  "slack-webhook": ["hooks.slack.com/services/Ta", "hooks.slack.com/services/TA/Ba"],
  "bearer-token": ["bearer a", "bearer 1", "Bearer "],
  "provider-key": ["sk-ant-a", "sk-proj-a", "sk-a", "AIza", "sk_live_a"],
  "jwt": ["eyJ", "eyJa", "eyJaaaaaaaa.eyJ", "eyJaaaaaaaa.eyJaaaaaaaa."],
  "connection-string": ["a://", "a://b:", "a://b:c", "+a://"],
  "assigned-secret": ["password=a", "key: \"a", "token: 'a", "secret: a", "password={{", "password=<", "password=1.", "password=xxxx", "token=978-"],
  "card-number": ["4111", "4111 1111", "5500-"],
  "email": ["a@", "a@a.", "a@example.com", "a@1x."],
  "international-phone": ["+61", "+61 (1)", "+1 2"],
  "area-code-phone": ["(12)", "(123) 456"],
  "url-userinfo": ["a://b", "a://"]
};
const SEPARATORS = ["", "-", ".", " ", "_"];

test("every pattern in SCAN_PATTERNS has adversarial prefixes in the timing table", () => {
  assert.deepEqual([...new Set(SCAN_PATTERNS.map((p) => p.name))].sort(), Object.keys(ADVERSARIAL_PREFIXES).sort());
});

for (const [name, prefixes] of Object.entries(ADVERSARIAL_PREFIXES)) {
  test(`${name}: each prefix repeated to 1 MB, with and without a separator, is scanned in under 10 seconds`, () => {
    for (const prefix of prefixes) {
      for (const sep of SEPARATORS) {
        const unit = prefix + sep;
        const { ms } = timedScan(unit.repeat(Math.ceil(MB / unit.length)));
        assert.ok(ms < 10_000, `${JSON.stringify(unit)} took ${ms} ms`);
      }
    }
  });
}

test("one 1 MB line mixing every adversarial prefix and filler is scanned in under 10 seconds", () => {
  const unit = [...LONG_FILLERS, ...Object.values(ADVERSARIAL_PREFIXES).flat(), "PROJECT-ATLAS"].join("-");
  const { ms } = timedScan(unit.repeat(Math.ceil(MB / unit.length)), withMarker);
  assert.ok(ms < 10_000, `took ${ms} ms`);
});

// The optimised matching gives exactly what matchAll gives. Inputs: every quoted literal in this file and in
// rule-safety.test.js (so a new test case is compared too), each adversarial prefix and filler repeated, and pairs.
const literalsOf = (file) => {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const out = [];
  for (const m of source.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
    try {
      out.push(JSON.parse(`"${m[1]}"`));
    } catch {
      // not a JSON string literal
    }
  }
  return out;
};

test("matchesIn gives the matches of matchAll for every pattern", () => {
  const units = [...LONG_FILLERS, ...Object.values(ADVERSARIAL_PREFIXES).flat()];
  const inputs = [
    ...literalsOf("./scan.test.js"), ...literalsOf("./rule-safety.test.js"),
    ...units.flatMap((u) => SEPARATORS.map((sep) => (u + sep).repeat(12))),
    ...units.flatMap((a) => units.map((b) => `${a} ${b}`))
  ].flatMap((text) => text.split(/\r\n|\r|\n/));
  const shape = (m) => ({ index: m.index, text: m[0], groups: [...m].slice(1) });
  let compared = 0;
  for (const p of SCAN_PATTERNS) {
    for (const line of inputs) {
      assert.deepEqual([...matchesIn(line, p.re, p.lead)].map(shape), [...line.matchAll(p.re)].map(shape), `${p.name} on ${JSON.stringify(line.slice(0, 80))}`);
      compared += 1;
    }
  }
  assert.ok(compared > 10_000, `compared ${compared} cases`);
});

test("a long run still finds the e-mail address or URL secret at its end", () => {
  const run = "a".repeat(200_000);
  assert.deepEqual(kinds(`${run}@real-company.org`), ["email"]);
  assert.deepEqual(kinds(`${"a.".repeat(100_000)}postgres://admin:Hunter2Secret@db.internal.io/x`), ["secret"]);
});

test("a match starting after a non-letter scheme character or after an earlier e-mail match is still found", () => {
  assert.deepEqual(scanDetailed("+postgres://admin:Hunter2Secret@db.internal.io/x", safety).map((h) => h.label ?? h.kind), ["connection-string"]);
  assert.deepEqual(kinds("ops@example.com.x@real-company.org"), ["email"]);
  assert.deepEqual(kinds("1ab@real-company.org"), ["email"]);
  assert.deepEqual(kinds("see +https://deploy@real-company.org/x"), [], "URL userinfo after a plus is still not an e-mail");
});
