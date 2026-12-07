// `a4e work copy-code` (Task 61, ruling 1): the Implement skill's copy of the code a Technical report's runs used
// into the work folder's evidence/code/. Each file is scanned before anything is copied, a finding stops the whole
// copy without printing the matched text, the run's untracked-capture bounds hold, and a file a run record already
// lists with the same hash is not copied twice.
import { FAKE_KEY } from "./fake-secrets.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as checks from "../checks/a4e-checks.mjs";
import { loadPluginStandard } from "../lib/config.mjs";
import { initWork } from "../lib/work.mjs";
import { CopyRefusal, CopyUsageError, copyCode } from "../lib/code-copy.mjs";
import { run } from "../bin/a4e.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const standard = await loadPluginStandard(PLUGIN);
const safety = standard.safety;
const SCRIPT = "import csv\nprint('f1', 0.5)\n";
const CONFIG = "split: data/test.csv\nmetric: f1\n";

// A project with a Technical report work folder and the files `files` ({ path: text or Buffer }).
function project(t, files = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-copy-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const workDir = initWork({ projectDir: root, id: "router", type: "technical-report", standard });
  const file = (rel, content) => {
    const abs = join(root, ...rel.split("/"));
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, content);
    return abs;
  };
  for (const [rel, content] of Object.entries({ "experiments/router/evaluate.py": SCRIPT, "experiments/router/config.yaml": CONFIG, ...files })) file(rel, content);
  const abs = (rel) => join(root, ...rel.split("/"));
  const code = (rel) => join(workDir, "evidence", "code", ...rel.split("/"));
  return { root, workDir, file, abs, code };
}

const copy = (p, ...rels) => copyCode({ workDir: p.workDir, files: rels.map(p.abs), checks, safety, home: join(tmpdir(), "no-such-home") });
const listing = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map((n) => n.replaceAll("\\", "/")).sort() : []);

// The command line, with stdout and stderr collected.
async function cli(args) {
  let out = "";
  let err = "";
  const code = await run(args, { stdout: { write: (s) => { out += s; } }, stderr: { write: (s) => { err += s; } } });
  return { code, out, err };
}

// A live run record that lists `untracked` entries, written as the run command writes one.
function writeRecord(p, id, untracked) {
  const record = {
    id, recorded: "live", role: "treatment",
    observed: {
      command: "python experiments/router/evaluate.py", code: { repository: "router", commit: "abc1234", dirty: true, untracked },
      runtime: "python 3.12", started: "2026-12-01T00:00:00.000Z", ended: "2026-12-01T00:01:00.000Z", exit_code: 1, outputs: []
    },
    supplied: {}
  };
  mkdirSync(join(p.workDir, "evidence", "runs"), { recursive: true });
  writeFileSync(join(p.workDir, "evidence", "runs", `${id}.yaml`), checks.stringifyYaml(record));
}

test("copy-code copies each file byte for byte to evidence/code/<its path in the project>", (t) => {
  const p = project(t);
  const result = copy(p, "experiments/router/evaluate.py", "experiments/router/config.yaml");
  assert.deepEqual(result.map((r) => [r.path, r.outcome]), [["experiments/router/evaluate.py", "copy"], ["experiments/router/config.yaml", "copy"]]);
  for (const rel of ["experiments/router/evaluate.py", "experiments/router/config.yaml"]) {
    assert.ok(readFileSync(p.code(rel)).equals(readFileSync(p.abs(rel))), `${rel} is a byte copy`);
  }
  // Copying again changes nothing: evidence/code/ holds them already.
  assert.deepEqual(copy(p, "experiments/router/evaluate.py").map((r) => r.outcome), ["held"]);
});

test("copy-code prints one line per file and exits 0 from the command line", async (t) => {
  const p = project(t);
  const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/evaluate.py")]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, "copied experiments/router/evaluate.py to evidence/code/experiments/router/evaluate.py\n");
  const again = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/evaluate.py")]);
  assert.equal(again.out, "not copied experiments/router/evaluate.py: evidence/code/experiments/router/evaluate.py holds it already\n");
});

