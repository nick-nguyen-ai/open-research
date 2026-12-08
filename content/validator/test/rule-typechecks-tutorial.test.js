import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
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

// A clean run as the run wrapper writes it (a schema-valid live record): exit code 0, environment_clean true,
// listing each given output file with the hash of the given text.
function cleanRun(id, outputs, { exit = 0, clean = true } = {}) {
  return {
    id, recorded: "live", role: "other",
    observed: {
      command: "bash evidence/code/tutorial.sh",
      code: { repository: "https://example.com/demo.git", commit: "abc1234", dirty: false },
      runtime: "Python 3.12.3", started: "2026-11-30T10:00:00Z", ended: "2026-11-30T10:01:00Z",
      exit_code: exit, outputs: Object.entries(outputs).map(([path, text]) => ({ path, sha256: sha(text) }))
    },
    supplied: { environment_clean: clean }
  };
}
// The same run recorded after the fact: the exit code is the author's word.
function afterTheFact(id, outputs, { exit = 0 } = {}) {
  return {
    id, recorded: "after-the-fact", role: "other",
    observed: { outputs: Object.entries(outputs).map(([path, text]) => ({ path, sha256: sha(text) })) },
    supplied: { command: "bash evidence/code/tutorial.sh", exit_code: exit, environment_clean: true }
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
    "sudo -H pip install x", "sudo npm install -g left-pad", "RUN pip install x", "conda run -n env pip install x",
    // Another installer's pin syntax pins nothing: pip reads neither `x=1.2` nor `x@1.2`, npm not `x==1.2`.
    "pip install x=1.2", "pip install x@1.2", "npm install left-pad==1.3.0"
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

// I1: path, manifest and VCS installs pin nothing by themselves.
test("U3 fails a local, archive or unpinned VCS install that names no lock file", () => {
  for (const command of [
    "pip install .", "pip install -e .", "pip install -e evidence/code", "pip install --editable=.", "pip install git+https://github.com/o/r",
    "pip install 'demo @ git+https://github.com/o/r'", "pip install git+ssh://git@github.com/o/r.git", "conda install ./pkg.tar.bz2",
    "pip install ./dist/demo-1.2.3-py3-none-any.whl", "pip install https://example.com/demo.tar.gz", "npm install ./local-pkg",
    "npm install github:o/r", "npm install o/r", "npm install git+https://github.com/o/r.git", "npm install https://example.com/demo.tgz"
  ]) {
    const f = only(run({ text: body({ setup: fence("bash", command) }) }), "U3");
    assert.equal(f.length, 1, command);
    assert.match(f[0].message, /lock file|commit or tag/, command);
  }
});

test("U3 accepts a VCS install pinned to a commit or tag", () => {
  for (const command of [
    "pip install git+https://github.com/o/r@v1.2", "pip install 'demo @ git+https://github.com/o/r@0e9b8fb9'",
    "pip install git+ssh://git@github.com/o/r.git@v1.2.0#egg=demo", "npm install github:o/r#v1.2.0", "npm install git+https://github.com/o/r.git#0e9b8fb9"
  ]) assert.deepEqual(only(run({ text: body({ setup: fence("bash", command) }) }), "U3"), [], command);
});

test("U3 never echoes a URL, which may carry a token", () => {
  const f = only(run({ text: body({ setup: fence("bash", "pip install git+https://user:s3cr3t-token@example.com/o/r\npip install -r https://user:s3cr3t-token@example.com/r.txt") }) }), "U3");
  assert.equal(f.length, 2);
  for (const x of f) assert.doesNotMatch(`${x.message} ${x.fix}`, /s3cr3t|example\.com/);
});

// N1b (controller ruling): spec 8.5 "a lock file that the setup installs from". For pip, uv pip and conda the lock
// counts only when the install command itself takes it; npm, pnpm and yarn read their own lock, so naming it is enough.
test("U3 accepts a pip or conda local install only when the same command installs from a pinned lock file", () => {
  const pinnedReqs = { ...DEFAULT_FILES, "evidence/code/requirements.txt": "pandas==2.2.3\n" };
  const u3 = (setup, files = pinnedReqs) => only(run({ text: body({ setup }), files }), "U3");
  assert.deepEqual(u3(fence("bash", "pip install -r evidence/code/requirements.txt -e .")), []);
  assert.deepEqual(u3(fence("bash", "pip install -c evidence/code/requirements.txt .")), []);
  assert.deepEqual(u3(fence("bash", "conda install --file evidence/code/requirements.txt ./pkg.tar.bz2")), []);
  // A lock the command does not take does not excuse it: another command, prose, a comment, or a lock pip never reads.
  const other = u3(fence("bash", "pip install -r evidence/code/requirements.txt\npip install -e ."));
  assert.equal(other.length, 1);
  assert.match(other[0].message, /line 16 installs \./);
  assert.equal(u3(`Versions are pinned in \`evidence/code/requirements.txt\`.\n\n${fence("bash", "pip install .")}`).length, 1);
  assert.equal(u3(fence("bash", "pip install . # evidence/code/requirements.txt")).length, 1);
  for (const [lock, command] of [["uv.lock", "uv pip install ."], ["poetry.lock", "pip install -e ."], ["Pipfile.lock", "pip install ."],
    ["pdm.lock", "pip install ."], ["pylock.toml", "pip install ."], ["conda-lock.yml", "conda install ./pkg.tar.bz2"]]) {
    const files = { ...DEFAULT_FILES, [`evidence/code/${lock}`]: "version = 1\n" };
    assert.equal(u3(`The lock file is \`evidence/code/${lock}\`.\n\n${fence("bash", command)}`, files).length, 1, lock);
  }
  assert.equal(u3(fence("bash", "pip install -r evidence/code/uv.lock"), { ...DEFAULT_FILES, "evidence/code/uv.lock": "version = 1\n" }).length, 1, "pip does not read uv.lock");
  // npm, pnpm and yarn read their own lock: naming it in the Setup section is enough.
  const npmLock = { ...DEFAULT_FILES, "evidence/code/package-lock.json": "{}\n" };
  assert.deepEqual(u3(fence("bash", "npm install ./local-pkg # evidence/code/package-lock.json"), npmLock), []);
  // A lock file of another installer does not count.
  assert.equal(u3(`\`evidence/code/package-lock.json\`\n\n${fence("bash", "pip install .")}`, npmLock).length, 1);
  // A requirements file that pins nothing (empty, or local paths only) is no lock file, so the command fails.
  for (const text of ["# nothing yet\n\n", "-e .\n", "./vendor/pkg\n", "-e .\nhttps://example.com/demo.tar.gz\n"]) {
    const f = u3(fence("bash", "pip install -r evidence/code/requirements.txt -e ."), { ...DEFAULT_FILES, "evidence/code/requirements.txt": text });
    assert.equal(f.length, 1, text);
    assert.match(f[0].message, /pins nothing/, text);
  }
});

test("U3 reads uv pip sync, conda create --file and conda env create -f, and the lock each takes", () => {
  const u3 = (command, files) => only(run({ text: body({ setup: fence("bash", command) }), files: { ...DEFAULT_FILES, ...files } }), "U3");
  const reqs = (text) => ({ "evidence/code/requirements.txt": text });
  assert.deepEqual(u3("uv pip sync evidence/code/requirements.txt", reqs("pandas==2.2.3\n")), []);
  assert.match(u3("uv pip sync evidence/code/requirements.txt", reqs("pandas\n"))[0].message, /line 1 names pandas/);
  assert.equal(u3("uv pip sync", {}).length, 1, "no file named");
  const conda = (text) => ({ "evidence/code/conda.txt": text });
  assert.deepEqual(u3("conda create -n demo --file evidence/code/conda.txt", conda("numpy=1.26.4\n")), []);
  assert.equal(u3("conda create -n demo --file evidence/code/conda.txt", conda("numpy\n")).length, 1);
  assert.equal(u3("conda create -n demo numpy", {}).length, 1);
  const env = (deps) => ({ "evidence/code/environment.yml": `name: demo\nchannels: [conda-forge]\ndependencies:\n${deps}` });
  assert.deepEqual(u3("conda env create -f evidence/code/environment.yml", env("  - python=3.12.3\n  - numpy 1.26.4\n  - pip=24.2\n  - pip:\n      - pandas==2.2.3\n")), []);
  const unpinned = u3("conda env create --file evidence/code/environment.yml", env("  - python=3.12.3\n  - pip=24.2\n  - pip:\n      - pandas\n"));
  assert.equal(unpinned.length, 1);
  assert.match(unpinned[0].message, /environment\.yml, whose line 7 names pandas/);
  assert.match(u3("conda env create -f evidence/code/environment.yml", env("  - numpy\n"))[0].message, /line 4 names numpy/);
  assert.equal(u3("conda env create -n demo", {}).length, 1, "no file named");
});

// N3: an option with a separate value before the subcommand.
test("U3 reads an option with a separate value before the subcommand", () => {
  for (const command of ["npm --prefix ./app install left-pad", "pip --cache-dir /tmp/c install requests", "pip --log /tmp/l -q install requests"]) {
    assert.equal(only(run({ text: body({ setup: fence("bash", command) }) }), "U3").length, 1, command);
  }
  for (const command of ["npm --prefix ./app install left-pad@1.3.0", "pip --cache-dir /tmp/c install requests==2.32.3"]) {
    assert.deepEqual(only(run({ text: body({ setup: fence("bash", command) }) }), "U3"), [], command);
  }
});

test("U3 accepts an unpinned package that a constraints file of the command pins", () => {
  const files = { ...DEFAULT_FILES, "evidence/code/constraints.txt": "requests==2.32.3\n" };
  assert.deepEqual(only(run({ text: body({ setup: fence("bash", "pip install -c evidence/code/constraints.txt requests") }), files }), "U3"), []);
  assert.equal(only(run({ text: body({ setup: fence("bash", "pip install -c evidence/code/constraints.txt pandas") }), files }), "U3").length, 1);
});

// I2: a requirements file counts only when every requirement in it is pinned.
test("U3 fails a requirements file with an unpinned line", () => {
  const files = { ...DEFAULT_FILES, "evidence/code/requirements.txt": "# pinned by hand\nnumpy==2.1.0\npandas\n" };
  const f = only(run({ text: body({ setup: fence("bash", "pip install -r evidence/code/requirements.txt") }), files }), "U3");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /evidence\/code\/requirements\.txt/);
  assert.match(f[0].message, /line 3/);
  assert.match(f[0].message, /pandas/);
});

// A backslash at the end of a line, optionally followed by whitespace, joins the next line (pip itself needs the
// backslash last; U3 reads the line as the author meant it, and the clean run shows whether pip accepts it).
test("U3 joins a continued requirements line even with whitespace after the backslash", () => {
  const setup = fence("bash", "pip install -r evidence/code/requirements.txt");
  const u3 = (text) => only(run({ text: body({ setup }), files: { ...DEFAULT_FILES, "evidence/code/requirements.txt": text } }), "U3");
  assert.deepEqual(u3("pandas==2.2.3 \\ \n    --hash=sha256:aaaa\n"), []);
  assert.deepEqual(u3("pandas==2.2.3 \\\t\r\n    --hash=sha256:aaaa\r\n"), []);
  const f = u3("pandas \\ \n    --hash=sha256:aaaa\n");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /line 1 names pandas without an exact version/);
});

