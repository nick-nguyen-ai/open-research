// `a4e work copy-code` (Task 61, ruling 1): the Implement skill's copy of the code a Technical report's runs used
// into the work folder's evidence/code/. Each file is scanned before anything is copied, a finding stops the whole
// copy without printing the matched text, the run's untracked-capture bounds hold, a file evidence/code/ already
// holds byte for byte is not copied again, one with other bytes is replaced (no run record names those files since
// Task 61 fix round 1), and the writes are all or nothing.
import { FAKE_KEY } from "./fake-secrets.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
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

test("a file a run record lists as untracked is still copied to evidence/code/<path>: the run's own copy is its record's, not the report's code (fix round 1)", async (t) => {
  const p = project(t, { "experiments/router/helper.py": "def helper():\n    return 1\n" });
  writeRecord(p, "treatment-01", [{ path: "experiments/router/helper.py", sha256: checks.hashFile(p.abs("experiments/router/helper.py")) }]);
  const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/helper.py")]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, "copied experiments/router/helper.py to evidence/code/experiments/router/helper.py\n");
});

test("a file evidence/code/<path> holds with other bytes is replaced by the file as it is now, and said so (fix round 1)", async (t) => {
  const p = project(t);
  mkdirSync(join(p.code("experiments/router")), { recursive: true });
  writeFileSync(p.code("experiments/router/config.yaml"), "split: data/dev.csv\n");
  const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/evaluate.py"), p.abs("experiments/router/config.yaml")]);
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, [
    "copied experiments/router/evaluate.py to evidence/code/experiments/router/evaluate.py",
    "copied experiments/router/config.yaml to evidence/code/experiments/router/config.yaml, replacing the other bytes it held",
    ""
  ].join("\n"));
  assert.equal(readFileSync(p.code("experiments/router/config.yaml"), "utf8"), CONFIG);
});