test("a file a run record already lists with the same hash, copied or by same_as, is not copied twice", async (t) => {
  const p = project(t, { "experiments/router/helper.py": "def helper():\n    return 1\n" });
  writeRecord(p, "treatment-01", [
    { path: "experiments/router/helper.py", sha256: checks.hashFile(p.abs("experiments/router/helper.py")) },
    { path: "experiments/router/config.yaml", sha256: checks.hashFile(p.abs("experiments/router/config.yaml")), same_as: "code/router.yaml" }
  ]);
  const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/helper.py"), p.abs("experiments/router/config.yaml"), p.abs("experiments/router/evaluate.py")]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, [
    "not copied experiments/router/helper.py: run treatment-01 already holds it, byte for byte, as evidence/code/untracked/treatment-01/experiments/router/helper.py",
    "not copied experiments/router/config.yaml: run treatment-01 already holds it, byte for byte, as evidence/code/router.yaml",
    "copied experiments/router/evaluate.py to evidence/code/experiments/router/evaluate.py",
    ""
  ].join("\n"));
  assert.deepEqual(listing(join(p.workDir, "evidence", "code")), ["experiments", "experiments/router", "experiments/router/evaluate.py"]);
});

test("a file a run listed but that changed since is copied: the record's hash is another file's", (t) => {
  const p = project(t);
  writeRecord(p, "treatment-01", [{ path: "experiments/router/evaluate.py", sha256: "0".repeat(64) }]);
  assert.deepEqual(copy(p, "experiments/router/evaluate.py").map((r) => r.outcome), ["copy"]);
});

test("a different file at evidence/code/<path> is never overwritten, and the refusal copies nothing", async (t) => {
  const p = project(t);
  mkdirSync(join(p.code("experiments/router")), { recursive: true });
  writeFileSync(p.code("experiments/router/config.yaml"), "split: data/dev.csv\n");
  const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/evaluate.py"), p.abs("experiments/router/config.yaml")]);
  assert.equal(r.code, 1);
  assert.match(r.err, /^a4e: evidence\/code\/experiments\/router\/config\.yaml already holds other bytes, and a file of evidence\/code\/ is never overwritten: a run record may name it by same_as with its hash; .*; nothing was copied\n$/);
  assert.ok(!existsSync(p.code("experiments/router/evaluate.py")), "the first file was not copied either");
  assert.equal(readFileSync(p.code("experiments/router/config.yaml"), "utf8"), "split: data/dev.csv\n");
});

test("a safety scan finding stops the whole copy, naming the file, the kind and the line, never the text", async (t) => {
  const p = project(t, { "experiments/router/settings.yaml": `model: router\napi_key: ${FAKE_KEY}\n` });
  const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/evaluate.py"), p.abs("experiments/router/settings.yaml")]);
  assert.equal(r.code, 1);
  assert.match(r.err, /^a4e: experiments\/router\/settings\.yaml is not copied: the safety scan flags .+ on line 2; remove the value from the file, then copy again; nothing was copied\n$/);
  assert.ok(!r.err.includes(FAKE_KEY) && !r.out.includes(FAKE_KEY), "the key is never printed");
  assert.deepEqual(listing(join(p.workDir, "evidence", "code")), []);
});

test("a file holding the home folder's path is refused by line", (t) => {
  const p = project(t);
  const home = join(tmpdir(), "a4e-copy-home-ada");
  writeFileSync(p.abs("experiments/router/config.yaml"), `split: data/test.csv\ncache: ${home.replaceAll("\\", "/")}/cache\n`);
  assert.throws(() => copyCode({ workDir: p.workDir, files: [p.abs("experiments/router/config.yaml")], checks, safety, home }),
    (err) => err instanceof CopyRefusal && /config\.yaml is not copied: line 2 holds the path of your home folder/.test(err.message));
});