// N6: a PEP 751 lock (pylock.toml), which uv installs from, is read as TOML: every package has an exact version.
test("U3 reads a pylock.toml that the command installs from", () => {
  const PYLOCK = [
    'lock-version = "1.0"', 'created-by = "uv"', 'requires-python = ">=3.12"', "",
    "[[packages]]", 'name = "pandas"', 'version = "2.2.3"', 'index = "https://pypi.org/simple"',
    'sdist = { url = "https://files.example/pandas-2.2.3.tar.gz", hashes = { sha256 = "aaaa" } }',
    "wheels = [", '    { name = "pandas-2.2.3-cp312-none-any.whl", url = "https://files.example/p.whl", hashes = { sha256 = "bbbb" } },', "]", "",
    "[[packages]]", 'name = "demo"', 'directory = { path = ".", editable = true }', "",
    "[[packages]]", 'name = "tool"', "[packages.vcs]", 'type = "git"', 'url = "https://github.com/o/r"', 'commit-id = "0e9b8fb9"', ""
  ].join("\n");
  const u3 = (command, text, name = "pylock.toml") => only(run({ text: body({ setup: fence("bash", command) }), files: { ...DEFAULT_FILES, [`evidence/code/${name}`]: text } }), "U3");
  assert.deepEqual(u3("uv pip sync evidence/code/pylock.toml", PYLOCK), []);
  assert.deepEqual(u3("uv pip install -r evidence/code/pylock.dev.toml .", PYLOCK, "pylock.dev.toml"), []);
  const unpinned = u3("uv pip sync evidence/code/pylock.toml", PYLOCK.replace('version = "2.2.3"\n', ""));
  assert.equal(unpinned.length, 1);
  assert.match(unpinned[0].message, /pylock\.toml, whose line 6 names pandas without an exact version/);
  assert.match(u3("uv pip sync evidence/code/pylock.toml", PYLOCK.replace('commit-id = "0e9b8fb9"\n', ""))[0].message, /line 19 names tool, a VCS source with no commit-id/);
  assert.match(u3("uv pip sync evidence/code/pylock.toml", 'lock-version = "1.0"\n')[0].message, /pins nothing/);
  // Named in the Setup section but not taken by the command, it does not count (fix round 2).
  const mentioned = `The lock file is \`evidence/code/pylock.toml\`.\n\n${fence("bash", "uv pip install .")}`;
  assert.equal(only(run({ text: body({ setup: mentioned }), files: { ...DEFAULT_FILES, "evidence/code/pylock.toml": PYLOCK } }), "U3").length, 1);
});