test("the writes are all or nothing: a write that fails undoes this call's new files, folders and replacements, and exits 1 (fix round 1)", async (t) => {
  const p = project(t, { "experiments/router/lib/util.py": "def util():\n    return 2\n" });
  mkdirSync(p.code("experiments/router"), { recursive: true });
  writeFileSync(p.code("experiments/router/config.yaml"), "split: data/dev.csv\n");
  let writes = 0;
  const io = {
    mkdirSync, rmSync,
    writeFileSync: (path, data, options) => {
      writes += 1;
      if (writes === 3) throw Object.assign(new Error("disk full"), { code: "ENOSPC" });
      return writeFileSync(path, data, options);
    }
  };
  const before = listing(join(p.workDir, "evidence", "code"));
  assert.throws(() => copyCode({ workDir: p.workDir, files: ["experiments/router/evaluate.py", "experiments/router/config.yaml", "experiments/router/lib/util.py"].map(p.abs),
    checks, safety, home: join(tmpdir(), "no-such-home"), io }),
  (err) => err instanceof CopyRefusal && /writing the copies failed \(ENOSPC\), so what this command wrote was undone/.test(err.message));
  assert.deepEqual(listing(join(p.workDir, "evidence", "code")), before, "no new file or folder stays");
  assert.equal(readFileSync(p.code("experiments/router/config.yaml"), "utf8"), "split: data/dev.csv\n", "the replaced file has its old bytes back");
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
    "untracked/helper.py": "x = 1\n",
    "experiments/router/.gitignore": "results/\n"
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
    "untracked/helper.py": /evidence\/code\/untracked\/, where the run keeps its own copies/,
    "experiments/router/.gitignore": /git's own file/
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

// ---------------------------------------------------------------- fix round 2: nothing is written through a link

// A folder outside the project, holding `file` with `text`, removed after the test.
function outside(t, file, text) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "a4e-outside-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, ...file.split("/").slice(0, -1)), { recursive: true });
  writeFileSync(join(dir, ...file.split("/")), text);
  return dir;
}

test("a linked folder on the way into evidence/code/ is refused with exit 1, naming the path from the work folder; the outside file is unchanged (fix round 2)", async (t) => {
  for (const linked of ["evidence/code/experiments", "evidence/code"]) {
    const p = project(t);
    const below = linked === "evidence/code" ? "experiments/router/config.yaml" : "router/config.yaml";
    const away = outside(t, below, "split: data/dev.csv\n");
    const link = join(p.workDir, ...linked.split("/"));
    rmSync(link, { recursive: true, force: true });
    mkdirSync(join(link, ".."), { recursive: true });
    symlinkSync(away, link, "junction");
    const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/evaluate.py"), p.abs("experiments/router/config.yaml")]);
    assert.equal(r.code, 1, `${linked}: ${r.err}`);
    assert.ok(r.err.startsWith(`a4e: ${linked} is a link (or a junction), so nothing is written through it`), `${linked}: ${r.err}`);
    assert.ok(!r.err.includes(away) && !r.err.includes(basename(away)), "the link's target is never named");
    assert.equal(readFileSync(join(away, ...below.split("/")), "utf8"), "split: data/dev.csv\n", `${linked}: the outside file is unchanged`);
    assert.deepEqual(listing(away), listing(away).filter((n) => below.startsWith(n)), `${linked}: nothing new outside`);
  }
});

test("a link where the copy goes is refused with exit 1, and the file it points to is unchanged (fix round 2)", async (t) => {
  const p = project(t);
  const away = outside(t, "config.yaml", "split: data/dev.csv\n");
  mkdirSync(p.code("experiments/router"), { recursive: true });
  try {
    symlinkSync(join(away, "config.yaml"), p.code("experiments/router/config.yaml"), "file");
  } catch (err) {
    if (err.code === "EPERM") return t.skip("creating a file symbolic link needs extra rights on this machine (EPERM); CI on Linux runs this test");
    throw err;
  }
  const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/config.yaml")]);
  assert.equal(r.code, 1, r.err);
  assert.match(r.err, /^a4e: evidence\/code\/experiments\/router\/config\.yaml is a link \(or a junction\), so nothing is written through it/);
  assert.equal(readFileSync(join(away, "config.yaml"), "utf8"), "split: data/dev.csv\n");
});

// ---------------------------------------------------------------- fix wave F8: nothing is read through a link

// The source side as the destination side: a junction needs no privilege on Windows (elsewhere the type is ignored
// and a folder link is made), so this runs on every machine.
test("a linked folder on the way to a file named for copying is refused with exit 1, naming its path in the project, never the target; nothing is copied (fix wave F8)", async (t) => {
  for (const linked of ["experiments", "experiments/router"]) {
    const p = project(t);
    const below = linked === "experiments" ? "router/config.yaml" : "config.yaml";
    const away = outside(t, below, "split: data/outside.csv\n");
    const link = p.abs(linked);
    rmSync(link, { recursive: true, force: true });
    symlinkSync(away, link, "junction");
    const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/config.yaml")]);
    assert.equal(r.code, 1, `${linked}: ${r.err}`);
    assert.ok(r.err.startsWith(`a4e: ${linked} is a link (or a junction), so nothing is copied through it`), `${linked}: ${r.err}`);
    assert.ok(!r.err.includes(away) && !r.err.includes(basename(away)), "the link's target is never named");
    assert.ok(!existsSync(p.code("experiments/router/config.yaml")), `${linked}: nothing was copied`);
    assert.throws(() => copyCode({ workDir: p.workDir, files: [p.abs("experiments/router/config.yaml")], checks, safety }), CopyRefusal);
  }
  // A file at the top of the project has no folder on the way, and a real folder is no link.
  const p = project(t, { "train.py": SCRIPT });
  assert.deepEqual(copy(p, "train.py", "experiments/router/evaluate.py").map((r) => r.outcome), ["copy", "copy"]);
});

// The destination itself a link, on every machine: a junction needs no privilege on Windows (elsewhere the type is
// ignored and a folder link is made), and lstat reports it as a link as it does a file link.
test("a junction where the copy goes is refused with exit 1; nothing is written into the folder it points to (fix round 2)", async (t) => {
  const p = project(t);
  const away = outside(t, "keep.txt", "outside\n");
  mkdirSync(p.code("experiments/router"), { recursive: true });
  symlinkSync(away, p.code("experiments/router/config.yaml"), "junction");
  const r = await cli(["work", "copy-code", p.workDir, p.abs("experiments/router/evaluate.py"), p.abs("experiments/router/config.yaml")]);
  assert.equal(r.code, 1, r.err);
  assert.match(r.err, /^a4e: evidence\/code\/experiments\/router\/config\.yaml is a link \(or a junction\), so nothing is written through it/);
  assert.ok(!r.err.includes(away) && !r.err.includes(basename(away)), "the link's target is never named");
  assert.deepEqual(listing(away), ["keep.txt"], "nothing new in the folder the junction points to");
  assert.equal(readFileSync(join(away, "keep.txt"), "utf8"), "outside\n");
  assert.ok(!existsSync(p.code("experiments/router/evaluate.py")), "nothing of the command was written");
});
