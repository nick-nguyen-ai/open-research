import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import { check, CHECKS } from "../src/rules/typechecks/tutorial.js";
import { RULES, runValidation } from "../src/runner.js";
import { loadContribution } from "../src/load.js";
import { loadStandard } from "../src/standard.js";
import { STANDARD_DIR } from "./standard-dir.js";

const standard = loadStandard(STANDARD_DIR);
const TODAY = "2026-12-06";
const sha = (text) => createHash("sha256").update(text).digest("hex");
const fence = (info, text) => `\`\`\`${info}\n${text}\n\`\`\``;

const front = (extra = {}) => ({ id: "demo", type: "tutorial", title: "Count the rows of a file", ...extra });

// A clean run: exit code 0, environment_clean true, listing each given output file.
function cleanRun(id, outputs, { exit = 0, clean = true } = {}) {
  return {
    id, recorded: "live", role: "other",
    observed: { exit_code: exit, outputs: Object.entries(outputs).map(([path, text]) => ({ path, sha256: sha(text) })) },
    supplied: { environment_clean: clean }
  };
}

const OUT = "results/r1/out.txt";
const SETUP = fence("bash", "pip install demo==1.2.3");
const STEPS = `### 1. Count the rows\n\n${fence("bash", "python evidence/code/count.py")}\n\n${fence(`output file=${OUT}`, "42 rows")}\n`;
const VERIFY = "The count says 42 rows.";
const TESTED_ON = `- Work: run r1 of commit abc1234\n- Environment: Ubuntu 24.04, Python 3.12.3\n- Date: 2026-11-30`;

function body({ setup = SETUP, steps = STEPS, verify = VERIFY, testedOn = TESTED_ON, extra = "" } = {}) {
  return [
    "## Outcome", "You will have a row count.", "",
    "## Prerequisites", "Python 3.12.", "",
    "## Setup", setup, "",
    "## Steps", steps, "",
    "## Verify", verify, "",
    "## Troubleshooting", "None known.", "",
    "## Tested on", testedOn, "",
    "## Next steps", "Count columns next.", extra
  ].join("\n");
}

const DEFAULT_FILES = { "evidence/code/count.py": "print('42 rows')\n", [`evidence/${OUT}`]: "42 rows\n" };
const DEFAULT_RUNS = { r1: cleanRun("r1", { [OUT]: "42 rows\n" }) };

