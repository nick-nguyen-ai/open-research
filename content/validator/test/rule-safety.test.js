import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import { check, CHECKS } from "../src/rules/safety.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContribution } from "../src/load.js";
import { loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const leakyNote = fileURLToPath(new URL("./fixtures/secrets-root/contributions/leaky-note/", import.meta.url));
const validNote = fileURLToPath(new URL("./fixtures/valid-root/contributions/prompt-cache-evals/", import.meta.url));
const AWS = "AKIAIOSFODNN7EXAMPLE";
const FRONT = { id: "demo", type: "note", title: "Demo" };

// A contribution folder: index.md with `front` and `body`, plus any other files by relative path.
function make({ front = FRONT, body = "Nothing sensitive here.", files = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-safety-"));
  writeFileSync(join(dir, "index.md"), `---\n${stringify(front)}---\n\n${body}\n`);
  for (const [rel, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), bytes);
  }
  return dir;
}
const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });
const scan = (dir, std = standard) => check(loadContribution(dir), { standard: std });
const withMarker = { ...standard, safety: { ...standard.safety, restricted_markers: ["PROJECT-ATLAS"] } };
const base = (f) => f.file.replace(/\\/g, "/").split("/").pop();

test("the rule is C-S7 and replaces the secrets rule in RULES", () => {
  assert.deepEqual(CHECKS, ["C-S7"]);
  assert.ok(RULES.some((r) => r.CHECKS?.includes("C-S7")));
  assert.ok(!existsSync(fileURLToPath(new URL("../src/rules/secrets.js", import.meta.url))));
  assert.equal(RULES.filter((r) => r.CHECKS?.includes("C-S7")).length, 1);
});

test("a clean contribution produces no findings", () => {
  assert.deepEqual(scan(validNote), []);
});

test("AWS key and assigned api_key are flagged with line numbers", () => {
  const findings = scan(leakyNote);
  assert.equal(findings.length, 2);
  assert.ok(findings.every((f) => f.rule === "safety" && f.check === "C-S7" && base(f) === "index.md"));
  assert.match(findings[0].message, /aws-access-key/);
  assert.match(findings[0].message, /line 5/);
  assert.equal(findings[0].line, 5);
  assert.match(findings[1].message, /assigned-secret/);
  assert.match(findings[1].message, /line 7/);
});

test("a dot-prefixed file inside the contribution is scanned", () => {
  const dir = make({ files: { "notes/.env.yaml": `# fake\nAWS_ACCESS_KEY_ID=${AWS}\n` } });
  try {
    const findings = scan(dir);
    assert.equal(findings.length, 1);
    assert.equal(base(findings[0]), ".env.yaml");
    assert.match(findings[0].message, /aws-access-key/);
    assert.match(findings[0].message, /line 2/);
  } finally {
    cleanup(dir);
  }
});

test("a folder named validator or hidden inside the contribution is scanned like any other", () => {
  const dir = make({ files: { "validator/a.txt": AWS, ".hidden/leak.yaml": `k=${AWS}` } });
  try {
    assert.deepEqual(scan(dir).map(base).sort(), ["a.txt", "leak.yaml"]);
  } finally {
    cleanup(dir);
  }
});

test("a private key inside a text file is detected", () => {
  const dir = make({ files: { "keys/server.txt": "-----BEGIN RSA PRIVATE KEY-----\nFAKEKEYMATERIALnotreal\n-----END RSA PRIVATE KEY-----\n" } });
  try {
    const findings = scan(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /private-key/);
    assert.match(findings[0].message, /line 1/);
  } finally {
    cleanup(dir);
  }
});

test("a secret inside reviews/round-01.json is flagged (scorecards are submitted)", () => {
  const dir = make({ files: { "reviews/round-01.json": JSON.stringify({ decision: "pass", note: `key ${AWS}` }, null, 2) } });
  try {
    const findings = scan(dir);
    assert.equal(findings.length, 1);
    assert.ok(findings[0].file.replace(/\\/g, "/").endsWith("reviews/round-01.json"));
  } finally {
    cleanup(dir);
  }
});

test("a secret inside reviews/independent is flagged too", () => {
  const dir = make({ files: { "reviews/independent/round-01.json": `{"x": "${AWS}"}` } });
  try {
    assert.equal(scan(dir).length, 1);
  } finally {
    cleanup(dir);
  }
});

test("the work manifest a4e.yaml is never submitted, so it is never scanned", () => {
  const dir = make({ files: { "a4e.yaml": `note: ${AWS}\n` } });
  try {
    assert.deepEqual(scan(dir), []);
  } finally {
    cleanup(dir);
  }
});