test("U3 reads pip-compile output, markers, hashes and nested files, and follows a nested unpinned line", () => {
  const compiled = [
    "#", "# This file is autogenerated by pip-compile", "#", "--index-url https://pypi.org/simple", "",
    "pandas == 2.2.3 \\", "    --hash=sha256:aaaa \\", "    --hash=sha256:bbbb", "    # via -r requirements.in",
    "numpy==2.1.0 ; python_version >= \"3.10\"  # via pandas", "tzdata===2024.2", "demo @ git+https://github.com/o/r@v1.2",
    "-e .", "-r more.txt", ""
  ].join("\r\n");
  const setup = fence("bash", "pip install -r evidence/code/requirements.txt");
  const ok = { ...DEFAULT_FILES, "evidence/code/requirements.txt": compiled, "evidence/code/more.txt": "six==1.16.0\n" };
  assert.deepEqual(only(run({ text: body({ setup }), files: ok }), "U3"), []);
  const nested = { ...ok, "evidence/code/more.txt": "six\n" };
  const f = only(run({ text: body({ setup }), files: nested }), "U3");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /evidence\/code\/more\.txt/);
  assert.match(f[0].message, /line 1/);
  const missing = { ...DEFAULT_FILES, "evidence/code/requirements.txt": "-r ../../outside.txt\n" };
  assert.equal(only(run({ text: body({ setup }), files: missing }), "U3").length, 1, "a nested file outside evidence/code/");
  const vcs = { ...DEFAULT_FILES, "evidence/code/requirements.txt": "demo @ git+https://github.com/o/r\n" };
  assert.match(only(run({ text: body({ setup }), files: vcs }), "U3")[0].message, /line 1.*commit or tag/);
});

