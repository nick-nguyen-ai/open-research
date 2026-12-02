import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanText, scanDetailed, scanFiles } from "../src/scan.js";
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
