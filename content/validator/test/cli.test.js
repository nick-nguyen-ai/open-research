import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { main } from "../src/cli.js";
import { STANDARD_DIR } from "./standard-dir.js";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));
const validRoot = join(fixtures, "valid-root");
const brokenRoot = join(fixtures, "broken-root");
const bin = fileURLToPath(new URL("../bin/validate.js", import.meta.url));

// Runs main with the plugin's standard unless the test names its own (or none, with standard: null).
async function run(argv, { standard = STANDARD_DIR } = {}) {
  let out = "";
  let err = "";
  if (standard !== null && !argv.includes("--standard")) argv = ["--standard", standard, ...argv];
  const code = await main(argv, { stdout: { write: (s) => (out += s) }, stderr: { write: (s) => (err += s) } });
  return { code, out, err };
}

function scratch() {
  return mkdtempSync(join(tmpdir(), "a4e-cli-"));
}

test("a positional root still works", async () => {
  const r = await run([validRoot]);
  assert.equal(r.code, 0);
  assert.match(r.out, /passed/);
});

test("--root is the named form of the positional root", async () => {
  assert.equal((await run(["--root", validRoot])).code, 0);
  const r = await run(["--root", brokenRoot]);
  assert.equal(r.code, 1);
  assert.match(r.err, /problem\(s\) found/);
  assert.match(r.err, /fix: /);
});

