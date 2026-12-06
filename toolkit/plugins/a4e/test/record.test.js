// Record mode: a run record built after the fact from files that already exist (spec 5.4, N50, N51, N53).
// Everything is built in temp folders; nothing touches a real project or the real home.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as checks from "../checks/a4e-checks.mjs";
import { loadPluginStandard } from "../lib/config.mjs";
import { initWork, readWork } from "../lib/work.mjs";
import { RecordError, SafetyError, TooLargeError, recordAfterTheFact, removeLeftovers } from "../lib/record.mjs";
import { withheldLines } from "../bin/a4e.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const standard = await loadPluginStandard(PLUGIN);
const KEY = ["sk", "ant", "api03", "Zq7Lm2Vx9TpR4wYb8NcK1hGd5FsJ3aUe6OiXt0Bn"].join("-");
const NOW = new Date("2026-12-03T10:00:00Z");

// A project with a work folder and a results folder of files from earlier runs.
function project() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-record-")));
  const workDir = initWork({ projectDir: root, id: "cache-notes", type: "note", standard });
  mkdirSync(join(root, "out", "a"), { recursive: true });
  mkdirSync(join(root, "out", "b"), { recursive: true });
  const file = (rel, text) => {
    writeFileSync(join(root, rel), text);
    return join(root, rel);
  };
  return { root, workDir, file };
}

const input = (extra = {}) => ({ command: "python eval.py", exit_code: 0, role: "baseline", ...extra });
const record = (workDir, id, inp, outputs, more = {}) => recordAfterTheFact({ workDir, id, input: inp, outputs, checks, now: NOW, ...more });
const listing = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);