test("U3 reads a conda file: pinned specs or an explicit list pass, an unpinned spec fails", () => {
  const setup = fence("bash", "conda install --file evidence/code/conda.txt");
  const run1 = (text) => only(run({ text: body({ setup }), files: { ...DEFAULT_FILES, "evidence/code/conda.txt": text } }), "U3");
  assert.deepEqual(run1("numpy=1.26.4=py312h1\nconda-forge::pandas=2.2.3\n"), []);
  assert.deepEqual(run1("# platform: linux-64\n@EXPLICIT\nhttps://conda.anaconda.org/conda-forge/linux-64/numpy-1.26.4.conda\n"), []);
  assert.equal(run1("numpy\n").length, 1);
});

test("the template's Setup block passes with a pinned requirements file and fails with an unpinned one", () => {
  const template = readFileSync(join(STANDARD_DIR, "templates", "tutorial.md"), "utf8");
  const setup = /^## Setup\r?\n([\s\S]*?)^## /m.exec(template)[1];
  assert.match(setup, /evidence\/code\/requirements\.txt/);
  const files = (text) => ({ ...DEFAULT_FILES, "evidence/code/requirements.txt": text });
  assert.deepEqual(only(run({ text: body({ setup }), files: files("pandas==2.2.3\n") }), "U3"), []);
  assert.equal(only(run({ text: body({ setup }), files: files("pandas\n") }), "U3").length, 1);
});