test("--contribution checks a folder outside the repository", async () => {
  const tmp = scratch();
  try {
    const folder = join(tmp, "prompt-cache-evals");
    cpSync(join(validRoot, "contributions", "prompt-cache-evals"), folder, { recursive: true });
    assert.equal((await run(["--contribution", folder])).code, 0);

    writeFileSync(join(folder, "notes.md"), "key = AK" + "IAABCDEFGHIJKLMNOP\n");
    const r = await run(["--contribution", folder, "--json"]);
    assert.equal(r.code, 1);
    const { findings } = JSON.parse(r.out);
    assert.ok(findings.some((f) => f.rule === "safety"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--contribution on a folder without index.md exits 1 with a finding", async () => {
  const tmp = scratch();
  try {
    const r = await run(["--contribution", tmp, "--json"]);
    assert.equal(r.code, 1);
    assert.match(JSON.parse(r.out).findings[0].message, /no index\.md/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--standard naming a missing folder exits 2 and names it", async () => {
  const r = await run(["--root", validRoot, "--standard", "missing/"]);
  assert.equal(r.code, 2);
  assert.ok(r.err.includes(`no A4E standard found at ${join(process.cwd(), "missing")}`), r.err);
});

test("--standard naming a folder that is not a standard exits 2 and names the missing file", async () => {
  const r = await run(["--root", validRoot, "--standard", fixtures]);
  assert.equal(r.code, 2);
  assert.ok(r.err.includes(join(fixtures, "version.json")), r.err);
});

test("without --standard the command line exits 2 and asks for it", async () => {
  const r = await run(["--root", validRoot], { standard: null });
  assert.equal(r.code, 2);
  assert.match(r.err, /no A4E standard given: pass --standard <folder>/);
});

test("--standard naming the plugin's standard is accepted", async () => {
  assert.equal((await run(["--root", validRoot, "--standard", STANDARD_DIR])).code, 0);
});

test("usage errors exit 2: unknown flag, missing value, bad date, missing root", async () => {
  assert.equal((await run(["--nope"])).code, 2);
  assert.equal((await run(["--root"])).code, 2);
  const date = await run(["--root", validRoot, "--today", "yesterday"]);
  assert.equal(date.code, 2);
  assert.match(date.err, /YYYY-MM-DD/);
  const root = await run(["--root", join(fixtures, "no-such-root")]);
  assert.equal(root.code, 2);
  assert.match(root.err, /no-such-root/);
});

test("--changed-files is read, and a missing file exits 2", async () => {
  const tmp = scratch();
  try {
    const list = join(tmp, "changed.txt");
    writeFileSync(list, "content/contributions/a/index.md\n");
    assert.equal((await run(["--root", validRoot, "--base-root", validRoot, "--changed-files", list])).code, 0);
    const r = await run(["--root", validRoot, "--base-root", validRoot, "--changed-files", join(tmp, "nope.txt")]);
    assert.equal(r.code, 2);
    assert.match(r.err, /nope\.txt/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--base-root must exist", async () => {
  assert.equal((await run(["--root", validRoot, "--base-root", validRoot])).code, 0);
  const r = await run(["--root", validRoot, "--base-root", join(fixtures, "no-base")]);
  assert.equal(r.code, 2);
  assert.match(r.err, /no-base/);
});

test("--json prints findings and notices as one parseable object", async () => {
  const ok = await run(["--root", validRoot, "--json"]);
  assert.equal(ok.code, 0);
  assert.deepEqual(JSON.parse(ok.out), { findings: [], notices: [] });

  const bad = await run(["--root", brokenRoot, "--json"]);
  assert.equal(bad.code, 1);
  const parsed = JSON.parse(bad.out);
  assert.ok(parsed.findings.length > 0);
  assert.ok(parsed.findings.every((f) => typeof f.fix === "string" && f.fix.length > 0));
  assert.deepEqual(parsed.notices, []);
  assert.equal(bad.err, "");
});

test("--report writes the comment and --json gains auto_merge and blocking_paths", async () => {
  const tmp = scratch();
  try {
    const report = join(tmp, "report.md");
    const r = await run(["--root", brokenRoot, "--json", "--report", report]);
    assert.equal(r.code, 1);
    const parsed = JSON.parse(r.out);
    assert.equal(parsed.auto_merge, false);
    assert.deepEqual(parsed.blocking_paths, []);
    const body = readFileSync(report, "utf8");
    assert.ok(body.startsWith("<!-- a4e-ci-report -->\n"));
    // The heading carries the check's text from the standard.
    assert.match(body, /^#### C-S1: Metadata is valid and the type is declared and available$/m);
    // Where is relative to the repository the content root sits in, never a runner path.
    assert.match(body, /- \*\*Where:\*\* `broken-root\/contributions\/bad-finding\/index\.md`/);
    assert.ok(!body.includes(fixtures.replace(/\\/g, "/")) && !body.includes(fixtures));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--report on clean content writes an empty file", async () => {
  const tmp = scratch();
  try {
    const report = join(tmp, "report.md");
    writeFileSync(report, "stale");
    assert.equal((await run(["--root", validRoot, "--report", report])).code, 0);
    assert.equal(readFileSync(report, "utf8"), "");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--auto-merge-paths decides auto_merge from the changed files", async () => {
  const tmp = scratch();
  try {
    const rule = join(tmp, "auto-merge-paths.json");
    writeFileSync(rule, JSON.stringify({ allow: ["content/contributions/*/**"], deny: [], also_allow: [] }));
    const changed = join(tmp, "changed.txt");
    const report = join(tmp, "report.md");
    const args = ["--root", validRoot, "--json", "--report", report, "--auto-merge-paths", rule, "--base-root", validRoot, "--changed-files", changed];

    writeFileSync(changed, "content/contributions/a/index.md\n");
    let parsed = JSON.parse((await run(args)).out);
    assert.equal(parsed.auto_merge, true);
    assert.deepEqual(parsed.blocking_paths, []);

    writeFileSync(changed, "content/contributions/a/index.md\nREADME.md\n");
    parsed = JSON.parse((await run(args)).out);
    assert.equal(parsed.auto_merge, false);
    assert.deepEqual(parsed.blocking_paths, ["README.md"]);

    // Without the rule nothing merges automatically, and every changed path is named.
    parsed = JSON.parse((await run(args.slice(0, 5).concat(["--base-root", validRoot, "--changed-files", changed]))).out);
    assert.equal(parsed.auto_merge, false);
    assert.deepEqual(parsed.blocking_paths, ["content/contributions/a/index.md", "README.md"]);

    // Without --changed-files (a push to main) nothing is mergeable.
    parsed = JSON.parse((await run(args.slice(0, 7))).out);
    assert.equal(parsed.auto_merge, false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("--auto-merge-paths naming a missing or malformed file exits 2", async () => {
  const tmp = scratch();
  try {
    const missing = await run(["--root", validRoot, "--auto-merge-paths", join(tmp, "nope.json")]);
    assert.equal(missing.code, 2);
    assert.match(missing.err, /nope\.json/);
    const bad = join(tmp, "bad.json");
    writeFileSync(bad, JSON.stringify({ allow: "content/**" }));
    const malformed = await run(["--root", validRoot, "--auto-merge-paths", bad]);
    assert.equal(malformed.code, 2);
    assert.match(malformed.err, /bad\.json/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("without --report the --json output is unchanged", async () => {
  assert.deepEqual(Object.keys(JSON.parse((await run(["--root", validRoot, "--json"])).out)), ["findings", "notices"]);
});

test("a content root with no contributions folder is not an error", async () => {
  const tmp = scratch();
  try {
    mkdirSync(join(tmp, "benchmarks"));
    assert.equal((await run([tmp])).code, 0);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("node bin/validate.js content still works as a process", () => {
  const realRoot = fileURLToPath(new URL("../..", import.meta.url));
  execFileSync(process.execPath, [bin, realRoot], { stdio: "pipe" });
  const bad = spawnSync(process.execPath, [bin, "--standard", "missing/"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
});

test("--changed-files without --base-root is a usage error that says why", async () => {
  const tmp = scratch();
  try {
    const list = join(tmp, "changed.txt");
    writeFileSync(list, "content/contributions/a/index.md\n");
    const r = await run(["--root", validRoot, "--changed-files", list]);
    assert.equal(r.code, 2);
    assert.match(r.err, /--changed-files needs --base-root/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