// files: path relative to the contribution folder, string or Buffer.
function withDir({ frontmatter = front(), text = body(), runs = DEFAULT_RUNS, files = DEFAULT_FILES } = {}, fn) {
  const dir = mkdtempSync(join(tmpdir(), "a4e-tutorial-"));
  try {
    mkdirSync(join(dir, "evidence"), { recursive: true });
    writeFileSync(join(dir, "index.md"), `---\n${stringify(frontmatter)}---\n\n${text}\n`);
    for (const [id, record] of Object.entries(runs)) {
      mkdirSync(join(dir, "evidence", "runs"), { recursive: true });
      writeFileSync(join(dir, "evidence", "runs", `${id}.yaml`), stringify(record));
    }
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
// By default a single folder is checked, as `--contribution` and the plugin do.
const run = (opts, ctx = {}) => withDir(opts, (dir) => check(loadContribution(dir), { standard, today: TODAY, contributionDir: dir, ...ctx }));
const only = (findings, id) => findings.filter((f) => f.check === id);

test("the rule exports CHECKS for the five Tutorial script checks and is registered", () => {
  assert.deepEqual(CHECKS, ["U3", "U4", "U9", "U11.s", "U12"]);
  assert.ok(RULES.some((r) => r.CHECKS === CHECKS && r.check === check));
});

test("a complete Tutorial passes every Tutorial check", () => {
  assert.deepEqual(run(), []);
});

test("only a Tutorial is checked", () => {
  assert.deepEqual(run({ frontmatter: front({ type: "note" }), text: "No sections.", runs: {}, files: {} }), []);
});

// ---- U3 --------------------------------------------------------------------------------------------

test("U3 fails an unrelated lockfile with an unpinned install", () => {
  const setup = `The lock file is \`evidence/code/requirements.lock\`.\n\n${fence("bash", "pip install requests")}`;
  const files = { ...DEFAULT_FILES, "evidence/code/requirements.lock": "requests==2.32.3\n" };
  const f = only(run({ text: body({ setup }), files }), "U3");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /requests/);
  assert.ok(f[0].fix);
});

test("U3 passes pip install x==1.2", () => {
  assert.deepEqual(only(run({ text: body({ setup: fence("bash", "pip install x==1.2") }) }), "U3"), []);
});

test("U3 accepts the pinned forms of every installer it reads", () => {
  for (const command of [
    "uv pip install x==1.2", "python -m pip install 'x[extra]==1.2' y==2.0.1", "npm install left-pad@1.3.0", "npm i @scope/pkg@2.0.1",
    "pnpm add left-pad@1.3.0", "yarn add left-pad@1.3.0", "conda install numpy=1.26.4", "conda install -c conda-forge numpy==1.26.4",
    "$ pip install --upgrade pip==24.0 && pip install x==1.2"
  ]) assert.deepEqual(only(run({ text: body({ setup: fence("bash", command) }) }), "U3"), [], command);
});

test("U3 flags each unpinned form, one finding per command", () => {
  for (const command of [
    "pip install x", "pip install 'x>=1.2'", "pip install x~=1.2", "uv pip install x", "npm install left-pad", "npm i @scope/pkg",
    "pnpm add left-pad@^1.3.0", "yarn add left-pad@latest", "conda install numpy", "conda install numpy=1.26.*", "pip install x==1.2 y",
    "sudo -H pip install x", "sudo npm install -g left-pad", "RUN pip install x", "conda run -n env pip install x"
  ]) {
    const f = only(run({ text: body({ setup: fence("bash", command) }) }), "U3");
    assert.equal(f.length, 1, command);
  }
});

test("U3 accepts an install from a lock file under evidence/code/ that exists, and refuses one that does not", () => {
  const lock = { ...DEFAULT_FILES, "evidence/code/requirements.lock": "x==1.2\n" };
  const fromLock = fence("bash", "pip install -r evidence/code/requirements.lock");
  assert.deepEqual(only(run({ text: body({ setup: fromLock }), files: lock }), "U3"), []);
  assert.equal(only(run({ text: body({ setup: fromLock }) }), "U3").length, 1, "the lock file is missing");
  assert.equal(only(run({ text: body({ setup: fence("bash", "pip install -r requirements.txt") }) }), "U3").length, 1, "not under evidence/code/");
  const npmLock = { ...DEFAULT_FILES, "evidence/code/package-lock.json": "{}\n" };
  const npm = `Install from \`evidence/code/package-lock.json\`:\n\n${fence("bash", "cd evidence/code && npm install")}`;
  assert.deepEqual(only(run({ text: body({ setup: npm }), files: npmLock }), "U3"), []);
  assert.equal(only(run({ text: body({ setup: fence("bash", "npm install") }) }), "U3").length, 1, "no lock file named");
  const yarnLock = { ...DEFAULT_FILES, "evidence/code/yarn.lock": "# yarn lockfile v1\n" };
  assert.deepEqual(only(run({ text: body({ setup: fence("bash", "cd evidence/code/ && yarn install # evidence/code/yarn.lock") }), files: yarnLock }), "U3"), []);
});

test("U3 does not let another installer's lock file excuse a manifest install", () => {
  const files = { ...DEFAULT_FILES, "evidence/code/requirements.lock": "x==1.2\n" };
  const setup = fence("bash", "pip install -r evidence/code/requirements.lock\nnpm install");
  const f = only(run({ text: body({ setup }), files }), "U3");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /package-lock\.json/);
});

test("U3 reads install commands in code, not in prose", () => {
  const setup = `We do not pip install anything by hand.\n\n${fence("bash", "pip install x==1.2")}`;
  assert.deepEqual(only(run({ text: body({ setup }) }), "U3"), []);
  assert.equal(only(run({ text: body({ setup: "Run `pip install x` first." }) }), "U3").length, 1);
});

// ---- U4 --------------------------------------------------------------------------------------------

test("U4 fails an output example without the output tag", () => {
  const steps = `### 1. Count the rows\n\n${fence("bash", "python evidence/code/count.py")}\n\n${fence("", "42 rows")}\n`;
  const f = only(run({ text: body({ steps }) }), "U4");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /output file=/);
  assert.ok(f[0].fix);
  const text = `### 1. Count the rows\n\n${fence("bash", "python evidence/code/count.py")}\n\n${fence("text", "42 rows")}\n`;
  assert.equal(only(run({ text: body({ steps: text }) }), "U4").length, 1, "text is not a language");
});