test("U3 counts a lock path only inside evidence/code/", () => {
  const files = { ...DEFAULT_FILES, "x.txt": "x==1.2\n" };
  const f = only(run({ text: body({ setup: fence("bash", "pip install -r evidence/code/../../x.txt\npip install . # evidence/code/../../x.txt") }), files }), "U3");
  assert.equal(f.length, 2);
});

// M5: options before the subcommand, and an option's value attached to it.
test("U3 reads options before the subcommand and an attached short option value", () => {
  for (const command of ["pip --quiet install requests", "npm --silent install left-pad", "python -m pip -q install requests"]) {
    assert.equal(only(run({ text: body({ setup: fence("bash", command) }) }), "U3").length, 1, command);
  }
  const files = { ...DEFAULT_FILES, "evidence/code/requirements.txt": "pandas\n" };
  const f = only(run({ text: body({ setup: fence("bash", "pip install -revidence/code/requirements.txt") }), files }), "U3");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /pandas/);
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

test("U4 passes when any successful run that lists the file recorded its content", () => {
  const runs = { r0: cleanRun("r0", { [OUT]: "41 rows\n" }), r1: cleanRun("r1", { [OUT]: "42 rows\n" }) };
  assert.deepEqual(only(run({ runs }), "U4"), []);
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
    // With a scope the runner gives the rule only the changed contributions, so the rule itself runs U9.
    assert.equal(u9({ scope: { changed: new Set([id]), records: new Set() } }).length, 1, "this contribution changed");
    assert.equal(u9({ contributionDir: dir }).length, 1, "the --contribution folder");

    // Through the runner: a content root holding the Tutorial, checked with and without it in scope.changed.
    const root = mkdtempSync(join(tmpdir(), "a4e-tutorial-root-"));
    try {
      cpSync(dir, join(root, "contributions", id), { recursive: true });
      const through = (scope) => only(runValidation(root, { standardDir: STANDARD_DIR, today: TODAY, scope }), "U9");
      assert.deepEqual(through(null), [], "a whole content root with no scope");
      assert.deepEqual(through({ changed: new Set(["another"]), records: new Set() }), [], "another contribution changed");
      assert.deepEqual(through({ changed: new Set(), records: new Set([id]) }), [], "reached only by a record");
      assert.equal(through({ changed: new Set([id]), records: new Set() }).length, 1, "this contribution changed");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

// ---- U11.s ------------------------------------------------------------------------------------------

test("U11.s flags alt text Terminal output", () => {
  const files = { ...DEFAULT_FILES, "evidence/shot.png": Buffer.from("89504e470d0a1a0a", "hex") };
  const f = only(run({ text: body({ extra: "\n![Terminal output](evidence/shot.png)" }), files }), "U11.s");
  assert.equal(f.length, 1);
  assert.equal(f[0].line, 44, "the image line of the file: 6 lines of frontmatter, then line 38 of the body");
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

test("U12 needs a live record: an exit code the author supplied does not count, and the message says why", () => {
  const f = only(run({ runs: { r1: afterTheFact("r1", { [OUT]: "42 rows\n" }) } }), "U12");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /run wrapper/);
  assert.match(f[0].message, /"r1" was recorded after the fact/);
});

test("U12 fails when the clean run recorded other content for a file the Tutorial shows", () => {
  // U4 is satisfied by the after-the-fact record; the clean run wrote something else.
  const runs = { r1: cleanRun("r1", { [OUT]: "41 rows\n" }), r2: afterTheFact("r2", { [OUT]: "42 rows\n" }) };
  const f = run({ runs });
  assert.deepEqual(only(f, "U4"), []);
  const u12 = only(f, "U12");
  assert.equal(u12.length, 1);
  assert.match(u12[0].message, /run "r1" recorded other content for evidence\/results\/r1\/out\.txt/);
});

test("U12 needs a source file: a lock or requirements file alone is not one", () => {
  const files = { "evidence/code/requirements.txt": "pandas==2.2.3\n", "evidence/code/package-lock.json": "{}\n", [`evidence/${OUT}`]: "42 rows\n" };
  const f = only(run({ files }), "U12");
  assert.equal(f.length, 1);
  assert.match(f[0].message, /source file/);
  for (const name of ["tutorial.sh", "count.R", "Dockerfile", "query.sql", "steps.ipynb", "run.bat", "run.cmd", "Run.psm1", "model.sas",
    "fit.do", "fit.m", "main.tf", "main.go", "main.rs", "Main.java", "Main.kt", "Program.cs", "Main.scala", "fit.jl", "run.ps1"]) {
    assert.deepEqual(only(run({ files: { ...files, [`evidence/code/${name}`]: "x\n" } }), "U12"), [], name);
  }
});

// ---- through runValidation -------------------------------------------------------------------------

test("through runValidation, an unpinned install gives one U3 finding with a fix", () => {
  withDir({ text: body({ setup: fence("bash", "pip install requests") }) }, (dir) => {
    const found = only(runValidation(null, { contributionDir: dir, standardDir: STANDARD_DIR, today: TODAY }), "U3");
    assert.equal(found.length, 1);
    assert.equal(found[0].rule, "typechecks-tutorial");
    assert.equal(found[0].line, 15, "the command line of the file: 6 lines of frontmatter, then line 9 of the body");
    assert.ok(found[0].fix.length > 0);
  });
});

// A whole Tutorial, written from the template, with a schema-valid live run record: the validator reports nothing.
test("through runValidation, a complete schema-valid Tutorial gives no finding at all", () => {
  const frontmatter = {
    id: "count-rows", title: "Count the rows of a text file with Python", type: "tutorial",
    authors: [{ name: "Eval Author", handle: "eval-author", team: "Model Validation" }],
    category: "tooling", tags: ["python"], lifecycle: "published", created: "2026-12-01", updated: "2026-12-01",
    tools: [{ name: "Python", version: "3.12.3" }]
  };
  const STEP = "results/clean-01/step-1.txt";
  const CHECK = "results/clean-01/verify.txt";
  const text = [
    "## Outcome", "",
    "> **You will have:** a script that prints how many rows a text file holds.",
    "> **Why it matters:** you can check a data file's size before you load it.",
    "> **You should already know:** how to run a command in a terminal.",
    "> **Time:** 5 minutes.",
    "> **For:** analysts new to Python.", "",
    "The script prints the row count, for example `3 rows`.", "",
    "## Prerequisites", "", "You need Python 3.12.3 and no paid access.", "",
    "## Setup", "", "This block creates a fresh environment and installs from the lock file `evidence/code/requirements.txt`.", "",
    fence("bash", "python -m venv .venv\n. .venv/bin/activate\npip install -r evidence/code/requirements.txt"), "",
    "## Steps", "", "### 1. Count the rows", "", "Run the script on the sample file.", "",
    fence("bash", "python evidence/code/count.py sample.txt"), "", fence(`output file=${STEP}`, "3 rows"), "",
    "The count includes every line of the file.", "",
    "## Verify", "", "Run the check script, which passes when it prints `ok`.", "",
    fence("bash", "python evidence/code/count.py sample.txt --check"), "", fence(`output file=${CHECK}`, "ok: 3 rows"), "",
    "## Troubleshooting", "", "- **The file is not found:** run the command from the folder that holds `sample.txt`.", "",
    "## Tested on", "", "- Work: run clean-01 of commit abc1234", "- Environment: Ubuntu 24.04, Python 3.12.3", "- Date: 2026-12-01", "",
    "## Next steps", "", "- Count the columns of the same file next."
  ].join("\n");
  const outputs = { [STEP]: "3 rows\n", [CHECK]: "ok: 3 rows\n" };
  const files = {
    "evidence/code/count.py": "import sys\nprint(sum(1 for _ in open(sys.argv[1])), 'rows')\n",
    "evidence/code/requirements.txt": "pandas==2.2.3\n",
    ...Object.fromEntries(Object.entries(outputs).map(([p, t]) => [`evidence/${p}`, t]))
  };
  withDir({ frontmatter, text, runs: { "clean-01": cleanRun("clean-01", outputs) }, files }, (dir) => {
    assert.deepEqual(runValidation(null, { contributionDir: dir, standardDir: STANDARD_DIR, today: TODAY }), []);
  });
});
