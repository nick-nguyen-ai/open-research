// The a4e command. Most tests run the script with process.execPath, as a user's shell would, against a temp
// A4E_HOME; nothing here calls the real gh, git config or claude. The commands that need git run in-process
// with an injected fake exec.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isOwnershipRefusal, quoteName, run } from "../bin/a4e.mjs";

// A child environment without the caller's EVAL_A4E_* and A4E_HOME, so a developer's shell cannot redirect the A4E home.
const cleanEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$)/i.test(k))), ...extra });

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const FIXTURES = fileURLToPath(new URL("../../../../content/validator/test/fixtures/", import.meta.url));
const VALID_NOTE = join(FIXTURES, "valid-root", "contributions", "prompt-cache-evals");
const SHORT_NOTE = join(FIXTURES, "broken-root", "contributions", "short-note");

const temp = () => mkdtempSync(join(tmpdir(), "a4e-cli-"));

// Runs bin/a4e.mjs of `pluginDir` in a child process with a temp A4E_HOME.
function a4e(args, { pluginDir = PLUGIN, cwd, home } = {}) {
  const ownHome = home ?? temp();
  const r = spawnSync(process.execPath, [join(pluginDir, "bin", "a4e.mjs"), ...args], {
    cwd, encoding: "utf8", env: cleanEnv({ A4E_HOME: ownHome })
  });
  if (!home) rmSync(ownHome, { recursive: true, force: true });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test("the plugin package.json declares the a4e bin and the script starts with a node shebang", () => {
  const pkg = JSON.parse(readFileSync(join(PLUGIN, "package.json"), "utf8"));
  assert.deepEqual(pkg.bin, { a4e: "bin/a4e.mjs" });
  assert.ok(readFileSync(join(PLUGIN, "bin", "a4e.mjs"), "utf8").startsWith("#!/usr/bin/env node\n"));
});

test("--help lists every command and exits 0; no command or an unknown one exits 2", () => {
  const help = a4e(["--help"]);
  assert.equal(help.code, 0);
  for (const word of ["check", "show", "fingerprint", "scan", "history <dir|file> [--max <n>]", "code-version --result <file> --code <file> [--code <file>]...", "--numbered", "--head <n>", "config set platform", "config get", "work init <project-dir>", "record --work-dir <dir>", "--derived-from", "--help"]) {
    assert.ok(help.out.includes(word), `help names ${word}`);
  }
  assert.equal(a4e([]).code, 2);
  const unknown = a4e(["frobnicate"]);
  assert.equal(unknown.code, 2);
  assert.match(unknown.err, /unknown command "frobnicate"/);
  for (const args of [["record", "--help"], ["show", "-h"], ["review", "prepare", "--help"], ["submit", "x", "--dry-run", "--help"]]) {
    const r = a4e(args);
    assert.equal(r.code, 0, `${args.join(" ")}: ${r.err}`);
    assert.equal(r.out, help.out, args.join(" "));
  }
  assert.equal(a4e(["show", "--", "--help"]).code, 2, "after --, --help is a file name");
});

test("a4e check prints each finding with a fix, using the plugin's standard", () => {
  const r = a4e(["check", SHORT_NOTE]);
  assert.equal(r.code, 1);
  assert.match(r.err, /problem\(s\) found/);
  const fixes = r.err.split("\n").filter((l) => l.trim().startsWith("fix: "));
  assert.ok(fixes.length > 0);
  const json = a4e(["check", SHORT_NOTE, "--json"]);
  assert.equal(json.code, 1);
  const parsed = JSON.parse(json.out);
  assert.ok(parsed.findings.length > 0);
  for (const f of parsed.findings) assert.ok(f.fix && f.fix.length > 0, `${f.rule} has a fix`);
});

test("a4e check on a clean Note exits 0", () => {
  const r = a4e(["check", VALID_NOTE]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /passed/);
  assert.equal(a4e(["check", VALID_NOTE, "--json"]).out.includes('"findings": []'), true);
});

test("a4e check on a folder that is missing or not given is a usage error", () => {
  assert.equal(a4e(["check"]).code, 2);
  const missing = a4e(["check", join(tmpdir(), "a4e-does-not-exist-folder")]);
  assert.equal(missing.code, 2);
  assert.match(missing.err, /not a folder/);
});

test("a4e check on a technical report prints the unavailable-type message and exits 1", () => {
  const work = temp();
  try {
    const dir = join(work, "a-report");
    cpSync(VALID_NOTE, dir, { recursive: true });
    const index = join(dir, "index.md");
    writeFileSync(index, readFileSync(index, "utf8").replace("type: note", "type: technical-report"));
    const r = a4e(["check", dir]);
    assert.equal(r.code, 1);
    assert.match(r.err, /Technical reports are not available in version \d{4}\.\d+\.\d+ of the A4E standard\. Available types: Note, Tutorial\./);
    const json = JSON.parse(a4e(["check", dir, "--json"]).out);
    assert.equal(json.findings.length, 1);
    assert.equal(json.findings[0].check, "C-S1", "reported as the bundle's schema rule reports it, as CI does");
    assert.match(json.findings[0].message, /Technical reports are not available/);
    assert.ok(json.findings[0].fix);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e check works with only the plugin folder present (N04)", () => {
  const root = temp();
  try {
    const copy = join(root, "installed", "a4e");
    mkdirSync(copy, { recursive: true });
    for (const name of readdirSync(PLUGIN)) {
      if (["test", "node_modules"].includes(name)) continue;
      cpSync(join(PLUGIN, name), join(copy, name), { recursive: true });
    }
    const work = join(root, "elsewhere");
    mkdirSync(work);
    const note = join(work, "short-note");
    cpSync(SHORT_NOTE, note, { recursive: true });
    const bad = a4e(["check", note], { pluginDir: copy, cwd: work });
    assert.equal(bad.code, 1, bad.err);
    assert.match(bad.err, /fix: /);
    assert.doesNotMatch(bad.err, /Cannot find|ERR_MODULE_NOT_FOUND/);
    const good = join(work, "prompt-cache-evals");
    cpSync(VALID_NOTE, good, { recursive: true });
    assert.equal(a4e(["check", good], { pluginDir: copy, cwd: work }).code, 0);
    assert.equal(a4e(["fingerprint", good], { pluginDir: copy, cwd: work }).code, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const KEY = ["sk", "ant", "api03", "Zq7Lm2Vx9TpR4wYb8NcK1hGd5FsJ3aUe6OiXt0Bn"].join("-");

test("a4e show prints a clean file, and refuses a file with an API key without printing it", () => {
  const work = temp();
  try {
    writeFileSync(join(work, "clean.md"), "# Notes\n\nNothing secret here.\n");
    writeFileSync(join(work, "leaky.md"), `# Notes\n\napi_key = "${KEY}"\n`);
    const clean = a4e(["show", join(work, "clean.md")]);
    assert.equal(clean.code, 0);
    assert.equal(clean.out, "# Notes\n\nNothing secret here.\n");
    const leaky = a4e(["show", join(work, "leaky.md")]);
    assert.equal(leaky.code, 1);
    assert.equal(leaky.out, "");
    assert.match(leaky.err, /leaky\.md: not shown, safety scan found secret on line 3/);
    assert.ok(!leaky.err.includes(KEY) && !leaky.err.includes("sk-ant"));
    assert.ok(!leaky.err.includes("Notes"), "no other content leaks");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e show on a .png prints its type and size only", () => {
  const work = temp();
  try {
    const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 7)]);
    writeFileSync(join(work, "plot.png"), bytes);
    const r = a4e(["show", join(work, "plot.png")]);
    assert.equal(r.code, 0);
    assert.match(r.out, /plot\.png: image\/png, 32 bytes, content not shown/);
    assert.ok(!r.out.includes("\x89"));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e scan's pass line counts only the files it read, and names the images it did not read apart", () => {
  const work = temp();
  try {
    const bytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24, 7)]);
    writeFileSync(join(work, "plot.png"), bytes);
    writeFileSync(join(work, "a.md"), "fine\n");
    writeFileSync(join(work, "b.md"), "fine\n");
    const r = a4e(["scan", work]);
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out, "safety scan: nothing found in 2 files; 1 image not read (the scan reads text only)\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e show on a missing file or no file is a usage error", () => {
  assert.equal(a4e(["show"]).code, 2);
  const r = a4e(["show", join(tmpdir(), "a4e-no-such-file.md")]);
  assert.equal(r.code, 2);
  assert.match(r.err, /is not a file/);
});

test("a4e fingerprint prints the v1 fingerprint of a folder and is stable", () => {
  const a = a4e(["fingerprint", VALID_NOTE]);
  assert.equal(a.code, 0);
  assert.match(a.out, /^v1:[0-9a-f]{64}\n$/);
  assert.equal(a4e(["fingerprint", VALID_NOTE]).out, a.out);
  assert.equal(a4e(["fingerprint"]).code, 2);
});

test("a4e scan reports kind and line per hit, never the matched text, and exits 1 on any hit", () => {
  const work = temp();
  try {
    writeFileSync(join(work, "ok.md"), "fine\n");
    writeFileSync(join(work, "bad.md"), `x\ntoken: "${KEY}"\n`);
    const clean = a4e(["scan", join(work, "ok.md")]);
    assert.equal(clean.code, 0);
    assert.equal(clean.out, "safety scan: nothing found in 1 file\n", "a pass says so in one line");
    const bad = a4e(["scan", join(work, "ok.md"), join(work, "bad.md")]);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /bad\.md: secret on line 2/);
    assert.ok(!bad.out.includes("nothing found"), "no pass line after a hit");
    assert.ok(!bad.out.includes(KEY) && !bad.err.includes(KEY));
    const folder = a4e(["scan", work]);
    assert.equal(folder.code, 1);
    assert.match(folder.out, /bad\.md: secret on line 2/);
    assert.equal(a4e(["scan"]).code, 2);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// In-process runs for the commands that call git.
// A git call's sub-command and arguments: after `-C <dir>` and the guards (`--no-optional-locks`, each `-c x=y`).
function gitCommand(args) {
  let i = args[0] === "-C" ? 2 : 0;
  while (args[i] === "--no-optional-locks" || args[i] === "-c") i += args[i] === "-c" ? 2 : 1;
  return args.slice(i);
}

function io() {
  const out = [];
  const err = [];
  return { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) }, text: () => ({ out: out.join(""), err: err.join("") }) };
}

test("a4e config set platform stores a repository with an origin, config get prints it, a bad path is refused", async () => {
  const home = temp();
  const repo = join(home, "platform");
  // git prints the top level with forward slashes, whatever the platform
  const good = async (cmd, args) => {
    assert.equal(cmd, "git");
    assert.equal(args[0], "-C");
    if (gitCommand(args).join(" ") === "rev-parse --show-toplevel") return { stdout: `${args[1].replaceAll("\\", "/")}\n` };
    assert.deepEqual(gitCommand(args), ["remote", "get-url", "origin"]);
    return { stdout: "https://example.test/p.git\n" };
  };
  try {
    const none = io();
    assert.equal(await run(["config", "get"], { ...none, home, exec: good }), 0);
    assert.match(none.text().out, /platform: \(not set\)/);
    const set = io();
    assert.equal(await run(["config", "set", "platform", repo], { ...set, home, exec: good }), 0);
    assert.equal(JSON.parse(readFileSync(join(home, ".a4e", "config.json"), "utf8")).platform, repo);
    const got = io();
    assert.equal(await run(["config", "get"], { ...got, home, exec: good }), 0);
    assert.match(got.text().out, new RegExp(`platform: ${repo.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}`));
    const bad = io();
    const refuse = async () => { throw new Error("fatal: No such remote 'origin'"); };
    assert.equal(await run(["config", "set", "platform", join(home, "other")], { ...bad, home, exec: refuse }), 2);
    assert.ok(bad.text().err.includes(join(home, "other")));
    assert.equal(JSON.parse(readFileSync(join(home, ".a4e", "config.json"), "utf8")).platform, repo);
    assert.equal(await run(["config", "set", "nothing", "x"], { ...io(), home, exec: good }), 2);
    assert.equal(await run(["config", "set", "platform"], { ...io(), home, exec: good }), 2);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("config get through the script reads only A4E_HOME, never the real home", () => {
  const home = temp();
  try {
    const r = a4e(["config", "get"], { home });
    assert.equal(r.code, 0);
    assert.match(r.out, /platform: \(not set\)/);
    assert.equal(existsSync(join(home, ".a4e", "config.json")), false, "reading creates nothing");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});


test("a4e show reports a file with a text name but binary content as binary, never printing its bytes", () => {
  const work = temp();
  try {
    writeFileSync(join(work, "nul.md"), Buffer.from([0x61, 0x62, 0x00, 0x01, 0xff, 0xfe]));
    const nul = a4e(["show", join(work, "nul.md")]);
    assert.equal(nul.code, 0);
    assert.equal(nul.out, `${join(work, "nul.md")}: binary data, 6 bytes, content not shown\n`);
    writeFileSync(join(work, "latin.txt"), Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
    assert.match(a4e(["show", join(work, "latin.txt")]).out, /binary data, 5 bytes, content not shown/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e show prints a text file that has no extension", () => {
  const work = temp();
  try {
    writeFileSync(join(work, "noext"), "plain words\n");
    const r = a4e(["show", join(work, "noext")]);
    assert.equal(r.code, 0);
    assert.equal(r.out, "plain words\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a type named like an object property is refused with findings, not a crash", () => {
  const work = temp();
  try {
    for (const type of ["toString", "constructor"]) {
      const dir = join(work, type, "prompt-cache-evals");
      cpSync(VALID_NOTE, dir, { recursive: true });
      const index = join(dir, "index.md");
      writeFileSync(index, readFileSync(index, "utf8").replace("type: note", `type: ${type}`));
      const text = a4e(["check", dir]);
      assert.equal(text.code, 1);
      assert.doesNotMatch(text.err, /TypeError|at .*\.js:\d+/);
      const json = a4e(["check", dir, "--json"]);
      assert.equal(json.code, 1);
      const findings = JSON.parse(json.out).findings;
      assert.ok(findings.length > 0 && findings.every((f) => f.fix));
      assert.ok(findings.some((f) => /type/.test(f.message)));
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("an unknown option exits 2 naming it, and -- lets a path start with a dash", () => {
  const bad = a4e(["fingerprint", "--bogus", VALID_NOTE]);
  assert.equal(bad.code, 2);
  assert.match(bad.err, /unknown option --bogus/);
  for (const args of [["check", "--bogus", VALID_NOTE], ["show", "--bogus", "x"], ["scan", "--bogus", "x"], ["config", "get", "--bogus"]]) {
    const r = a4e(args);
    assert.equal(r.code, 2, args.join(" "));
    assert.match(r.err, /unknown option --bogus/);
  }
  const work = temp();
  try {
    writeFileSync(join(work, "-weird.md"), "dash name\n");
    const r = a4e(["show", "--", "-weird.md"], { cwd: work });
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out, "dash name\n");
    assert.equal(a4e(["scan", "--", "-weird.md"], { cwd: work }).code, 0);
    assert.equal(a4e(["fingerprint", "--", VALID_NOTE]).code, 0);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("scanning a folder skips .git and node_modules", () => {
  const work = temp();
  try {
    for (const skipped of [".git", "node_modules", join("pkg", "node_modules")]) {
      mkdirSync(join(work, skipped), { recursive: true });
      writeFileSync(join(work, skipped, "leak.md"), `token: "${KEY}"\n`);
    }
    writeFileSync(join(work, "fine.md"), "fine\n");
    const r = a4e(["scan", work]);
    assert.equal(r.code, 0, r.out + r.err);
    assert.equal(r.out, "safety scan: nothing found in 1 file\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a plugin folder with no standard is a configuration error, exit 2", () => {
  const root = temp();
  try {
    const copy = join(root, "a4e");
    mkdirSync(copy);
    for (const name of readdirSync(PLUGIN)) {
      if (["test", "node_modules", "standard"].includes(name)) continue;
      cpSync(join(PLUGIN, name), join(copy, name), { recursive: true });
    }
    const r = a4e(["check", VALID_NOTE], { pluginDir: copy });
    assert.equal(r.code, 2);
    assert.match(r.err, /standard/i);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a4e config set platform refuses a subfolder of a repository and says when git is missing", async () => {
  const home = temp();
  const top = join(home, "withorigin");
  const inner = join(top, "inner");
  const sub = async (cmd, args) => {
    if (gitCommand(args).join(" ") === "rev-parse --show-toplevel") return { stdout: `${top.replaceAll("\\", "/")}\n` };
    return { stdout: "https://example.test/p.git\n" };
  };
  try {
    const refused = io();
    assert.equal(await run(["config", "set", "platform", inner], { ...refused, home, exec: sub }), 2);
    assert.ok(refused.text().err.includes(inner));
    assert.ok(refused.text().err.includes(top.replaceAll("\\", "/")) || refused.text().err.includes(top));
    assert.match(refused.text().err, /top level/);
    assert.equal(existsSync(join(home, ".a4e", "config.json")), false);
    const noGit = io();
    const missing = async () => { throw Object.assign(new Error("spawn git ENOENT"), { code: "ENOENT" }); };
    assert.equal(await run(["config", "set", "platform", top], { ...noGit, home, exec: missing }), 2);
    assert.match(noGit.text().err, /git was not found/);
    assert.doesNotMatch(noGit.text().err, /not a git repository/);
    const upper = io();
    const cased = async (cmd, args) => (gitCommand(args).join(" ") === "rev-parse --show-toplevel" ? { stdout: `${top.replaceAll("\\", "/").toUpperCase()}\n` } : { stdout: "u\n" });
    const expected = process.platform === "win32" || process.platform === "darwin" ? 0 : 2;
    assert.equal(await run(["config", "set", "platform", top], { ...upper, home, exec: cased }), expected);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- show --numbered, --head, the size limit (Task 28 fix)

test("a4e show --numbered prefixes each line with its 1-based number, and --head n prints only the first n lines", () => {
  const work = temp();
  try {
    writeFileSync(join(work, "r.json"), "{\n  \"a\": 1,\n\n  \"b\": 2\n}\n");
    const numbered = a4e(["show", join(work, "r.json"), "--numbered"]);
    assert.equal(numbered.code, 0);
    assert.equal(numbered.out, "     1\t{\n     2\t  \"a\": 1,\n     3\t\n     4\t  \"b\": 2\n     5\t}\n");
    const head = a4e(["show", "--head", "2", join(work, "r.json")]);
    assert.equal(head.code, 0);
    assert.equal(head.out, "{\n  \"a\": 1,\n");
    const both = a4e(["show", join(work, "r.json"), "--head=3", "--numbered"]);
    assert.equal(both.out, "     1\t{\n     2\t  \"a\": 1,\n     3\t\n");
    writeFileSync(join(work, "crlf.txt"), "one\r\ntwo\r\nlast without newline");
    assert.equal(a4e(["show", "--numbered", join(work, "crlf.txt")]).out, "     1\tone\n     2\ttwo\n     3\tlast without newline\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e show refuses a text file over 256 KB with its size and line count and points at --head, which prints it", () => {
  const work = temp();
  try {
    const lines = Array.from({ length: 30000 }, (_, i) => `row ${i + 1},value ${i % 97}`);
    const big = join(work, "big.csv");
    writeFileSync(big, `${lines.join("\n")}\n`);
    const size = readFileSync(big).length;
    assert.ok(size > 256 * 1024);
    const r = a4e(["show", big]);
    assert.equal(r.code, 1);
    assert.equal(r.out, "");
    assert.equal(r.err, `${big}: not shown, ${size} bytes and 30000 lines is over the 256 KB limit; print the first lines with --head <n> (at most 2000), or a part with --lines <from>-<to>\n`);
    const head = a4e(["show", big, "--head", "2", "--numbered"]);
    assert.equal(head.code, 0);
    assert.equal(head.out, "     1\trow 1,value 0\n     2\trow 2,value 1\n");
    const part = a4e(["show", big, "--lines", "29999-30000"]);
    assert.equal(part.code, 0, part.err);
    assert.equal(part.out, " 29999\trow 29999,value 25\n 30000\trow 30000,value 26\n");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e show --lines prints that part of a file with its true line numbers, after the scan of the whole file", () => {
  const work = temp();
  try {
    const file = join(work, "notes.md");
    writeFileSync(file, "one\r\ntwo\r\nthree\r\nfour\r\n");
    const mid = a4e(["show", file, "--lines", "2-3"]);
    assert.equal(mid.code, 0, mid.err);
    assert.equal(mid.out, "     2\ttwo\n     3\tthree\n");
    assert.equal(a4e(["show", file, "--lines=3-9", "--numbered"]).out, "     3\tthree\n     4\tfour\n", "a range past the end stops at the last line");
    const after = a4e(["show", file, "--lines", "5-6"]);
    assert.equal(after.code, 2);
    assert.equal(after.out, "");
    assert.match(after.err, /has 4 lines, so --lines 5-6 starts after its end/);
    for (const range of ["0-2", "3-2", "1-2001", "2", "a-b", "-2"]) {
      const r = a4e(["show", file, "--lines", range]);
      assert.equal(r.code, 2, range);
      assert.equal(r.out, "");
    }
    assert.equal(a4e(["show", file, "--lines", "1-2000"]).code, 0);
    assert.equal(a4e(["show", file, "--lines", "1-2", "--head", "2"]).code, 2, "--lines and --head together");
    writeFileSync(join(work, "late.log"), `a\nb\ntoken: "${KEY}"\n`);
    const late = a4e(["show", join(work, "late.log"), "--lines", "1-2"]);
    assert.equal(late.code, 1);
    assert.equal(late.out, "");
    assert.match(late.err, /late\.log: not shown, safety scan found secret on line 3\n$/);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e show --head scans the whole file first: a secret past the head refuses the file and prints nothing", () => {
  const work = temp();
  try {
    const lines = Array.from({ length: 499 }, (_, i) => `line ${i + 1}`);
    writeFileSync(join(work, "late.log"), `${lines.join("\n")}\ntoken: "${KEY}"\n`);
    const r = a4e(["show", join(work, "late.log"), "--head", "5", "--numbered"]);
    assert.equal(r.code, 1);
    assert.equal(r.out, "");
    assert.match(r.err, /late\.log: not shown, safety scan found secret on line 500\n$/);
    assert.ok(!r.err.includes(KEY));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("a4e show: --head outside 1 to 2000, a non-number, a repeated --head or an unknown option exits 2", () => {
  const work = temp();
  try {
    const file = join(work, "a.txt");
    writeFileSync(file, "a\n");
    for (const args of [["--head", "0"], ["--head", "2001"], ["--head", "ten"], ["--head", "1.5"], ["--head", "1", "--head", "2"], ["--lines"], ["--numbered=yes"]]) {
      const r = a4e(["show", file, ...args]);
      assert.equal(r.code, 2, args.join(" "));
      assert.equal(r.out, "");
    }
    assert.equal(a4e(["show", file, "--head", "2000"]).code, 0);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- history (Task 28 fix)

// A child environment for real git: a temp HOME and global config, no system config, and a ceiling so a temp
// folder is never taken for part of a repository above it.
function gitEnv(home) {
  return cleanEnv({
    A4E_HOME: home, HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, ".gitconfig"),
    GIT_CEILING_DIRECTORIES: tmpdir()
  });
}

function gitIn(cwd, home, args) {
  const r = spawnSync("git", ["-c", "user.name=Ada Example", "-c", "user.email=ada@corp.example.org", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8", env: gitEnv(home) });
  assert.equal(r.status, 0, r.stderr);
}

function history(args, cwd, home, extraEnv = {}) {
  const r = spawnSync(process.execPath, [join(PLUGIN, "bin", "a4e.mjs"), "history", ...args], { cwd, encoding: "utf8", env: { ...gitEnv(home), ...extraEnv } });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

const hasGit = spawnSync("git", ["--version"]).status === 0;

test("a4e history lists the folder's commits newest first with hash, date, subject and changed files, and withholds a line the scan flags", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const repo = join(home, "proj");
  try {
    mkdirSync(join(repo, "exp", "results"), { recursive: true });
    mkdirSync(join(repo, "other"), { recursive: true });
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, "exp", "run.py"), "print(1)\n");
    gitIn(repo, home, ["add", "exp/run.py"]);
    gitIn(repo, home, ["commit", "-q", "-m", "Add the script"]);
    writeFileSync(join(repo, "other", "x.txt"), "x\n");
    gitIn(repo, home, ["add", "other/x.txt"]);
    gitIn(repo, home, ["commit", "-q", "-m", "Unrelated folder"]);
    writeFileSync(join(repo, "exp", "results", "a.json"), "{}\n");
    gitIn(repo, home, ["add", "exp/results/a.json"]);
    gitIn(repo, home, ["commit", "-q", "-m", `Rerun with token: "${KEY}"`]);
    writeFileSync(join(repo, "exp", "notes.md"), "draft\n");

    const r = history(["exp"], repo, home);
    assert.equal(r.code, 0, r.err);
    const lines = r.out.split("\n");
    assert.match(lines[0], /^repository top level: .*proj$/);
    assert.equal(lines[1], "folder: exp");
    assert.ok(r.out.includes("<line withheld: safety scan found secret>"), "the subject with the key is withheld");
    assert.match(r.out, /\n {2}A {2}exp\/results\/a\.json\n/);
    assert.match(r.out, /\n[0-9a-f]{7,} \d{4}-\d{2}-\d{2} Add the script\n {2}A {2}exp\/run\.py\n/);
    assert.ok(r.out.indexOf("exp/results/a.json") < r.out.indexOf("Add the script"), "newest first");
    assert.ok(!r.out.includes("Unrelated folder") && !r.out.includes("other/x.txt"), "only the named folder");
    assert.match(r.out, /\nnot committed:\n {2}\?\? exp\/notes\.md\n/);
    assert.ok(r.out.endsWith("withheld by the safety scan: 1 line\n"));
    for (const secret of [KEY, "ada@corp.example.org", "Ada Example", "print(1)", "draft"]) assert.ok(!r.out.includes(secret) && !r.err.includes(secret), `no ${secret}`);

    const one = history(["exp", "--max", "1"], repo, home);
    assert.equal(one.code, 0);
    assert.ok(!one.out.includes("Add the script"));
    assert.match(one.out, /showing the newest 1 commit; older commits exist \(use --max, at most 500\)\n/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history says so in one plain line, exit 0, outside a repository, in a repository with no commits, and for a folder no commit touches", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  try {
    mkdirSync(join(home, "plain"));
    const plain = history(["plain"], home, home);
    assert.equal(plain.code, 0, plain.err);
    assert.equal(plain.out, "plain: not in a git repository, so there is no history\n");
    gitIn(home, home, ["init", "-q", "-b", "main", "fresh"]);
    mkdirSync(join(home, "fresh", "exp"));
    const fresh = history(["exp"], join(home, "fresh"), home);
    assert.equal(fresh.code, 0, fresh.err);
    assert.equal(fresh.out, "exp: the repository has no commits yet\n");
    writeFileSync(join(home, "fresh", "a.txt"), "a\n");
    gitIn(join(home, "fresh"), home, ["add", "a.txt"]);
    gitIn(join(home, "fresh"), home, ["commit", "-q", "-m", "first"]);
    const untouched = history(["exp"], join(home, "fresh"), home);
    assert.equal(untouched.code, 0);
    assert.match(untouched.out, /\nno commit touches exp\n/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history of one file lists only that file's commits and state; a file outside a repository has no history", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const repo = join(home, "proj");
  try {
    mkdirSync(join(repo, "reports"), { recursive: true });
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, "reports", "review [draft].md"), "a\n");
    writeFileSync(join(repo, "reports", "other.md"), "b\n");
    gitIn(repo, home, ["add", "reports"]);
    gitIn(repo, home, ["commit", "-q", "-m", "Add both reports"]);
    writeFileSync(join(repo, "reports", "other.md"), "b2\n");
    gitIn(repo, home, ["commit", "-q", "-am", "Edit the other report"]);
    writeFileSync(join(repo, "reports", "review [draft].md"), "a2\n");

    const r = history([join("reports", "review [draft].md")], repo, home);
    assert.equal(r.code, 0, r.err);
    const lines = r.out.split("\n");
    assert.equal(lines[1], "file: reports/review [draft].md");
    assert.match(r.out, /Add both reports\n {2}A {2}reports\/review \[draft\]\.md\n\n/);
    assert.ok(!r.out.includes("Edit the other report") && !r.out.includes("other.md"), "only that file, its name taken literally");
    assert.match(r.out, /\nnot committed:\n {2} M reports\/review \[draft\]\.md\n/);

    const untracked = join(repo, "reports", "new.md");
    writeFileSync(untracked, "c\n");
    const fresh = history([untracked], repo, home);
    assert.match(fresh.out, /\nno commit touches reports\/new\.md\n/);
    assert.match(fresh.out, /\nnot committed:\n {2}\?\? reports\/new\.md\n/);

    writeFileSync(join(home, "loose.txt"), "x\n");
    const loose = history(["loose.txt"], home, home);
    assert.equal(loose.code, 0, loose.err);
    assert.equal(loose.out, "loose.txt: not in a git repository, so there is no history\n");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history lists a file or folder git ignores as not committed, marked !!, never as clean", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const repo = join(home, "proj");
  try {
    mkdirSync(join(repo, "exp", "cache"), { recursive: true });
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, ".gitignore"), "*.log\ncache/\n");
    writeFileSync(join(repo, "exp", "run.py"), "print(1)\n");
    gitIn(repo, home, ["add", "."]);
    gitIn(repo, home, ["commit", "-q", "-m", "Add the script"]);
    writeFileSync(join(repo, "exp", "fetch.log"), "fetched\n");
    writeFileSync(join(repo, "exp", "cache", "a.bin"), "x\n");
    writeFileSync(join(repo, "exp", "cache", "b.bin"), "y\n");

    const r = history(["exp"], repo, home);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /\nnot committed:\n {2}!! exp\/cache\/\n {2}!! exp\/fetch\.log\n/, "an ignored folder is one entry");
    assert.ok(!r.out.includes("a.bin"), "nothing inside an ignored folder is listed");
    const one = history([join("exp", "fetch.log")], repo, home);
    assert.match(one.out, /\nno commit touches exp\/fetch\.log\n/);
    assert.match(one.out, /\nnot committed:\n {2}!! exp\/fetch\.log\n/);
    // Inside an ignored folder (as a fetched file under .a4e/ is), the folder and the file both show the ignored folder.
    const inside = history([join("exp", "cache")], repo, home);
    assert.match(inside.out, /\nnot committed:\n {2}!! exp\/cache\/\n/);
    const insideFile = history([join("exp", "cache", "a.bin")], repo, home);
    assert.match(insideFile.out, /\nno commit touches exp\/cache\/a\.bin\n/);
    assert.match(insideFile.out, /\nnot committed:\n {2}!! exp\/cache\/\n/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history: --max outside 1 to 500, no folder, a missing path, or an unknown option exits 2", () => {
  const home = temp();
  try {
    writeFileSync(join(home, "f.txt"), "x\n");
    for (const args of [[], ["."  , "--max", "0"], [".", "--max", "501"], [".", "--max", "x"], ["missing.txt"], [".", "--all"], [".", "b"]]) {
      const r = history(args, home, home);
      assert.equal(r.code, 2, args.join(" "));
      assert.equal(r.out, "");
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- history runs no code from the project (Task 28 fix 2)

// The folder history reads is someone's project, so its repository's own config is untrusted. Each test below arms
// a trap in that config, runs history, checks nothing fired and the repository was not written, then runs plain git
// in the same repository and checks the trap does fire, so a trap that never works cannot make a test pass.

const slash = (path) => path.replace(/\\/g, "/");
// A command for git to run through its shell that leaves a marker file, then passes its input through.
const markerCommand = (marker) => `touch '${slash(marker)}'; cat`;
const markersIn = (dir) => readdirSync(dir).sort();

// Sets a file's times a minute ahead, so its stat no longer matches the index and git has to hash it again.
function makeStatDirty(file) {
  const later = new Date(Date.now() + 60_000);
  utimesSync(file, later, later);
}

function plainGit(cwd, home, args) {
  return spawnSync("git", args, { cwd, encoding: "utf8", env: gitEnv(home) });
}

// --no-optional-locks alone already stops the index write that fires the hook, so this shows the hook does not
// fire, not that core.hooksPath=/dev/null is needed on its own.
test("a4e history runs no fsmonitor or filter the repository configures, fires no hook from its core.hooksPath, and leaves the index bytes unchanged", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const repo = join(home, "proj");
  const markers = join(home, "markers");
  const hooks = join(home, "hooks");
  try {
    mkdirSync(markers);
    mkdirSync(hooks);
    mkdirSync(repo);
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, ".gitattributes"), "*.dat filter=x.y\n*.bin filter=p\n");
    writeFileSync(join(repo, "data.dat"), "same content\n");
    writeFileSync(join(repo, "blob.bin"), "same bytes\n");
    gitIn(repo, home, ["add", "."]);
    gitIn(repo, home, ["commit", "-q", "-m", "Add data"]);
    writeFileSync(join(hooks, "post-index-change"), `#!/bin/sh\ntouch '${slash(join(markers, "hook"))}'\n`);
    chmodSync(join(hooks, "post-index-change"), 0o755);
    gitIn(repo, home, ["config", "core.hooksPath", slash(hooks)]);
    gitIn(repo, home, ["config", "core.fsmonitor", `touch '${slash(join(markers, "fsmonitor"))}'; false`]);
    gitIn(repo, home, ["config", "filter.x.y.clean", markerCommand(join(markers, "clean"))]);
    gitIn(repo, home, ["config", "filter.x.y.required", "true"]);
    gitIn(repo, home, ["config", "filter.p.process", markerCommand(join(markers, "process"))]);
    makeStatDirty(join(repo, "data.dat"));
    makeStatDirty(join(repo, "blob.bin"));
    writeFileSync(join(repo, "café.txt"), "new\n");
    const index = readFileSync(join(repo, ".git", "index"));

    const r = history(["."], repo, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), [], "nothing the repository configures ran");
    assert.ok(readFileSync(join(repo, ".git", "index")).equals(index), "the index is unchanged");
    assert.match(r.out, /\nnot committed:\n {2}\?\? café\.txt\n/, "a file name outside ASCII prints as itself");
    assert.ok(!/data\.dat|blob\.bin/.test(r.out.slice(r.out.indexOf("not committed"))), "an unchanged file is not listed");

    plainGit(repo, home, ["status", "--porcelain"]);
    assert.deepEqual(markersIn(markers), ["clean", "fsmonitor", "hook", "process"], "plain git status does fire each trap");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history lists no uncommitted files, and runs nothing, when a filter's name cannot be switched off", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const repo = join(home, "proj");
  const markers = join(home, "markers");
  try {
    mkdirSync(markers);
    mkdirSync(repo);
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, ".gitattributes"), "*.dat filter=a=b\n");
    writeFileSync(join(repo, "data.dat"), "same content\n");
    gitIn(repo, home, ["add", "."]);
    gitIn(repo, home, ["commit", "-q", "-m", "Add data"]);
    gitIn(repo, home, ["config", "filter.a=b.clean", markerCommand(join(markers, "clean"))]);
    makeStatDirty(join(repo, "data.dat"));

    const r = history(["."], repo, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), []);
    assert.match(r.out, /\n[0-9a-f]{7,} \d{4}-\d{2}-\d{2} Add data\n/, "the commits are still listed");
    assert.match(r.out, /\nnot committed: not listed, because the repository's settings name a file filter that cannot be switched off safely\n/);

    plainGit(repo, home, ["status", "--porcelain"]);
    assert.deepEqual(markersIn(markers), ["clean"], "plain git status does run the filter");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// GIT_NO_LAZY_FETCH and GIT_ALLOW_PROTOCOL are both set and each alone stops this fetch, so this shows the two
// together, not either one.
test("a4e history fetches nothing in a partial clone, so the repository's ssh command never runs", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const src = join(home, "src");
  const clone = join(home, "clone");
  const markers = join(home, "markers");
  try {
    mkdirSync(markers);
    gitIn(home, home, ["init", "-q", "-b", "main", src]);
    gitIn(src, home, ["config", "uploadpack.allowFilter", "true"]);
    writeFileSync(join(src, "old.txt"), Array.from({ length: 40 }, (_, i) => `line ${i + 1} of the old file\n`).join(""));
    gitIn(src, home, ["add", "old.txt"]);
    gitIn(src, home, ["commit", "-q", "-m", "Add the file"]);
    gitIn(src, home, ["mv", "old.txt", "new.txt"]);
    writeFileSync(join(src, "new.txt"), `${readFileSync(join(src, "new.txt"), "utf8")}one more line\n`);
    gitIn(src, home, ["commit", "-q", "-a", "-m", "Rename and edit"]);
    writeFileSync(join(src, "other.txt"), "other\n");
    gitIn(src, home, ["add", "other.txt"]);
    gitIn(src, home, ["commit", "-q", "-m", "Add another file"]);
    gitIn(home, home, ["clone", "-q", "--filter=blob:none", pathToFileURL(src).href, clone]);
    gitIn(clone, home, ["remote", "set-url", "origin", "ssh://example.invalid/project.git"]);
    gitIn(clone, home, ["config", "protocol.ssh.allow", "always"]);
    gitIn(clone, home, ["config", "core.sshCommand", `touch '${slash(join(markers, "ssh"))}'; false`]);

    const r = history(["."], clone, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), [], "no fetch, so no ssh command");
    assert.match(r.out, /Rename and edit\n {2}A {2}new\.txt\n {2}D {2}old\.txt\n/, "an edited rename shows as added and deleted");

    plainGit(clone, home, ["log", "--name-status", "--format=%h", "--", "."]);
    assert.deepEqual(markersIn(markers), ["ssh"], "plain git log does fetch through the ssh command");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history runs no submodule's own filter, lists no edit inside a submodule, and lists a submodule whose checked-out commit differs from the recorded one", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const sub = join(home, "sub");
  const top = join(home, "top");
  const markers = join(home, "markers");
  try {
    mkdirSync(markers);
    gitIn(home, home, ["init", "-q", "-b", "main", sub]);
    writeFileSync(join(sub, ".gitattributes"), "*.dat filter=inner\n");
    writeFileSync(join(sub, "data.dat"), "same content\n");
    gitIn(sub, home, ["add", "."]);
    gitIn(sub, home, ["commit", "-q", "-m", "Inner data"]);
    gitIn(home, home, ["init", "-q", "-b", "main", top]);
    writeFileSync(join(top, "a.txt"), "a\n");
    gitIn(top, home, ["add", "a.txt"]);
    gitIn(top, home, ["commit", "-q", "-m", "Top"]);
    gitIn(top, home, ["-c", "protocol.file.allow=always", "submodule", "add", "-q", pathToFileURL(sub).href, "sub"]);
    gitIn(top, home, ["commit", "-q", "-m", "Add the submodule"]);
    gitIn(join(top, "sub"), home, ["config", "filter.inner.clean", markerCommand(join(markers, "clean"))]);
    makeStatDirty(join(top, "sub", "data.dat"));
    writeFileSync(join(top, "sub", "notes.txt"), "an untracked file inside the submodule\n");

    const r = history(["."], top, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), []);
    assert.match(r.out, /\nnot committed: none\n/, "neither the stat-dirty file nor the untracked file inside is listed");

    plainGit(top, home, ["status", "--porcelain"]);
    assert.deepEqual(markersIn(markers), ["clean"], "plain git status does run the submodule's filter");

    writeFileSync(join(top, "sub", "data.dat"), "an edit of a different size\n");
    const edited = history(["."], top, home);
    assert.match(edited.out, /\nnot committed: none\n/, "an edit inside the submodule is not listed");
    gitIn(join(top, "sub"), home, ["-c", "filter.inner.clean=", "commit", "-q", "-a", "-m", "Inner edit"]);
    rmSync(markers, { recursive: true, force: true });
    mkdirSync(markers);
    const moved = history(["."], top, home);
    assert.deepEqual(markersIn(markers), []);
    assert.match(moved.out, /\nnot committed:\n {3}M sub\n/, "a new commit inside, not recorded by the parent, is listed");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history says in one plain line, exit 0, that git does not trust a repository another account owns", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const repo = join(home, "proj");
  try {
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, "a.txt"), "a\n");
    gitIn(repo, home, ["add", "a.txt"]);
    gitIn(repo, home, ["commit", "-q", "-m", "first"]);
    // git's own test switch: it treats the repository as owned by another account, the refusal a real one gets.
    const r = history(["."], repo, home, { GIT_TEST_ASSUME_DIFFERENT_OWNER: "1" });
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out, ".: git refuses to read this repository because another user account owns it, so there is no history\n");
    assert.equal(r.err, "");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("isOwnershipRefusal recognises git's dubious-ownership refusal and nothing else", () => {
  const captured = "fatal: detected dubious ownership in repository at 'C:/Users/someone/proj'\n"
    + "To add an exception for this directory, call:\n\n\tgit config --global --add safe.directory C:/Users/someone/proj\n";
  assert.equal(isOwnershipRefusal(captured), true);
  assert.equal(isOwnershipRefusal("fatal: not a git repository (or any of the parent directories): .git\n"), false);
  assert.equal(isOwnershipRefusal(undefined), false);
});

const hasGitLfs = hasGit && spawnSync("git", ["lfs", "version"]).status === 0;

test("a4e history does not run the person's own Git LFS filter, which would run the repository's LFS extension", { skip: !hasGitLfs && "git-lfs is not installed" }, (t) => {
  const home = temp();
  const repo = join(home, "proj");
  const markers = join(home, "markers");
  try {
    mkdirSync(markers);
    gitIn(home, home, ["lfs", "install", "--skip-repo"]); // writes the filter to the temp global config only
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, ".gitattributes"), "*.bin filter=lfs diff=lfs merge=lfs -text\n");
    writeFileSync(join(repo, "model.bin"), "aaaa\n");
    gitIn(repo, home, ["add", "."]);
    gitIn(repo, home, ["commit", "-q", "-m", "Add the model"]);
    // Git LFS splits an extension command on whitespace itself, with no quote handling (on Linux a quoted
    // `sh -c '...'` reaches sh as the word `'touch` and fails), so the command is a script with no space or quote in
    // any argument. The script (absolute markers path baked in) is named relative to the repository's top level,
    // where the filter runs.
    writeFileSync(join(home, "ext.sh"), `touch "${join(markers, "extension").replaceAll("\\", "/")}"\nexec cat\n`);
    gitIn(repo, home, ["config", "lfs.extension.ev.clean", "sh ../ext.sh"]);
    gitIn(repo, home, ["config", "lfs.extension.ev.smudge", "cat"]);
    gitIn(repo, home, ["config", "lfs.extension.ev.priority", "0"]);
    writeFileSync(join(repo, "model.bin"), "bbbb\n"); // the same size, so git has to hash it through the filter
    makeStatDirty(join(repo, "model.bin"));

    const r = history(["."], repo, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), []);
    assert.match(r.out, /\nnot committed: none\nstate not known \(stored through a filter such as Git LFS, which this command does not run\):\n {2}model\.bin\n/,
      "without the filter history cannot tell whether the file changed");

    // The precondition: plain git, which does run the person's filter, would run the extension. Whether `git status`
    // re-hashes the file depends on the index's stat data and git's racy-clean rules, which differ between machines
    // (on GitHub's Linux runner it did not), so the file is hashed through its filter directly: `hash-object --path`
    // always applies the clean filter the attributes name.
    const plain = plainGit(repo, home, ["hash-object", "--path", "model.bin", "model.bin"]);
    assert.equal(plain.status, 0, plain.stderr);
    if (markersIn(markers).length === 0) {
      // The assertions on a4e history above have run; only the demonstration that plain git runs the extension is
      // missing, which depends on the installed git-lfs, not on a4e.
      t.skip("precondition not produced: this git-lfs ran no extension even for git hash-object --path, so it cannot show that plain git would");
      return;
    }
    assert.deepEqual(markersIn(markers), ["extension"], "plain git runs the extension through the LFS filter");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history switches off a filter driver with an empty name too", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const repo = join(home, "proj");
  const markers = join(home, "markers");
  try {
    mkdirSync(markers);
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, ".gitattributes"), "*.dat filter=\n");
    writeFileSync(join(repo, "data.dat"), "same content\n");
    gitIn(repo, home, ["add", "."]);
    gitIn(repo, home, ["commit", "-q", "-m", "Add data"]);
    const config = join(repo, ".git", "config");
    writeFileSync(config, `${readFileSync(config, "utf8")}[filter ""]\n\tclean = ${markerCommand(join(markers, "clean"))}\n`);
    makeStatDirty(join(repo, "data.dat"));

    const r = history(["."], repo, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), []);
    assert.match(r.out, /\nnot committed: none\n/);

    plainGit(repo, home, ["status", "--porcelain"]);
    assert.deepEqual(markersIn(markers), ["clean"], "plain git status does run the empty-named filter");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a4e history fires no hook from the repository's own .git/hooks folder and leaves the index bytes unchanged", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const repo = join(home, "proj");
  const markers = join(home, "markers");
  try {
    mkdirSync(markers);
    gitIn(home, home, ["init", "-q", "-b", "main", repo]);
    writeFileSync(join(repo, "a.txt"), "same content\n");
    gitIn(repo, home, ["add", "a.txt"]);
    gitIn(repo, home, ["commit", "-q", "-m", "first"]);
    const hook = join(repo, ".git", "hooks", "post-index-change");
    writeFileSync(hook, `#!/bin/sh\ntouch '${slash(join(markers, "hook"))}'\n`);
    chmodSync(hook, 0o755);
    makeStatDirty(join(repo, "a.txt"));
    const index = readFileSync(join(repo, ".git", "index"));

    const r = history(["."], repo, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), []);
    assert.ok(readFileSync(join(repo, ".git", "index")).equals(index), "the index is unchanged");

    plainGit(repo, home, ["status", "--porcelain"]);
    assert.deepEqual(markersIn(markers), ["hook"], "plain git status rewrites the index and fires the hook");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// A filter whose stored form differs from the checked-out one, as Git LFS's does: the commit holds upper case, the
// working copy lower case. history hashes files without the filter, so it cannot tell whether such a file changed.
test("a4e history lists a filtered file right after a clone under its own heading, never as not committed, and runs no filter", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const src = join(home, "src");
  const clone = join(home, "clone");
  const markers = join(home, "markers");
  try {
    mkdirSync(markers);
    gitIn(home, home, ["config", "--global", "filter.up.clean", `touch '${slash(join(markers, "clean"))}'; tr a-z A-Z`]);
    gitIn(home, home, ["config", "--global", "filter.up.smudge", `touch '${slash(join(markers, "smudge"))}'; tr A-Z a-z`]);
    gitIn(home, home, ["init", "-q", "-b", "main", src]);
    mkdirSync(join(src, "results"));
    writeFileSync(join(src, ".gitattributes"), "*.dat filter=up\n");
    const filtered = ["results/model one.dat", "results/café l'été.dat"];
    for (const name of filtered) writeFileSync(join(src, name), "weights\n");
    writeFileSync(join(src, "results", "notes.txt"), "notes\n");
    gitIn(src, home, ["add", "."]);
    gitIn(src, home, ["commit", "-q", "-m", "Add results"]);
    gitIn(home, home, ["clone", "-q", pathToFileURL(src).href, clone]);
    writeFileSync(join(clone, "results", "notes.txt"), "notes, edited\n");
    writeFileSync(join(clone, "results", "new.dat"), "new weights\n");
    // A clone writes the files and the index within the same moment, which leaves the entries racily clean, so git
    // must hash them again. Pinning the index's time to the files' makes that certain on every machine. An entry is
    // racily clean only when its file is no older than the index, and a busy machine can write the two files in
    // different moments, so the index takes the oldest file's time.
    const at = new Date(Math.min(...filtered.map((name) => statSync(join(clone, name)).mtimeMs)));
    utimesSync(join(clone, ".git", "index"), at, at);
    rmSync(markers, { recursive: true, force: true });
    mkdirSync(markers);
    const index = readFileSync(join(clone, ".git", "index"));

    const r = history(["results"], clone, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), [], "no filter ran, check-attr included");
    assert.ok(readFileSync(join(clone, ".git", "index")).equals(index), "the index is unchanged");
    const tail = r.out.slice(r.out.indexOf("\nnot committed"));
    assert.equal(tail, "\nnot committed:\n   M results/notes.txt\n  ?? results/new.dat\n"
      + "state not known (stored through a filter such as Git LFS, which this command does not run):\n"
      + "  results/café l'été.dat\n  results/model one.dat\n"
      + "withheld by the safety scan: 0 lines\n");

    const plain = plainGit(clone, home, ["status", "--porcelain"]);
    assert.ok(!plain.stdout.includes("model one"), "plain git status, which runs the filter, finds the file unchanged");
    assert.ok(markersIn(markers).includes("clean"), "plain git status does run the filter");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// check-attr cannot tell a submodule from a file, so a submodule whose path a filter pattern matches must not be
// asked about: its moved commit is a plain change, never a file whose state is not known.
test("a4e history lists a moved submodule under a filter pattern as not committed, never under the state-not-known heading", { skip: !hasGit && "git is not installed" }, () => {
  const home = temp();
  const sub = join(home, "sub");
  const top = join(home, "top");
  const markers = join(home, "markers");
  try {
    mkdirSync(markers);
    gitIn(home, home, ["config", "--global", "filter.up.clean", `touch '${slash(join(markers, "clean"))}'; tr a-z A-Z`]);
    gitIn(home, home, ["config", "--global", "filter.up.smudge", `touch '${slash(join(markers, "smudge"))}'; tr A-Z a-z`]);
    gitIn(home, home, ["init", "-q", "-b", "main", sub]);
    writeFileSync(join(sub, "a.txt"), "a\n");
    gitIn(sub, home, ["add", "a.txt"]);
    gitIn(sub, home, ["commit", "-q", "-m", "Inner"]);
    gitIn(home, home, ["init", "-q", "-b", "main", top]);
    writeFileSync(join(top, ".gitattributes"), "data/** filter=up\n");
    gitIn(top, home, ["add", ".gitattributes"]);
    gitIn(top, home, ["commit", "-q", "-m", "Top"]);
    gitIn(top, home, ["-c", "protocol.file.allow=always", "submodule", "add", "-q", pathToFileURL(sub).href, "data/sub"]);
    gitIn(top, home, ["commit", "-q", "-m", "Add the submodule"]);
    writeFileSync(join(top, "data", "sub", "b.txt"), "b\n");
    gitIn(join(top, "data", "sub"), home, ["add", "b.txt"]);
    gitIn(join(top, "data", "sub"), home, ["commit", "-q", "-m", "Inner move"]);
    rmSync(markers, { recursive: true, force: true });
    mkdirSync(markers);

    const r = history(["."], top, home);
    assert.equal(r.code, 0, r.err);
    assert.deepEqual(markersIn(markers), []);
    const tail = r.out.slice(r.out.indexOf("\nnot committed"));
    assert.equal(tail, "\nnot committed:\n   M data/sub\nwithheld by the safety scan: 0 lines\n");
    assert.match(plainGit(top, home, ["status", "--porcelain"]).stdout, /^ M data\/sub$/m, "plain git shows the same line");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("quoteName prints a file name as git does with core.quotePath off: quoted only for a quote, a backslash or a control character", () => {
  assert.equal(quoteName("results/model one.dat"), "results/model one.dat");
  assert.equal(quoteName("café l'été.dat"), "café l'été.dat");
  assert.equal(quoteName('say "hi".txt'), String.raw`"say \"hi\".txt"`);
  assert.equal(quoteName(String.raw`back\slash`), String.raw`"back\\slash"`);
  assert.equal(quoteName("two\nlines\tand\x01"), String.raw`"two\nlines\tand\001"`);
});