test("U4 fails when the output block differs from the file", () => {
  const steps = `### 1. Count the rows\n\n${fence(`output file=${OUT}`, "41 rows")}\n`;
  const f = only(run({ text: body({ steps }) }), "U4");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /differs/);
  assert.doesNotMatch(f[0].message, /41 rows|42 rows/, "the message does not echo content");
});

test("U4 compares after normalising line endings and one trailing newline, and reads an indented fence in a list", () => {
  const files = { ...DEFAULT_FILES, [`evidence/${OUT}`]: "42 rows\r\nok\r\n" };
  const runs = { r1: cleanRun("r1", { [OUT]: "42 rows\nok\n" }) };
  const steps = `1. Count the rows.\n\n   \`\`\`output file=${OUT}\n   42 rows\n   ok\n   \`\`\`\n`;
  assert.deepEqual(only(run({ text: body({ steps }), files, runs }), "U4"), []);
});

test("U4 fails when the file is not an output of a successful run", () => {
  const failed = { r1: cleanRun("r1", { [OUT]: "42 rows\n" }, { exit: 1 }) };
  const f = only(run({ runs: failed }), "U4");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /exit/);
  const unlisted = { r1: cleanRun("r1", { "results/r1/other.txt": "x\n" }) };
  const files = { ...DEFAULT_FILES, "evidence/results/r1/other.txt": "x\n" };
  assert.equal(only(run({ runs: unlisted, files }), "U4").length, 1);
  assert.equal(only(run({ runs: {} }), "U4").length, 1);
});

test("U4 fails when the file is missing or changed after the run", () => {
  const steps = `### 1. Count\n\n${fence("output file=results/r1/none.txt", "42 rows")}\n`;
  assert.match(only(run({ text: body({ steps }) }), "U4")[0].message, /does not exist/);
  const changed = { r1: cleanRun("r1", { [OUT]: "41 rows\n" }) };
  assert.match(only(run({ runs: changed }), "U4")[0].message, /changed/);
});

test("U4 reads the Verify section too, and leaves other sections alone", () => {
  const verify = `Check the count.\n\n${fence("", "42 rows")}`;
  assert.equal(only(run({ text: body({ verify }) }), "U4").length, 1);
  assert.deepEqual(only(run({ text: body({ extra: `\n${fence("", "anything")}` }) }), "U4"), []);
});

// ---- U9 --------------------------------------------------------------------------------------------

test("U9 fails a future tested-on date", () => {
  const f = only(run({ text: body({ testedOn: TESTED_ON.replace("2026-11-30", "2026-12-07") }) }), "U9");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /after today/);
  assert.ok(f[0].fix);
});

test("U9 fails a date 200 days old", () => {
  // 200 days before 2026-12-06.
  const f = only(run({ text: body({ testedOn: TESTED_ON.replace("2026-11-30", "2026-05-20") }) }), "U9");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /6 months/);
  assert.deepEqual(only(run({ text: body({ testedOn: TESTED_ON.replace("2026-11-30", "2026-06-06") }) }), "U9"), [], "exactly 6 months passes");
});

test("U9 fails without an Environment line", () => {
  const f = only(run({ text: body({ testedOn: "- Work: run r1\n- Date: 2026-11-30" }) }), "U9");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /Environment:/);
});

test("U9 fails a date that is not YYYY-MM-DD", () => {
  assert.equal(only(run({ text: body({ testedOn: TESTED_ON.replace("2026-11-30", "30 Nov 2026") }) }), "U9").length, 1);
});

test("U9 gives nothing outside scope", () => {
  const future = body({ testedOn: TESTED_ON.replace("2026-11-30", "2027-01-01") });
  withDir({ text: future }, (dir) => {
    const c = loadContribution(dir);
    const id = c.contributions[0].dirName;
    const u9 = (ctx) => only(check(c, { standard, today: TODAY, scope: null, contributionDir: null, ...ctx }), "U9");
    assert.deepEqual(u9({}), [], "a whole content root with no scope");
    assert.deepEqual(u9({ scope: { changed: new Set(["another"]), records: new Set() } }), [], "another contribution changed");
    assert.equal(u9({ scope: { changed: new Set([id]), records: new Set() } }).length, 1, "this contribution changed");
    assert.equal(u9({ contributionDir: dir }).length, 1, "the --contribution folder");
  });
});