test("the run's untracked-capture bounds hold: a4e's, Claude Code's and the harness's folders, clean runs, environments and credential names", (t) => {
  const p = project(t, {
    ".claude/settings.json": "{}\n",
    ".harness/notes.md": "notes\n",
    ".a4e/run-inputs/router/treatment-01.yaml": "schema: a4e/run-input@1\n",
    "a4e-clean-runs/router/other-01/tutorial.sh": "echo hi\n",
    "node_modules/left-pad/index.js": "module.exports = 1;\n",
    ".venv/pyvenv.cfg": "home = /usr/bin\n",
    ".venv/lib/site.py": "x = 1\n",
    "env/conda-meta/history": "x\n",
    "env/lib/site.py": "x = 1\n",
    "experiments/router/.env": "MODE=test\n",
    "experiments/router/.env.local": "MODE=test\n",
    "keys/server.pem": "not a key\n",
    "experiments/router/credentials.json": "{}\n",
    "untracked/helper.py": "x = 1\n"
  });
  const cases = {
    ".claude/settings.json": /\.a4e\/, \.claude\/, \.harness\//,
    ".harness/notes.md": /\.a4e\/, \.claude\/, \.harness\//,
    ".a4e/run-inputs/router/treatment-01.yaml": /\.a4e\/, \.claude\/, \.harness\//,
    "a4e-clean-runs/router/other-01/tutorial.sh": /a clean run's fresh folder/,
    "node_modules/left-pad/index.js": /an environment \(node_modules\/\)/,
    ".venv/lib/site.py": /an environment \(a folder holding pyvenv\.cfg or conda-meta\/\)/,
    "env/lib/site.py": /an environment \(a folder holding pyvenv\.cfg or conda-meta\/\)/,
    "experiments/router/.env": /a credential or settings file/,
    "experiments/router/.env.local": /a credential or settings file/,
    "keys/server.pem": /a credential or settings file/,
    "experiments/router/credentials.json": /a credential or settings file/,
    "untracked/helper.py": /evidence\/code\/untracked\/, where the run keeps its own copies/
  };
  for (const [rel, reason] of Object.entries(cases)) {
    assert.throws(() => copy(p, "experiments/router/evaluate.py", rel), (err) => err instanceof CopyRefusal && reason.test(err.message), rel);
  }
  assert.deepEqual(listing(join(p.workDir, "evidence", "code")), [], "nothing was copied");
});

test("a file that is not text, or over 5 MB, is refused", (t) => {
  const p = project(t, { "experiments/router/chart.png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2]) });
  assert.throws(() => copy(p, "experiments/router/chart.png"), (err) => err instanceof CopyRefusal && /chart\.png is not text/.test(err.message));
  p.file("experiments/router/big.py", Buffer.alloc(checks.MAX_FILE_BYTES + 1, 0x61));
  assert.throws(() => copy(p, "experiments/router/big.py"), (err) => err instanceof CopyRefusal && /over the 5 MB limit/.test(err.message));
});

test("a folder, a missing file, a file outside the project and a folder that is not a work folder exit 2", async (t) => {
  const p = project(t);
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "a4e-copy-outside-")));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  writeFileSync(join(outside, "x.py"), "x = 1\n");
  const usage = [
    [[p.workDir, p.abs("experiments/router")], /is a folder; name each file the runs used, one by one/],
    [[p.workDir, p.abs("experiments/router/missing.py")], /does not exist/],
    [[p.workDir, join(outside, "x.py")], /is not a file inside the project/],
    [[outside, p.abs("experiments/router/evaluate.py")], /is not a work folder/]
  ];
  for (const [args, message] of usage) {
    assert.throws(() => copyCode({ workDir: args[0], files: [args[1]], checks, safety }), (err) => err instanceof CopyUsageError && message.test(err.message));
    const r = await cli(["work", "copy-code", ...args]);
    assert.equal(r.code, 2, `${args}: ${r.err}`);
    assert.match(r.err, message);
  }
  const bare = await cli(["work", "copy-code", p.workDir]);
  assert.equal(bare.code, 2);
  assert.match(bare.err, /a4e work copy-code <work-dir> <file>\.\.\./);
});
