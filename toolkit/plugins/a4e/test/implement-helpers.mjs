// Helpers the Implement skill's test files share (implement-skill.test.js, experiment-plan.test.js and
// code-evidence-e2e.test.js): the plugin's files read with LF line endings, a case's graders, the CLI run as a child
// process, and a scratch project made by a setup script under Git for Windows' bash. This file holds no test of its own.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

export const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
export const plugin = (rel) => join(PLUGIN, rel);
// With core.autocrlf on Windows a checkout writes CRLF; the tests read every file with LF line endings.
export const read = (rel) => readFileSync(plugin(rel), "utf8").replace(/\r\n/g, "\n");
export const EM_DASH = String.fromCharCode(0x2014);
export const CASES = "evals/implement";
export const flat = (text) => text.replace(/\s+/g, " ");

export function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert.ok(m, "the file starts with a frontmatter block");
  return parseYaml(m[1]);
}

export function graders(caseDir) {
  const dir = plugin(join(caseDir, "graders"));
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => {
    const text = readFileSync(join(dir, f), "utf8");
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
    return [f.slice(0, -3), { ...parseYaml(m[1]), body: m[2].trim() }];
  }));
}

export function inputFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? inputFiles(p, base) : [relative(base, p).replaceAll("\\", "/")];
  });
}

export const cleanEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$)/i.test(k))), ...extra });
export const a4e = (args, cwd, env) => spawnSync(process.execPath, [plugin("bin/a4e.mjs"), ...args], { cwd, encoding: "utf8", env: env ?? cleanEnv() });

// Git for Windows' own bash on Windows (the bash on the PATH may be the WSL launcher), elsewhere the bash on the PATH.
export function findBash() {
  if (process.platform === "win32") {
    const exec = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
    if (exec.status !== 0) return { reason: "git is not on the PATH, so Git for Windows' bash cannot be located" };
    const bash = resolve(exec.stdout.trim(), "..", "..", "..", "bin", "bash.exe");
    return existsSync(bash) ? { bash } : { reason: `no Git for Windows bash at ${bash}` };
  }
  return spawnSync("bash", ["--version"]).status === 0 ? { bash: "bash" } : { reason: "no bash on the PATH" };
}

// A temporary HOME with no git configuration of the machine's. Returns { home, env, cleanup }.
export function isolatedHome() {
  const home = mkdtempSync(join(tmpdir(), "a4e-implement-home-"));
  const env = cleanEnv({ HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(home, ".gitconfig") });
  return { home, env, cleanup: () => rmSync(home, { recursive: true, force: true }) };
}

// Runs a bash script file in a new empty folder with a temporary HOME and no git configuration of the machine's.
// Returns { work, env, cleanup }, or null after skipping the test when there is no bash.
export function workspace(t, script) {
  const { bash, reason } = findBash();
  if (!bash) {
    t.skip(reason);
    return null;
  }
  const work = mkdtempSync(join(tmpdir(), "a4e-implement-ws-"));
  const { env, cleanup } = isolatedHome();
  const r = spawnSync(bash, [script.replaceAll("\\", "/")], { cwd: work, encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  return { work, env, cleanup: () => { rmSync(work, { recursive: true, force: true }); cleanup(); } };
}

// Prepends the folder of Git for Windows' bash to the PATH on Windows, so `bash tutorial.sh` started by the run
// command (no shell) finds it rather than the WSL launcher.
export function withBash(env, bash) {
  if (process.platform !== "win32") return env;
  const key = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  return { ...env, [key]: `${resolve(bash, "..")};${env[key] ?? ""}` };
}