test("a binary file is not a finding", () => {
  const dir = make({ files: { "plot.png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]) } });
  try {
    assert.deepEqual(scan(dir), []);
  } finally {
    cleanup(dir);
  }
});

test("2026-11-20, an ISBN and research-support@example.com are not findings", () => {
  const dir = make({ body: "Run on 2026-11-20. See ISBN 978-1-23456-789-0. Write to research-support@example.com." });
  try {
    assert.deepEqual(scan(dir), []);
  } finally {
    cleanup(dir);
  }
});

test("jane.doe@corp.test is flagged when corp.test is not an example domain", () => {
  const dir = make({ body: "Ask jane.doe@corp.test." });
  try {
    const findings = scan(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /e-mail/);
    const allowed = { ...standard, safety: { ...standard.safety, example_email_domains: ["corp.test"] } };
    assert.deepEqual(scan(dir, allowed), []);
  } finally {
    cleanup(dir);
  }
});

test("+61 2 9999 9999 is flagged", () => {
  const dir = make({ body: "Phone +61 2 9999 9999." });
  try {
    const findings = scan(dir);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /phone/);
  } finally {
    cleanup(dir);
  }
});

test("a line containing a configured restricted marker is flagged", () => {
  const dir = make({ body: "Data from the project-atlas export." });
  try {
    assert.deepEqual(scan(dir), []);
    const findings = scan(dir, withMarker);
    assert.equal(findings.length, 1);
    assert.match(findings[0].message, /restricted/);
  } finally {
    cleanup(dir);
  }
});

test("a contact in the frontmatter author fields is not scanned for e-mail or phone, other fields are", () => {
  const authors = [{ handle: "jane.doe@corp.test", team: "+61 2 9999 9999" }];
  const dir = make({ front: { ...FRONT, authors } });
  const dir2 = make({ front: { ...FRONT, authors, summary: "ask jane.doe@corp.test" } });
  const dir3 = make({ front: { ...FRONT, authors: [{ handle: AWS }] } });
  try {
    assert.deepEqual(scan(dir), []);
    const findings = scan(dir2);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].line, 8);
    assert.equal(scan(dir3).length, 1, "a secret is flagged wherever it is");
  } finally {
    [dir, dir2, dir3].forEach(cleanup);
  }
});

test("no finding message or fix contains the matched text", () => {
  const body = [
    `key ${AWS}`, 'api_key: "sk-fake-1234567890abcdef"', "mail jane.doe@corp.test", "call +61 2 9999 9999", "see PROJECT-ATLAS"
  ].join("\n\n");
  const dir = make({ body });
  try {
    const findings = scan(dir, withMarker);
    assert.equal(findings.length, 5);
    const secrets = [AWS, "sk-fake", "1234567890", "jane", "corp", "9999", "PROJECT", "ATLAS"];
    for (const f of findings) {
      assert.ok(f.fix.length > 0 && Number.isInteger(f.line));
      for (const s of secrets) {
        assert.ok(!f.message.includes(s), `message leaks ${s}: ${f.message}`);
        assert.ok(!f.fix.includes(s), `fix leaks ${s}: ${f.fix}`);
      }
    }
  } finally {
    cleanup(dir);
  }
});

function runFile(id, supplied) {
  return stringify({
    id, recorded: "after-the-fact", role: "other",
    observed: { outputs: [], recorded_at: "2026-12-02T10:00:00Z" },
    supplied: { command: "python eval.py", exit_code: 1, ...supplied }
  });
}

test("a run record data entry missing a field is named by run", () => {
  const dir = make({
    files: {
      "evidence/runs/r1.yaml": runFile("r1", { data: [{ name: "reviews", version: "v2", access: "internal share", classification: "public" }] }),
      "evidence/runs/r2.yaml": runFile("r2", { data: [{ name: "tickets", version: "v1", access: "internal share" }, { name: "x", version: "v1", access: "a", classification: "internal" }] })
    }
  });
  try {
    const findings = scan(dir);
    assert.equal(findings.length, 1);
    assert.ok(findings[0].file.endsWith("r2.yaml"));
    assert.match(findings[0].message, /run "r2"/);
    assert.match(findings[0].message, /classification/);
    assert.ok(findings[0].fix.length > 0);
    assert.ok(!/tickets/.test(findings[0].message));
  } finally {
    cleanup(dir);
  }
});

