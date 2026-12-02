// The a4e command. Most tests run the script with process.execPath, as a user's shell would, against a temp
// A4E_HOME; nothing here calls the real gh, git config or claude. The commands that need git run in-process
// with an injected fake exec.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { run } from "../bin/a4e.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const FIXTURES = fileURLToPath(new URL("../../../../content/validator/test/fixtures/", import.meta.url));
const VALID_NOTE = join(FIXTURES, "valid-root", "contributions", "prompt-cache-evals");
const SHORT_NOTE = join(FIXTURES, "broken-root", "contributions", "short-note");

const temp = () => mkdtempSync(join(tmpdir(), "a4e-cli-"));

// Runs bin/a4e.mjs of `pluginDir` in a child process with a temp A4E_HOME.
function a4e(args, { pluginDir = PLUGIN, cwd, home } = {}) {
  const ownHome = home ?? temp();
  const r = spawnSync(process.execPath, [join(pluginDir, "bin", "a4e.mjs"), ...args], {
    cwd, encoding: "utf8", env: { ...process.env, A4E_HOME: ownHome }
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
  for (const word of ["check", "show", "fingerprint", "scan", "config set platform", "config get", "--help"]) {
    assert.ok(help.out.includes(word), `help names ${word}`);
  }
  assert.equal(a4e([]).code, 2);
  const unknown = a4e(["frobnicate"]);
  assert.equal(unknown.code, 2);
  assert.match(unknown.err, /unknown command "frobnicate"/);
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

test("a4e check on a tutorial prints the unavailable-type message and exits 1", () => {
  const work = temp();
  try {
    const dir = join(work, "a-tutorial");
    cpSync(VALID_NOTE, dir, { recursive: true });
    const index = join(dir, "index.md");
    writeFileSync(index, readFileSync(index, "utf8").replace("type: note", "type: tutorial"));
    const r = a4e(["check", dir]);
    assert.equal(r.code, 1);
    assert.match(r.err, /Tutorials are not available in version \d{4}\.\d+\.\d+ of the A4E standard\. Available types: Note\./);
    const json = JSON.parse(a4e(["check", dir, "--json"]).out);
    assert.equal(json.findings.length, 1);
    assert.match(json.findings[0].message, /Tutorials are not available/);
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
    const bad = a4e(["scan", join(work, "ok.md"), join(work, "bad.md")]);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /bad\.md: secret on line 2/);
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
function io() {
  const out = [];
  const err = [];
  return { stdout: { write: (s) => out.push(s) }, stderr: { write: (s) => err.push(s) }, text: () => ({ out: out.join(""), err: err.join("") }) };
}

test("a4e config set platform stores a repository with an origin, config get prints it, a bad path is refused", async () => {
  const home = temp();
  const repo = join(home, "platform");
  const good = async (cmd, args) => {
    assert.equal(cmd, "git");
    assert.deepEqual(args, ["-C", repo, "remote", "get-url", "origin"]);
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

// Every SKILL.md that runs a command calls it as: node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" <command> ...
// `commandProblems` reads fenced code blocks (bash, sh, shell, zsh, console, powershell, pwsh, cmd, or no
// language) and inline code spans, splits each line at | && || ; and $( , and looks at the first word of each
// part. It accepts `node [flags] ${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs ...` (the path may be in single or double
// quotes). It rejects a bare `a4e`, `node` with any other script or none, `npx` or `npm exec` or `pnpm dlx`
// or `bunx` or `deno run`, and any a4e.mjs path that is not the plugin-root form. Other commands (git, gh) are
// not its business. Fences labelled json, yaml, markdown or text are skipped.
const RUNNER = /^(?:node|nodejs|npx|bunx|deno|bun)$/;
const ROOT_FORM = /^["']?\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/a4e\.mjs["']?$/;
const SHELL_FENCE = /^(?:|bash|sh|shell|zsh|console|powershell|pwsh|ps1|cmd|bat|terminal)$/i;

function commandProblems(text) {
  const lines = [];
  let fence = null;
  for (const raw of text.split(/\r?\n/)) {
    const open = raw.match(/^\s*(`{3,}|~{3,})\s*([A-Za-z0-9_-]*)/);
    if (fence === null && open) { fence = { mark: open[1], lang: open[2], keep: SHELL_FENCE.test(open[2]) }; continue; }
    if (fence !== null && raw.trim().startsWith(fence.mark)) { fence = null; continue; }
    if (fence !== null) { if (fence.keep) lines.push(raw); continue; }
    for (const m of raw.matchAll(/`([^`]+)`/g)) lines.push(m[1]);
  }
  const problems = [];
  for (const line of lines) {
    for (const part of line.split(/\|\||&&|\||;|\$\(|\(|`/)) {
      const words = part.trim().replace(/^(?:[$>#]\s*)/, "").split(/\s+/).filter((w) => w && !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
      if (words.length === 0) continue;
      const first = words[0].replace(/^["']|["']$/g, "");
      const base = first.split(/[\\/]/).pop();
      if (/^a4e(?:\.mjs)?$/.test(base)) { problems.push(`bare ${words[0]}: ${line.trim()}`); continue; }
      if (RUNNER.test(first)) {
        const script = words.slice(1).find((w) => !w.startsWith("-"));
        if (!script || !ROOT_FORM.test(script)) problems.push(`${first} must run \${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs: ${line.trim()}`);
      } else if ((first === "npm" && words[1] === "exec") || (first === "pnpm" && words[1] === "dlx") || (first === "yarn" && words[1] === "dlx")) {
        problems.push(`${first} ${words[1]} is not allowed: ${line.trim()}`);
      } else if (words.some((w) => /a4e\.mjs/.test(w))) {
        problems.push(`a4e.mjs reached another way: ${line.trim()}`);
      }
    }
  }
  return problems;
}

test("commandProblems accepts the plugin-root form and rejects every other way to run a4e or node", () => {
  const good = [
    'Run `node "${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs" check <dir>` first.',
    "```bash\nnode ${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs show notes.md | head\ngit status\n$ node '${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs' scan a b\n```",
    "```json\n{ \"command\": \"a4e check\" }\n```"
  ];
  for (const text of good) assert.deepEqual(commandProblems(text), [], text);
  const bad = [
    "Run `a4e check dir`.",
    "```sh\na4e check dir\n```",
    "```bash\nnode ./bin/a4e.mjs check dir\n```",
    "```bash\nnode checks/validate.mjs content\n```",
    "```bash\nnode\n```",
    "```bash\nnpx a4e check dir\n```",
    "```\ncd x && node a4e.mjs check\n```",
    "```bash\nnpm exec a4e\n```",
    "```bash\n./bin/a4e.mjs check dir\n```",
    "```bash\ngit status; a4e scan x\n```",
    "Use `node ${CLAUDE_PLUGIN_ROOT}/checks/a4e-checks.mjs`."
  ];
  for (const text of bad) assert.notDeepEqual(commandProblems(text), [], text);
});

test("every SKILL.md that runs a command calls ${CLAUDE_PLUGIN_ROOT}/bin/a4e.mjs", () => {
  const skills = readdirSync(join(PLUGIN, "skills"), { withFileTypes: true }).filter((d) => d.isDirectory());
  assert.ok(skills.length >= 5);
  for (const d of skills) {
    const problems = commandProblems(readFileSync(join(PLUGIN, "skills", d.name, "SKILL.md"), "utf8"));
    assert.deepEqual(problems, [], `${d.name}/SKILL.md`);
  }
});