// ---- U11.s ------------------------------------------------------------------------------------------

test("U11.s flags alt text Terminal output", () => {
  const files = { ...DEFAULT_FILES, "evidence/shot.png": Buffer.from("89504e470d0a1a0a", "hex") };
  const f = only(run({ text: body({ extra: "\n![Terminal output](evidence/shot.png)" }), files }), "U11.s");
  assert.equal(f.length, 1);
  assert.ok(f[0].line > 0);
  assert.ok(f[0].fix);
  for (const alt of ["Code of the script", "the console after step 2"]) {
    assert.equal(only(run({ text: body({ extra: `\n![${alt}](evidence/shot.png)` }), files }), "U11.s").length, 1, alt);
  }
  assert.deepEqual(only(run({ text: body({ extra: "\n![A bar chart of rows per file](evidence/shot.png)" }), files }), "U11.s"), []);
});

// ---- U12 --------------------------------------------------------------------------------------------

test("U12 fails when no run has environment_clean true", () => {
  const f = only(run({ runs: { r1: cleanRun("r1", { [OUT]: "42 rows\n" }, { clean: false }) } }), "U12");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /environment_clean/);
  assert.ok(f[0].fix);
});

test("U12 fails when evidence/code holds only an empty file", () => {
  const files = { "evidence/code/count.py": "", [`evidence/${OUT}`]: "42 rows\n" };
  const f = only(run({ files }), "U12");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /evidence\/code\//);
  assert.equal(only(run({ files: { [`evidence/${OUT}`]: "42 rows\n" } }), "U12").length, 1, "no evidence/code/ at all");
});

const THREE = ["results/r1/a.txt", "results/r1/b.txt", "results/r1/c.txt"];
const threeSteps = THREE.map((p, i) => `### ${i + 1}. Write file ${i + 1}\n\n${fence("bash", `python evidence/code/count.py ${i}`)}\n\n${fence(`output file=${p}`, `out ${i}`)}\n`).join("\n");
const threeFiles = { "evidence/code/count.py": "print(1)\n", ...Object.fromEntries(THREE.map((p, i) => [`evidence/${p}`, `out ${i}\n`])) };

test("U12 passes when one clean run lists the outputs of three output-producing steps", () => {
  const runs = { r1: cleanRun("r1", Object.fromEntries(THREE.map((p, i) => [p, `out ${i}\n`]))) };
  assert.deepEqual(run({ text: body({ steps: threeSteps }), runs, files: threeFiles }), []);
});

test("U12 fails when those outputs are split across two clean runs", () => {
  const runs = {
    r1: cleanRun("r1", { [THREE[0]]: "out 0\n", [THREE[1]]: "out 1\n" }),
    r2: cleanRun("r2", { [THREE[2]]: "out 2\n" })
  };
  const f = run({ text: body({ steps: threeSteps }), runs, files: threeFiles });
  assert.deepEqual(only(f, "U4"), [], "each file is the output of a successful run");
  const u12 = only(f, "U12");
  assert.equal(u12.length, 1);
  assert.match(u12[0].message, /split/);
  assert.match(u12[0].message, /results\/r1\/c\.txt/);
});

test("U12 needs a live record: an exit code the author supplied does not count", () => {
  const record = { id: "r1", recorded: "after-the-fact", role: "other", observed: { outputs: [{ path: OUT, sha256: sha("42 rows\n") }] }, supplied: { command: "bash t.sh", exit_code: 0, environment_clean: true } };
  assert.equal(only(run({ runs: { r1: record } }), "U12").length, 1);
});

// ---- through runValidation -------------------------------------------------------------------------

test("through runValidation, an unpinned install gives one U3 finding with a fix", () => {
  withDir({ text: body({ setup: fence("bash", "pip install requests") }) }, (dir) => {
    const found = only(runValidation(null, { contributionDir: dir, standardDir: STANDARD_DIR, today: TODAY }), "U3");
    assert.equal(found.length, 1);
    assert.equal(found[0].rule, "typechecks-tutorial");
    assert.ok(found[0].line > 0);
    assert.ok(found[0].fix.length > 0);
  });
});