test("a declared synthetic file containing a secret still fails C-S7", () => {
  const dir = make({
    files: {
      "evidence/runs/r1.yaml": stringify({
        id: "r1", recorded: "after-the-fact", role: "other",
        observed: { outputs: [{ path: "results/r1/out.csv", sha256: "0".repeat(64) }], recorded_at: "2026-12-02T10:00:00Z" },
        supplied: { command: "python gen.py", exit_code: 0, synthetic: { generator: "gen.py", seed: 1 } }
      }),
      "evidence/results/r1/out.csv": `id,note\n1,${AWS}\n`
    }
  });
  try {
    const findings = scan(dir);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].check, "C-S7");
    assert.equal(findings[0].line, 2);
  } finally {
    cleanup(dir);
  }
});

test("through runValidation, a contribution with an API key gives one C-S7 finding with a fix", () => {
  const dir = make({ body: `The key is ${AWS}.` });
  try {
    const findings = runValidation(undefined, { contributionDir: dir, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S7");
    assert.equal(findings.length, 1);
    assert.equal(findings[0].rule, "safety");
    assert.ok(findings[0].fix.length > 0);
    assert.ok(!findings[0].message.includes(AWS));
  } finally {
    cleanup(dir);
  }
});

test("the rule runs whatever the scope: invariant check", () => {
  const dir = make({ body: `The key is ${AWS}.` });
  try {
    const findings = runValidation(undefined, { contributionDir: dir, scope: null, standardDir: STANDARD_DIR }).filter((f) => f.check === "C-S7");
    assert.equal(findings.length, 1);
  } finally {
    cleanup(dir);
  }
});

// ---- fix round 1 ----

test("a file the allow-list rejects is still scanned: .env and .ipynb with a key give a C-S7 finding that says to rotate", () => {
  const dir = make({ files: { ".env": `KEY=${AWS}\n`, "notebook.ipynb": `{"c": "${AWS}"}` } });
  try {
    const findings = scan(dir);
    assert.deepEqual(findings.map(base).sort(), [".env", "notebook.ipynb"]);
    for (const f of findings) {
      assert.equal(f.check, "C-S7");
      assert.match(f.fix, /rotate/);
    }
  } finally {
    cleanup(dir);
  }
});

test("every fix says the scan covers a fixed set of patterns and a clean result is not proof", () => {
  const dir = make({ body: `${AWS}\n\njane@corp.test\n\n+61 2 9999 9999\n\nPROJECT-ATLAS` });
  try {
    const findings = scan(dir, withMarker);
    assert.equal(findings.length, 4);
    for (const f of findings) assert.match(f.fix, /fixed set of patterns.*not proof/);
  } finally {
    cleanup(dir);
  }
});

test("no message or fix leaks any part of the new secret kinds", () => {
  const samples = {
    "aws-secret-key": ["aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "wJalrXUt", "EXAMPLEKEY"],
    "connection-string": ["DATABASE_URL=postgres://admin:s3cretpw@db.internal:5432/app", "s3cretpw", "admin", "db.internal"],
    "assigned-secret": ["DB_PASSWORD=Tr0ub4dor3xyzabc", "Tr0ub4dor", "xyzabc"],
    "jwt": ["jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk", "eyJhbGci", "abcdefghijk"],
    "provider-key": ["key sk-ant-api03-abcdefghijklmnopqrstuvwxyz", "api03", "abcdefghij"],
    "card-number": ["card 4111 1111 1111 1111", "4111", "1111"]
  };
  const body = Object.values(samples).map(([t]) => t).join("\n\n");
  const dir = make({ body });
  try {
    const findings = scan(dir);
    assert.equal(findings.length, Object.keys(samples).length);
    for (const f of findings) {
      for (const [, ...bits] of Object.values(samples)) {
        for (const b of bits) {
          assert.ok(!f.message.includes(b), `message leaks ${b}`);
          assert.ok(!f.fix.includes(b), `fix leaks ${b}`);
        }
      }
    }
  } finally {
    cleanup(dir);
  }
});

test("a scorecard holding a 1 MB text field is validated in under 10 seconds", () => {
  const dir = mkdtempSync(join(tmpdir(), "a4e-safety-long-"));
  try {
    const note = join(dir, "prompt-cache-evals");
    cpSync(validNote, note, { recursive: true });
    mkdirSync(join(note, "reviews"));
    writeFileSync(join(note, "reviews", "round-01.json"), JSON.stringify({ schema: "a4e/scorecard@1", summary: "a".repeat(1_000_000) }, null, 2));
    const started = Date.now();
    const findings = runValidation(null, { contributionDir: note, standardDir: STANDARD_DIR, scope: { changed: new Set(["prompt-cache-evals"]), records: new Set() } });
    assert.ok(Date.now() - started < 10_000, `took ${Date.now() - started} ms`);
    assert.ok(findings.some((f) => f.rule === "scorecard"), "the invalid scorecard is still reported");
  } finally {
    cleanup(dir);
  }
});