test("a record is written, validates, keeps supplied fields under supplied and role at the top, and its run id goes into a4e.yaml", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", '{"f1": 0.72}\r\n');
    const r = await record(workDir, "base-01", input({ runtime: "python 3.12.4", seeds: [0, 1] }), [{ from: scores }]);
    assert.ok(checks.getValidator("run-record")(r));
    assert.equal(checks.runField(r, "command"), "python eval.py");
    assert.equal(r.role, "baseline");
    assert.equal(r.recorded, "after-the-fact");
    assert.equal(r.supplied.role, undefined, "role is not supplied");
    assert.deepEqual(r.supplied, { command: "python eval.py", exit_code: 0, runtime: "python 3.12.4", seeds: [0, 1] });
    assert.equal(r.observed.recorded_at, NOW.toISOString());
    const copied = join(workDir, "evidence", "results", "base-01", "scores.json");
    assert.deepEqual(r.observed.outputs, [{ path: "results/base-01/scores.json", sha256: checks.hashFile(copied) }]);
    assert.deepEqual(checks.parseYaml(readFileSync(join(workDir, "evidence", "runs", "base-01.yaml"), "utf8")), r);
    assert.deepEqual(readWork(workDir).runs, ["base-01"]);
    assert.deepEqual(listing(join(workDir, "evidence", "results")), ["base-01"], "no staging folder is left");

    // The checks read the record back as C-S3 does: the output listed with the hash of the file at that path.
    const outputs = checks.runField(r, "outputs");
    assert.equal(outputs[0].sha256, checks.hashFile(join(workDir, "evidence", outputs[0].path)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("two runs writing the same filename keep both", async () => {
  const { root, workDir, file } = project();
  try {
    await record(workDir, "base-01", input(), [{ from: file("out/a/scores.json", "1\n") }]);
    await record(workDir, "treat-01", input({ role: "treatment" }), [{ from: file("out/b/scores.json", "2\n") }]);
    assert.equal(readFileSync(join(workDir, "evidence", "results", "base-01", "scores.json"), "utf8"), "1\n");
    assert.equal(readFileSync(join(workDir, "evidence", "results", "treat-01", "scores.json"), "utf8"), "2\n");
    assert.deepEqual(readWork(workDir).runs, ["base-01", "treat-01"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an existing run id is refused before anything is copied", async () => {
  const { root, workDir, file } = project();
  try {
    await record(workDir, "base-01", input(), [{ from: file("out/a/scores.json", "1\n") }]);
    const before = readFileSync(join(workDir, "evidence", "runs", "base-01.yaml"), "utf8");
    const other = file("out/b/other.json", "2\n");
    await assert.rejects(record(workDir, "base-01", input(), [{ from: other }]), (err) => err instanceof RecordError && /base-01 already exists/.test(err.message));
    assert.deepEqual(listing(join(workDir, "evidence", "results", "base-01")), ["scores.json"]);
    assert.equal(readFileSync(join(workDir, "evidence", "runs", "base-01.yaml"), "utf8"), before);

    // A results folder alone, with no record, also holds the id; the refusal comes before the outputs are read.
    mkdirSync(join(workDir, "evidence", "results", "left-01"));
    await assert.rejects(record(workDir, "left-01", input(), [{ from: join(root, "out", "missing.json") }]), /left-01 already exists/);
    assert.deepEqual(readWork(workDir).runs, ["base-01"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a file with a secret throws SafetyError listing file, kind and line, never the secret, and copies nothing", async () => {
  const { root, workDir, file } = project();
  try {
    const clean = file("out/a/scores.json", "1\n");
    const leaky = file("out/a/config.json", `{\n  "model": "m",\n  "api_key": "${KEY}"\n}\n`);
    await assert.rejects(record(workDir, "base-01", input(), [{ from: clean }, { from: leaky }]), (err) => {
      assert.ok(err instanceof SafetyError);
      assert.deepEqual(err.hits, [{ path: leaky, kind: "secret", line: 3 }]);
      assert.ok(!err.message.includes(KEY) && !err.message.includes("sk-ant"));
      assert.match(err.message, /secret on line 3/);
      return true;
    });
    assert.deepEqual(listing(join(workDir, "evidence", "results")), []);
    assert.deepEqual(listing(join(workDir, "evidence", "runs")), []);
    assert.deepEqual(readWork(workDir).runs, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a secret in the run input itself is refused too, before the record is written", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    await assert.rejects(record(workDir, "base-01", input({ command: `python eval.py --api-key ${KEY}` }), [{ from: scores }]), (err) => {
      assert.ok(err instanceof SafetyError);
      assert.equal(err.hits[0].kind, "secret");
      assert.ok(!err.message.includes(KEY));
      return true;
    });
    assert.deepEqual(listing(join(workDir, "evidence", "results")), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the safety scan uses the standard's restricted-data markers, in the outputs and in the run input", async () => {
  const { root, workDir, file } = project();
  try {
    const safety = { restricted_markers: ["internal only"], example_email_domains: [] };
    const marked = file("out/a/notes.txt", "fine\nINTERNAL ONLY: do not share\n");
    await assert.rejects(record(workDir, "base-01", input(), [{ from: marked }], { safety }),
      (err) => err instanceof SafetyError && err.hits.length === 1 && err.hits[0].kind === "restricted-marker" && err.hits[0].line === 2);
    const clean = file("out/a/scores.json", "1\n");
    await assert.rejects(record(workDir, "base-01", input({ hardware: "internal only cluster" }), [{ from: clean }], { safety }),
      (err) => err instanceof SafetyError && err.hits[0].kind === "restricted-marker" && /run input/.test(err.hits[0].path));
    await record(workDir, "base-01", input(), [{ from: marked }]); // without the markers the same file passes
    assert.deepEqual(listing(join(workDir, "evidence", "results")), ["base-01"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a 6 MB output throws TooLargeError asking for a summary, and nothing is copied", async () => {
  const { root, workDir, file } = project();
  try {
    const big = file("out/a/predictions.txt", "a\n".repeat(3 * 1024 * 1024));
    await assert.rejects(record(workDir, "base-01", input(), [{ from: big }]), (err) => {
      assert.ok(err instanceof TooLargeError);
      assert.match(err.message, /5 MB/);
      assert.match(err.message, /summary/);
      return true;
    });
    assert.deepEqual(listing(join(workDir, "evidence", "results")), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a summary with derivedFrom records the original's hash, size and method; the original is not copied", async () => {
  const { root, workDir, file } = project();
  try {
    const original = file("out/a/predictions.txt", "a\n".repeat(3 * 1024 * 1024));
    const summary = file("out/a/summary.json", '{"accuracy": 0.81}\n');
    const r = await record(workDir, "base-01", input(), [{ from: summary, derivedFrom: { from: original, method: "python summarise.py out/a/predictions.txt" } }]);
    assert.deepEqual(r.observed.outputs[0].derived_from, {
      path: "out/a/predictions.txt",
      sha256: checks.hashFile(original),
      size: 6 * 1024 * 1024,
      method: "python summarise.py out/a/predictions.txt"
    });
    assert.deepEqual(listing(join(workDir, "evidence", "results", "base-01")), ["summary.json"]);
    assert.ok(checks.getValidator("run-record")(r));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a 300 KB CSV without synthetic throws TooLargeError; with synthetic it is recorded", async () => {
  const { root, workDir, file } = project();
  try {
    const csv = file("out/a/rows.csv", "x,y\n".repeat(80_000));
    await assert.rejects(record(workDir, "base-01", input(), [{ from: csv }]), (err) => err instanceof TooLargeError && /200 KB/.test(err.message) && /synthetic/.test(err.message));
    const r = await record(workDir, "base-01", input({ synthetic: { generator: "scripts/make_rows.py", seed: 7 } }), [{ from: csv }]);
    assert.deepEqual(r.supplied.synthetic, { generator: "scripts/make_rows.py", seed: 7 });
    assert.deepEqual(listing(join(workDir, "evidence", "results", "base-01")), ["rows.csv"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a missing command, exit_code or role throws naming the field; an unknown input key is refused by name", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    for (const field of ["command", "exit_code", "role"]) {
      const inp = input();
      delete inp[field];
      await assert.rejects(record(workDir, "base-01", inp, [{ from: scores }]), (err) => err instanceof RecordError && err.message.includes(field), field);
    }
    await assert.rejects(record(workDir, "base-01", input({ colour: "blue" }), [{ from: scores }]), /colour/);
    await assert.rejects(record(workDir, "base-01", input({ role: "hero" }), [{ from: scores }]), (err) => err instanceof RecordError && /role/.test(err.message));
    await assert.rejects(record(workDir, "base-01", input(), []), /exit code 0 needs at least one output/);
    assert.deepEqual(listing(join(workDir, "evidence", "results")), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("exit_code unknown is written as given, a field that was not given is left out, and unknown is allowed for code, runtime and times", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    const given = { command: "unknown", exit_code: "unknown", role: "other", code: "unknown", runtime: "unknown", started: "unknown", ended: "unknown" };
    const r = await record(workDir, "old-01", given, [{ from: scores }]);
    const { role, ...supplied } = given;
    assert.deepEqual(r.supplied, supplied);
    assert.equal(checks.runField(r, "exit_code"), "unknown");
    const text = readFileSync(join(workDir, "evidence", "runs", "old-01.yaml"), "utf8");
    assert.match(text, /exit_code: unknown/);
    for (const absent of ["models", "seeds", "hardware", "settings", "data"]) assert.ok(!text.includes(absent), absent);

    const none = await record(workDir, "old-02", { command: "python eval.py", exit_code: "unknown", role: "other" }, []);
    assert.deepEqual(none.observed.outputs, [], "an unknown exit code may record no output");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an output may be given a name; two outputs with the same name, a name with a path, or a missing file is refused", async () => {
  const { root, workDir, file } = project();
  try {
    const a = file("out/a/scores.json", "1\n");
    const b = file("out/b/scores.json", "2\n");
    const r = await record(workDir, "base-01", input(), [{ from: a, name: "scores-a.json" }, { from: b }]);
    assert.deepEqual(r.observed.outputs.map((o) => o.path), ["results/base-01/scores-a.json", "results/base-01/scores.json"]);
    await assert.rejects(record(workDir, "base-02", input(), [{ from: a }, { from: b }]), /scores\.json.*more than once/);
    for (const name of ["../x.json", "sub/x.json", "a\\b.json", "c:x.json", "..", ".", "a?b.json", "a*b", "a<b", "a|b", 'a"b', "x.json.", "x ", "nul", "NUL.json", "com1.txt", "lpt9"]) {
      await assert.rejects(record(workDir, "base-02", input(), [{ from: a, name }]), RecordError, name);
    }
    await assert.rejects(record(workDir, "base-02", input(), [{ from: join(root, "out", "none.json") }]), /is not a file/);
    await assert.rejects(record(workDir, "Bad_Id", input(), [{ from: a }]), /run id/);
    assert.deepEqual(listing(join(workDir, "evidence", "results")), ["base-01"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- the a4e command

const cleanEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$)/i.test(k))), ...extra });

function a4e(args, cwd, home) {
  const r = spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), ...args], { cwd, encoding: "utf8", env: cleanEnv({ A4E_HOME: home }) });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test("a4e work init and a4e record: a folder, a record, and plain refusals with exit 1 or 2", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-record-cli-")));
  const home = join(root, "home");
  const proj = join(root, "proj");
  try {
    mkdirSync(home);
    mkdirSync(join(proj, "out", "a"), { recursive: true });
    const init = a4e(["work", "init", ".", "--id", "cache-notes", "--type", "note"], proj, home);
    assert.equal(init.code, 0, init.err);
    const workDir = join(proj, ".a4e", "work", "cache-notes");
    assert.equal(init.out, `${workDir}\n`);
    const again = a4e(["work", "init", ".", "--id", "cache-notes", "--type", "note"], proj, home);
    assert.equal(again.code, 1, "an existing work id is a refusal");
    assert.match(again.err, /^a4e: .*already exists/);
    const report = a4e(["work", "init", ".", "--id", "guide", "--type", "technical-report"], proj, home);
    assert.equal(report.code, 1);
    assert.match(report.err, /Technical reports are not available in version .* Available types: Note, Tutorial\./);

    writeFileSync(join(proj, "out", "a", "scores.json"), "1\n");
    writeFileSync(join(proj, "out", "a", "big.txt"), "a\n".repeat(3 * 1024 * 1024));
    writeFileSync(join(proj, "out", "a", "summary.json", ), '{"n": 3}\n');
    writeFileSync(join(proj, "run.yaml"), "command: python eval.py\nexit_code: 0\nrole: baseline\nseeds: [0, 1]\n");

    const noWorkDir = a4e(["record", "--id", "base-01", "--from", "run.yaml", "--output", "out/a/scores.json"], proj, home);
    assert.equal(noWorkDir.code, 2);
    assert.match(noWorkDir.err, /--work-dir is required/);

    const ok = a4e(["record", "--work-dir", workDir, "--id", "base-01", "--from", "run.yaml", "--output", "out/a/scores.json=scores-a.json"], proj, home);
    assert.equal(ok.code, 0, ok.err);
    assert.match(ok.out, /recorded run base-01/);
    assert.ok(existsSync(join(workDir, "evidence", "results", "base-01", "scores-a.json")));

    const reused = a4e(["record", "--work-dir", workDir, "--id", "base-01", "--from", "run.yaml", "--output", "out/a/scores.json"], proj, home);
    assert.equal(reused.code, 1, "an existing run id is a refusal");
    assert.match(reused.err, /base-01 already exists/);

    const large = a4e(["record", "--work-dir", workDir, "--id", "base-02", "--from", "run.yaml", "--output", "out/a/big.txt"], proj, home);
    assert.equal(large.code, 1);
    assert.match(large.err, /--derived-from/);

    const derived = a4e(["record", "--work-dir", workDir, "--id", "base-02", "--from", "run.yaml",
      "--derived-from", "out/a/summary.json=out/a/big.txt", "--method", "python summarise.py"], proj, home);
    assert.equal(derived.code, 0, derived.err);
    const rec = checks.parseYaml(readFileSync(join(workDir, "evidence", "runs", "base-02.yaml"), "utf8"));
    assert.equal(rec.observed.outputs[0].derived_from.path, "out/a/big.txt");
    assert.equal(rec.observed.outputs[0].derived_from.method, "python summarise.py");

    writeFileSync(join(proj, "out", "a", "leak.json"), `{"token": "${KEY}"}\n`);
    const leak = a4e(["record", "--work-dir", workDir, "--id", "base-03", "--from", "run.yaml", "--output", "out/a/leak.json"], proj, home);
    assert.equal(leak.code, 1);
    assert.match(leak.err, /leak\.json: secret on line 1/);
    assert.ok(!leak.err.includes(KEY) && !leak.out.includes(KEY));

    writeFileSync(join(proj, "bad.yaml"), "exit_code: 0\nrole: baseline\n");
    const missing = a4e(["record", "--work-dir", workDir, "--id", "base-04", "--from", "bad.yaml", "--output", "out/a/scores.json"], proj, home);
    assert.equal(missing.code, 2);
    assert.match(missing.err, /command/);

    const methodAlone = a4e(["record", "--work-dir", workDir, "--id", "base-05", "--from", "run.yaml", "--output", "out/a/scores.json", "--method", "x"], proj, home);
    assert.equal(methodAlone.code, 2);
    assert.deepEqual(readWork(workDir).runs, ["base-01", "base-02"]);
    for (const r of [again, report, noWorkDir, reused, large, leak, missing, methodAlone]) assert.ok(!/\n\s+at /.test(r.err), "no stack trace");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- fix round 1

// Deterministic bytes that look like compressed image data: a SHA-256 chain.
function noise(bytes) {
  const out = Buffer.alloc(bytes);
  let block = Buffer.from("seed");
  for (let at = 0; at < bytes; at += 32) {
    block = createHash("sha256").update(block).digest();
    block.copy(out, at);
  }
  return out;
}
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);

test("every output is scanned before any byte is written under the work folder", async () => {
  const { root, workDir, file } = project();
  try {
    const results = join(workDir, "evidence", "results");
    const seen = [];
    const watching = { ...checks, scanText: (text, safety) => {
      if (text === "first output\n" || text === "second output\n") seen.push(listing(results).length + listing(join(workDir, "evidence", "runs")).length);
      return checks.scanText(text, safety);
    } };
    const a = file("out/a/scores.json", "first output\n");
    const b = file("out/b/more.json", "second output\n");
    await recordAfterTheFact({ workDir, id: "base-01", input: input(), outputs: [{ from: a }, { from: b }], checks: watching, now: NOW });
    assert.equal(seen.length, 2, "both outputs were scanned");
    assert.deepEqual(seen, [0, 0], "nothing was under evidence/results or evidence/runs when either output was scanned");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a staging folder left by an interrupted run never blocks or stays in a later record", async () => {
  const { root, workDir, file } = project();
  try {
    const results = join(workDir, "evidence", "results");
    const runs = join(workDir, "evidence", "runs");
    mkdirSync(join(results, ".base-01.partial-aaaaaaaaaaaa"), { recursive: true });
    writeFileSync(join(results, ".base-01.partial-aaaaaaaaaaaa", "scores.json"), "half\n");
    mkdirSync(join(results, ".other-01.partial-bbbbbbbbbbbb"));
    mkdirSync(join(results, ".old-01.partial-cccccccccccc"));
    const hourAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    utimesSync(join(results, ".old-01.partial-cccccccccccc"), hourAgo, hourAgo);
    mkdirSync(runs, { recursive: true });
    writeFileSync(join(runs, "base-01.yaml.dddddddddddd.partial"), "id: base-01\n");
    await record(workDir, "base-01", input(), [{ from: file("out/a/scores.json", "1\n") }]);
    assert.deepEqual(listing(results), [".other-01.partial-bbbbbbbbbbbb", "base-01"],
      "the same id's leftover and an old one are removed; a fresh one of another id may belong to a run in progress");
    assert.deepEqual(listing(runs), ["base-01.yaml"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an image name is trusted only for content with that image's header: a renamed text file is refused, never copied unscanned", async () => {
  const { root, workDir, file } = project();
  try {
    const leak = file("out/a/leak.json", `{"api_key": "${KEY}"}\n`);
    await assert.rejects(record(workDir, "p1", input(), [{ from: leak, name: "leak.png" }]), (err) => {
      assert.ok(err instanceof SafetyError || err instanceof RecordError);
      assert.ok(!err.message.includes(KEY));
      return true;
    });
    const plain = file("out/a/plain.txt", "just text\n");
    await assert.rejects(record(workDir, "p1", input(), [{ from: plain, name: "plot.png" }]), (err) => err instanceof RecordError && /not a PNG|is not .*image/i.test(err.message));
    const jpegAsPng = file("out/a/photo.jpg", Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), noise(1000)]));
    await assert.rejects(record(workDir, "p1", input(), [{ from: jpegAsPng, name: "photo.png" }]), RecordError);
    assert.deepEqual(listing(join(workDir, "evidence", "results")), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("text after a real image header is still scanned, and a real image's binary data gives no false hit", async () => {
  const { root, workDir, file } = project();
  try {
    const appended = file("out/a/plot.png", Buffer.concat([PNG_HEADER, noise(4096), Buffer.from(`\napi_key = "${KEY}"\n`)]));
    await assert.rejects(record(workDir, "p1", input(), [{ from: appended }]), (err) => {
      assert.ok(err instanceof SafetyError);
      assert.equal(err.hits[0].kind, "secret");
      assert.ok(!err.message.includes(KEY));
      return true;
    });
    const real = file("out/b/plot.png", Buffer.concat([PNG_HEADER, noise(4 * 1024 * 1024)]));
    const r = await record(workDir, "p2", input(), [{ from: real }]);
    assert.equal(r.observed.outputs[0].path, "results/p2/plot.png");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("no message quotes unscanned input: a key as a YAML key, in an output name, a run id, a path or a type is withheld", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    const checkNoKey = (err) => {
      assert.ok(err instanceof RecordError, String(err));
      assert.ok(!err.message.includes(KEY) && !err.message.includes("Zq7Lm2Vx9TpR4wYb8"), err.message);
      return true;
    };
    await assert.rejects(record(workDir, "base-01", { ...input(), [KEY]: 1 }, [{ from: scores }]), checkNoKey);
    await assert.rejects(record(workDir, "base-01", input(), [{ from: scores, name: `${KEY}?.json` }]), checkNoKey);
    await assert.rejects(record(workDir, `run-${KEY.toLowerCase()}`, input(), [{ from: scores }]), checkNoKey);
    await assert.rejects(record(workDir, "base-01", input(), [{ from: join(root, `token=${KEY}`) }]), checkNoKey);
    await assert.rejects(record(workDir, "base-01", input(), [{ from: scores, derivedFrom: { from: join(root, `x-${KEY}`), method: "m" } }]), checkNoKey);
    assert.throws(() => initWork({ projectDir: root, id: "w", type: KEY, standard }), (err) => !err.message.includes(KEY));
    assert.throws(() => initWork({ projectDir: join(root, KEY), id: "w", type: "note", standard }), (err) => !err.message.includes(KEY));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a secret in the run input is reported by field, with no line of a file that was never written", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    await assert.rejects(record(workDir, "base-01", input({ hardware: `gpu ${KEY}` }), [{ from: scores }]), (err) => {
      assert.deepEqual(err.hits, [{ path: "run input field hardware", kind: "secret", line: null }]);
      assert.ok(!/on line/.test(err.message));
      return true;
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("I2: the home folder's path in a field of the run input or in a summary's method is refused by field, never the path; nothing is written", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    const original = file("out/a/full.json", "[1]\n");
    const home = root;
    for (const [inp, outputs, label] of [
      [input({ command: `python ${join(root, "eval.py")}` }), [{ from: scores }], "run input field command"],
      [input({ synthetic: { generator: join(root, "scripts", "make.py") } }), [{ from: scores }], "run input field synthetic"],
      [input(), [{ from: scores, derivedFrom: { from: original, method: `head -1 ${join(root, "out", "a", "full.json")}` } }], "the method of output 1"]
    ]) {
      await assert.rejects(record(workDir, "base-01", inp, outputs, { home }), (err) => {
        assert.ok(err instanceof SafetyError && err.refusal === true, String(err));
        assert.deepEqual(err.hits, [{ path: label, kind: "the path of your home folder", line: null }]);
        assert.ok(!err.message.includes(root), "the path is never printed");
        assert.match(err.message, /relative to the folder it runs in/);
        return true;
      });
    }
    assert.deepEqual(listing(join(workDir, "evidence", "results")), []);
    assert.deepEqual(listing(join(workDir, "evidence", "runs")), []);
    // A relative path, and a home folder elsewhere, are recorded.
    const written = await record(workDir, "base-01", input({ command: "python scripts/eval.py" }), [{ from: scores }], { home: join(root, "elsewhere") });
    assert.equal(written.supplied.command, "python scripts/eval.py");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("I2: a4e record exits 1 when the --from input holds the home folder's path, and names the field only", () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    const from = file("input.yaml", `command: python ${join(root, "eval.py").replaceAll("\\", "/")}\nexit_code: 0\nrole: baseline\n`);
    const env = { ...process.env, HOME: root, USERPROFILE: root };
    const out = spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "record", "--work-dir", workDir, "--id", "base-01", "--from", from, "--output", scores], { cwd: root, encoding: "utf8", env });
    assert.equal(out.status, 1, out.stderr);
    assert.match(out.stderr, /run input field command: the path of your home folder/);
    assert.ok(!out.stderr.includes(root.replaceAll("\\", "/")) && !out.stderr.includes(root));
    assert.deepEqual(readWork(workDir).runs, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("unknown is allowed only for command, exit_code, code, runtime, started and ended; an empty optional field says to remove it", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    for (const extra of [{ hardware: "unknown" }, { models: ["unknown"] }, { seeds: "unknown" }]) {
      await assert.rejects(record(workDir, "base-01", input(extra), [{ from: scores }]), (err) => err instanceof RecordError && /unknown/.test(err.message) && /leave .* out|remove/.test(err.message), JSON.stringify(extra));
    }
    await assert.rejects(record(workDir, "base-01", input({ hardware: null }), [{ from: scores }]), (err) => err instanceof RecordError && /hardware is empty; remove/.test(err.message));
    const r = await record(workDir, "base-01", input({ environment_clean: true }), [{ from: scores }]);
    assert.equal(r.supplied.environment_clean, true, "every after-the-fact supplied field of the schema is accepted");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a run id that is a Windows device name is refused; the size refusal gives exact bytes", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    for (const id of ["con", "nul", "aux", "prn", "com1", "lpt9"]) {
      await assert.rejects(record(workDir, id, input(), [{ from: scores }]), (err) => err instanceof RecordError && /device name/.test(err.message), id);
    }
    const over = file("out/a/big.txt", Buffer.alloc(5 * 1024 * 1024 + 1, 0x61));
    await assert.rejects(record(workDir, "base-01", input(), [{ from: over }]), (err) => err instanceof TooLargeError && /5242881 bytes/.test(err.message) && /5242880 bytes/.test(err.message));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a4e record scans the input file before reading it: a key in it, even in broken YAML, exits 1 naming file and line only", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-record-cli-")));
  const home = join(root, "home");
  const proj = join(root, "proj");
  try {
    mkdirSync(home);
    mkdirSync(proj);
    const workDir = initWork({ projectDir: proj, id: "w", type: "note", standard });
    writeFileSync(join(proj, "out.json"), "1\n");
    writeFileSync(join(proj, "run.yaml"), `command: python eval.py\nexit_code: 0\nrole: baseline\n"${KEY}: [\n`);
    const r = a4e(["record", "--work-dir", workDir, "--id", "r1", "--from", "run.yaml", "--output", "out.json"], proj, home);
    assert.equal(r.code, 1);
    assert.match(r.err, /run\.yaml: secret on line 4/);
    assert.ok(!r.err.includes(KEY) && !r.out.includes(KEY));
    writeFileSync(join(proj, "bad.yaml"), "command: [unclosed\n  secret_like: value\n");
    const bad = a4e(["record", "--work-dir", workDir, "--id", "r1", "--from", "bad.yaml", "--output", "out.json"], proj, home);
    assert.equal(bad.code, 2);
    assert.match(bad.err, /bad\.yaml is not valid YAML \(line \d+, column \d+\)/);
    assert.ok(!bad.err.includes("unclosed") && !bad.err.includes("secret_like"), "no line of the file is quoted");
    const name = a4e(["record", "--work-dir", workDir, "--id", "r1", "--from", "run.yaml", "--output", `out.json=${KEY}?.json`], proj, home);
    assert.ok(!name.err.includes(KEY));
    // The last guard: an unknown option is quoted by the usage error, so the printed line is withheld.
    const option = a4e(["record", `--${KEY}`], proj, home);
    assert.equal(option.code, 2);
    assert.match(option.err, /<line withheld: safety scan found secret>/);
    assert.ok(!option.err.includes(KEY));
    const work = a4e(["work", "init", join(proj, KEY), "--id", "w2", "--type", "note"], proj, home);
    assert.equal(work.code, 2);
    assert.ok(!work.err.includes(KEY));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- fix round 2

// Ids that match the id patterns and the scanner's secret patterns.
const KEY_ID = ["sk", "ant", "api03", "zq7lm2vx9tpr4wyb8nck1hgd5fsj3aue6oixt0bn"].join("-");
const SLACK_ID = ["xoxb", "1234567890", "abcdefghijkl"].join("-");
const everything = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String) : []);

test("a run id the safety scan flags is refused by kind before anything is created", async () => {
  const { root, workDir, file } = project();
  try {
    const scores = file("out/a/scores.json", "1\n");
    for (const id of [KEY_ID, SLACK_ID]) {
      await assert.rejects(record(workDir, id, input(), [{ from: scores }]), (err) => {
        assert.ok(err instanceof SafetyError && err.refusal === true);
        assert.deepEqual(err.hits, [{ path: "the run id", kind: "secret", line: null }]);
        assert.ok(!err.message.includes(id), err.message);
        return true;
      });
    }
    assert.deepEqual(everything(join(workDir, "evidence")), [], "no staging folder, record or results folder");
    assert.deepEqual(readWork(workDir).runs, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the leftover sweep removes only names this tool makes, and skips an entry that is gone by the time it looks", async () => {
  const { root, workDir, file } = project();
  try {
    const results = join(workDir, "evidence", "results");
    const runs = join(workDir, "evidence", "runs");
    mkdirSync(results, { recursive: true });
    mkdirSync(runs, { recursive: true });
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const keep = [join(results, ".my notes.partial-eeeeeeeeeeee"), join(results, ".Upper.partial-eeeeeeeeeeee"), join(runs, "my notes.yaml.eeeeeeeeeeee.partial")];
    mkdirSync(keep[0]);
    mkdirSync(keep[1]);
    writeFileSync(keep[2], "mine\n");
    const swept = join(results, ".old-01.partial-cccccccccccc");
    mkdirSync(swept);
    for (const p of [...keep, swept]) utimesSync(p, old, old);
    await record(workDir, "base-01", input(), [{ from: file("out/a/scores.json", "1\n") }]);
    for (const p of keep) assert.ok(existsSync(p), p);
    assert.ok(!existsSync(swept));

    // Another process removes a leftover between the listing and the look at it.
    assert.doesNotThrow(() => removeLeftovers(join(workDir, "evidence"), "base-02", Date.now(), () => [".gone-01.partial-ffffffffffff", "gone-01.yaml.ffffffffffff.partial"]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("withheldLines splits lines as the scan does, so a lone CR cannot shift a hit onto the wrong line", () => {
  const out = withheldLines(`--x\r${KEY}\nnext`, checks);
  assert.ok(!out.includes(KEY), out);
  assert.match(out, /<line withheld: safety scan found secret>/);
  assert.ok(out.includes("--x") && out.includes("next"));
});

test("a4e record and a4e work init with an id the scan flags exit 1, print neither id, and create nothing", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-record-cli-")));
  const home = join(root, "home");
  const proj = join(root, "proj");
  try {
    mkdirSync(home);
    mkdirSync(proj);
    const workDir = initWork({ projectDir: proj, id: "w", type: "note", standard });
    writeFileSync(join(proj, "out.json"), "1\n");
    writeFileSync(join(proj, "run.yaml"), "command: python eval.py\nexit_code: 0\nrole: baseline\n");
    for (const id of [KEY_ID, SLACK_ID]) {
      const r = a4e(["record", "--work-dir", workDir, "--id", id, "--from", "run.yaml", "--output", "out.json"], proj, home);
      assert.equal(r.code, 1, r.err);
      assert.match(r.err, /the run id: secret/);
      assert.ok(!r.err.includes(id) && !r.out.includes(id));
      const w = a4e(["work", "init", ".", "--id", id, "--type", "note"], proj, home);
      assert.equal(w.code, 1, w.err);
      assert.match(w.err, /the contribution id: secret/);
      assert.ok(!w.err.includes(id) && !w.out.includes(id));
    }
    assert.deepEqual(everything(join(workDir, "evidence")), []);
    assert.deepEqual(readdirSync(join(proj, ".a4e", "work")), ["w"], "no work folder or staging folder was made");

    // A project folder whose own path the scan flags is the person's folder: the work folder is made, and the
    // printed path is withheld.
    const flagged = join(root, KEY_ID);
    mkdirSync(flagged);
    const made = a4e(["work", "init", ".", "--id", "ok", "--type", "note"], flagged, home);
    assert.equal(made.code, 0, made.err);
    assert.equal(made.out, "<line withheld: safety scan found secret>\n");
    assert.ok(existsSync(join(flagged, ".a4e", "work", "ok", "a4e.yaml")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- carried review fixes from task 29

// Ordinary run ids that hold a secret keyword followed, in a composed line, by a value with a digit.
const KEYWORD_IDS = ["gpt4-token", "run-2-secret", "2026-12-03-password", "v2-api-key"];

test("a clean run's success line is printed whole, also for ids that end in a secret keyword", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-record-cli-")));
  const home = join(root, "home");
  const proj = join(root, "proj");
  try {
    mkdirSync(home);
    mkdirSync(proj);
    writeFileSync(join(proj, "out.json"), "1\n");
    writeFileSync(join(proj, "run.yaml"), "command: python eval.py\nexit_code: 0\nrole: baseline\n");
    for (const id of KEYWORD_IDS) {
      const w = a4e(["work", "init", ".", "--id", id, "--type", "note"], proj, home);
      assert.equal(w.code, 0, w.err);
      const workDir = join(proj, ".a4e", "work", id);
      assert.equal(w.out, `${workDir}\n`, `work init prints the folder for ${id}`);
      const r = a4e(["record", "--work-dir", workDir, "--id", id, "--from", "run.yaml", "--output", "out.json"], proj, home);
      assert.equal(r.code, 0, r.err);
      assert.ok(!r.out.includes("withheld"), `${id}: ${r.out}`);
      assert.ok(r.out.includes(id), `${id} is printed`);
      assert.ok(r.out.includes(`evidence/runs/${id}.yaml`) && r.out.includes(`evidence/results/${id}/`), `${id}: both paths are printed`);
      assert.equal(r.err, "");
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the safety scan comes before usage checks in both commands: a malformed flagged id, or a flagged paper kind, exits 1 with the kind only", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-record-cli-")));
  const home = join(root, "home");
  const proj = join(root, "proj");
  // KEY has upper-case letters, so it is not a well-formed id, and it is a provider key.
  try {
    mkdirSync(home);
    mkdirSync(proj);
    const workDir = initWork({ projectDir: proj, id: "w", type: "note", standard });
    writeFileSync(join(proj, "out.json"), "1\n");
    writeFileSync(join(proj, "run.yaml"), "command: python eval.py\nexit_code: 0\nrole: baseline\n");

    await assert.rejects(record(workDir, KEY, input(), [{ from: join(proj, "out.json") }]),
      (err) => err instanceof SafetyError && /the run id: secret/.test(err.message) && !err.message.includes(KEY));
    assert.throws(() => initWork({ projectDir: join(proj, "missing"), id: KEY, type: "note", standard }),
      (err) => err.refusal === true && /the contribution id: secret/.test(err.message) && !err.message.includes(KEY));
    assert.throws(() => initWork({ projectDir: proj, id: "n", type: "note", paperKind: KEY, standard }),
      (err) => err.refusal === true && /the paper kind: secret/.test(err.message) && !err.message.includes(KEY));

    const cases = [
      ["record, malformed flagged id", ["record", "--work-dir", workDir, "--id", KEY, "--from", "run.yaml", "--output", "out.json"], /the run id: secret/],
      ["record, flagged id and a work folder that does not exist", ["record", "--work-dir", "missing", "--id", KEY, "--from", "run.yaml"], /the run id: secret/],
      ["record, flagged id and an input file that does not exist", ["record", "--work-dir", workDir, "--id", KEY, "--from", "missing.yaml"], /the run id: secret/],
      ["work init, malformed flagged id", ["work", "init", ".", "--id", KEY, "--type", "note"], /the contribution id: secret/],
      ["work init, flagged id and a project folder that does not exist", ["work", "init", "missing", "--id", KEY, "--type", "note"], /the contribution id: secret/],
      ["work init, flagged paper kind on a Note", ["work", "init", ".", "--id", "n", "--type", "note", "--paper-kind", KEY], /the paper kind: secret/]
    ];
    for (const [name, args, kind] of cases) {
      const r = a4e(args, proj, home);
      assert.equal(r.code, 1, `${name}: ${r.err}`);
      assert.match(r.err, kind, name);
      assert.ok(!r.err.includes(KEY) && !r.out.includes(KEY), name);
    }
    // Clean values reach the usage checks, which exit 2.
    const usage = a4e(["work", "init", ".", "--id", "n", "--type", "note", "--paper-kind", "survey"], proj, home);
    assert.equal(usage.code, 2);
    assert.match(usage.err, /paper_kind applies to a Paper only/);
    const malformed = a4e(["record", "--work-dir", workDir, "--id", "Not-An-Id", "--from", "run.yaml", "--output", "out.json"], proj, home);
    assert.equal(malformed.code, 2);
    assert.match(malformed.err, /is not a run id/);
    assert.deepEqual(readdirSync(join(proj, ".a4e", "work")), ["w"], "nothing was created");
    assert.deepEqual(everything(join(workDir, "evidence")), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the unavailable-type message is the bundle's one message, grammatical for a name that is not a type", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "a4e-record-cli-")));
  const home = join(root, "home");
  try {
    mkdirSync(home);
    const r = a4e(["work", "init", ".", "--id", "x", "--type", "nosuch"], root, home);
    assert.equal(r.code, 1);
    assert.equal(r.err, `a4e: ${checks.unavailableTypeMessage(standard, "nosuch")}\n`);
    assert.match(r.err, /^a4e: The type "nosuch" is not available in version \S+ of the A4E standard\. Available types: Note, Tutorial\.\n$/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
