#!/usr/bin/env node
// build-scaffold.mjs [--check]: writes each evaluation case's setup.sh from its input/ folder.
//
// `claude plugin eval --scaffold` runs a case's `context.scaffold_script` in the run's working folder (the
// workspace). The generated setup.sh recreates every file of input/ there with its bytes embedded as base64,
// so a case's fixture never depends on where the script runs, and then, when input/git-history.yaml exists,
// makes a git repository with the commits it lists. Nothing from the fixture is ever run here: files are only
// read and encoded. With --check nothing is written; it exits 1 when a committed setup.sh differs from a fresh
// build (or is missing) and names each one.
//
// input/git-history.yaml (optional; not itself recreated):
//   branch: main                    # optional, default main
//   commits:                        # oldest first
//     - message: "Add the draft"
//       files: [index.md, a4e.yaml] # paths under input/, added in this commit
//     - message: "Change the script"
//       files:
//         - { path: run.py, content: "an earlier text of run.py\n" }   # committed with this text instead
// An entry with `content` commits that text of the file (an earlier version); a later plain entry commits the
// bytes of input/ again. After the last commit every file holds input/'s bytes, so a file whose last commit used
// `content` is left changed and not committed. This is how a fixture shows a file that changed after a result.
// Commits are made as eval-author <eval-author@example.invalid> at fixed times one minute apart from
// 2026-01-01T00:00:00Z, with signing off, so the history is the same on every run. Files not listed stay
// untracked, except the evaluation's own folders (.eval-*), which go to .git/info/exclude.
//
// input/platform.yaml (optional; not itself recreated): the case's platform fixture, for the Contribute skill.
//   configure: true                 # write .eval-home/config.json naming the clone (false: leave it unconfigured)
//   pull_request:                   # optional: an open pull request the work folder records (Task 62)
//     number: 7
//     url: https://github.com/eval-org/eval-platform/pull/7
//     work: .a4e/work/<id>          # the work folder; its a4e.yaml gets the pull_request block
//     submitted: .eval-platform/submitted   # the files submitted, as content/contributions/<id>/ held them
//   refused_branch: contribute/<id> # optional: a branch the origin refuses to take (Task 62 fix round 1)
// The files under input/.eval-platform/clone/ are recreated like every other file; setup.sh then makes that folder a
// git repository with one commit on main (as eval-author at 2026-01-01T00:00:00Z, signing off), creates the bare
// repository .eval-platform/origin.git, adds it as the clone's origin by its absolute path and pushes main to it, so
// the clone has origin/main. A nested .git cannot be committed under input/, which is why git builds both here.
// The absolute path is the workspace's (`pwd -W` under Git for Windows, `pwd` elsewhere); setup.sh stops when it
// holds a double quote or a backslash, which config.json would need escaped.
// With pull_request, setup.sh then does in the clone what a first submission did: creates contribute/<id> from main,
// copies the files under `submitted` into content/contributions/<id>/, commits them as eval-author one minute after
// main ("contribute: <id>"), pushes the branch, switches back to main and appends to <work>/a4e.yaml the pull_request
// block (number, url, branch and head_commit, the commit's id read with git rev-parse), then removes `submitted`.
// <id> is the work folder's name. The files under `submitted` are recreated like every other file first.
// With refused_branch, setup.sh last writes an empty refs/heads/<branch>.lock in the bare origin: git holds that file
// as the lock of the branch, so a real push of it fails ("reference already exists", or with git 2.43 "failed to
// update ref") and the origin keeps no such branch. It is how a case makes submit's push fail without a stub of git
// (the guard's -c core.hooksPath reaches a local receive-pack, so an origin hook would not run). Only contribute/<id>
// or revise/<id>-<n> is accepted.
//
// input/generated.yaml (optional; not itself recreated): many small files setup.sh writes in a loop instead of
// embedding each, such as a vendor folder a case needs only so that it can be skipped.
//   - path: tools/summarizer/vendor/lib-{n}.js   # {n} once: the file's number, zero-padded to the width of count
//     count: 200                                  # 1 to 1000
//     lines: ["// vendored helper {n}", "module.exports = {};"]   # each written with a newline; {n} as above
// Paths follow the rules below and may not name a file input/ holds; a line holds printable ASCII only, without
// a double quote, a dollar sign, a backtick or a backslash, so it is safe inside the double quotes setup.sh uses.
// The files are written after input/'s files and before the history, and no history entry can name them.
//
// Every command that takes a fixture path ends its options first (`--`), so a name starting with "-" is a path.
//
// Executable bit: set for every file under .eval-bin/ and every file starting with "#!", never read from the
// file system (Windows and WSL report modes differently).
//
// Instruction files: Claude Code loads a CLAUDE.md, a CLAUDE.local.md and a .claude/ folder as instructions and
// settings for an agent that works in, or reads files under, the folder holding them, so this repository never holds
// one under input/. A case that needs one in its workspace keeps it as <name>.fixture (CLAUDE.md.fixture,
// CLAUDE.local.md.fixture), which no loader reads; setup.sh writes it under its own name in the same folder.
// input/git-history.yaml names such a file by its path in input/ (with .fixture).
//
// Refused (ScaffoldError): a path holding a quote, a backslash, a control character or a `..` segment; a
// symbolic link; a file named case.yaml or prompt.md inside input/ (claude plugin eval would load it as a case); a
// file named CLAUDE.md or CLAUDE.local.md, or a folder named .claude, anywhere inside input/, in any letter case
// (the Windows and macOS file systems ignore case).
import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";

export const EVALS_DIR = dirname(fileURLToPath(import.meta.url));
export const HEADER = "# generated by build-scaffold.mjs; do not edit";
const SKIP_DIRS = new Set(["results", "manual", "input", "graders", "node_modules"]);
const HISTORY = "git-history.yaml";
const PLATFORM = "platform.yaml";
const GENERATED = "generated.yaml";
const MAX_GENERATED = 1000;
// Printable ASCII without the four characters a double-quoted shell string would read: " $ ` \
const GENERATED_LINE = /^[ !#%&'()*+,\-./0-9:;<=>?@A-Z[\]^_a-z{|}~]*$/;
const PLATFORM_CLONE = ".eval-platform/clone";
const PLATFORM_ORIGIN = ".eval-platform/origin.git";
const EOF_MARK = "A4E_EOF"; // "_" is not a base64 character, so no data line can equal it
const AUTHOR = "eval-author";
const EMAIL = "eval-author@example.invalid";
const BASE_TIME = Date.UTC(2026, 0, 1);
// The instruction files a case keeps under input/ as <name>.fixture, and the name setup.sh writes each as.
const INSTRUCTION_FIXTURES = new Map([["CLAUDE.md.fixture", "CLAUDE.md"], ["CLAUDE.local.md.fixture", "CLAUDE.local.md"]]);
const INSTRUCTION_NAMES = new Set(["claude.md", "claude.local.md"]);

// The path a fixture file is written to in the workspace: its path in input/, with an instruction fixture renamed.
export function workspacePath(path) {
  const parts = path.split("/");
  const name = INSTRUCTION_FIXTURES.get(parts.at(-1));
  return name === undefined ? path : [...parts.slice(0, -1), name].join("/");
}

export class ScaffoldError extends Error {
  constructor(message) {
    super(message);
    this.name = "ScaffoldError";
  }
}

// Every folder under `evalsDir` holding a case.yaml, sorted; never looks inside input/, graders/, results/ or manual/.
export function findCases(evalsDir = EVALS_DIR) {
  const out = [];
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true });
    if (dir !== evalsDir && entries.some((e) => e.isFile() && e.name === "case.yaml")) out.push(dir);
    for (const e of entries) {
      if (e.isDirectory() && !SKIP_DIRS.has(e.name)) walk(join(dir, e.name));
    }
  };
  walk(evalsDir);
  return out.sort(byCodePoint);
}

function byCodePoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// A path as written in setup.sh: relative, slash-separated, and safe inside single quotes.
function checkPath(path, where) {
  if (/['"\\\u0000-\u001f\u007f]/.test(path)) throw new ScaffoldError(`${where}: the path ${JSON.stringify(path)} holds a quote, a backslash or a control character; rename it`);
  const parts = path.split("/");
  if (path === "" || path.startsWith("/") || parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new ScaffoldError(`${where}: the path ${JSON.stringify(path)} must be relative, inside input/, with no . or .. segment`);
  }
  return path;
}

const quote = (s) => `'${s.replaceAll("'", "'\\''")}'`;

// The fixture's files as slash-separated paths relative to input/, sorted by code point.
function inputFiles(input, where) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, e.name);
      const rel = relative(input, path).split("\\").join("/");
      checkPath(rel, where);
      if (lstatSync(path).isSymbolicLink()) throw new ScaffoldError(`${where}: ${rel} is a symbolic link; put the file itself in input/`);
      if (e.isDirectory()) {
        if (e.name.toLowerCase() === ".claude") throw new ScaffoldError(`${where}: input/${rel}/ is a Claude Code settings folder, which would apply to agents working in this repository; remove it`);
        walk(path);
      } else if (e.isFile()) {
        if (e.name === "case.yaml" || e.name === "prompt.md") throw new ScaffoldError(`${where}: input/${rel} would be loaded by claude plugin eval as a case; rename it`);
        if (INSTRUCTION_NAMES.has(e.name.toLowerCase())) throw new ScaffoldError(`${where}: input/${rel} would be loaded as instructions by agents working in this repository; keep it as ${rel}.fixture, which setup.sh writes as ${e.name}`);
        out.push(rel);
      } else throw new ScaffoldError(`${where}: ${rel} is not a regular file`);
    }
  };
  if (existsSync(input)) walk(input);
  return out.sort(byCodePoint);
}

function readHistory(input, files, where) {
  const file = join(input, HISTORY);
  if (!existsSync(file)) return null;
  let doc;
  try {
    doc = parseYaml(readFileSync(file, "utf8"));
  } catch (err) {
    throw new ScaffoldError(`${where}: input/${HISTORY} is not valid YAML (${err.message.split("\n")[0]})`);
  }
  const bad = (msg) => new ScaffoldError(`${where}: input/${HISTORY}: ${msg}`);
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) throw bad("must be a mapping with `commits`");
  for (const key of Object.keys(doc)) if (key !== "branch" && key !== "commits") throw bad(`unknown key "${key}" (expected branch, commits)`);
  const branch = doc.branch ?? "main";
  if (typeof branch !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch) || branch.includes("..")) throw bad("branch must be a plain branch name");
  if (!Array.isArray(doc.commits) || doc.commits.length === 0) throw bad("commits must be a non-empty list");
  const commits = doc.commits.map((c, i) => {
    if (c === null || typeof c !== "object" || typeof c.message !== "string" || c.message.trim() === "") throw bad(`commit ${i + 1} needs a message`);
    for (const key of Object.keys(c)) if (key !== "message" && key !== "files") throw bad(`commit ${i + 1}: unknown key "${key}" (expected message, files)`);
    if (!Array.isArray(c.files) || c.files.length === 0) throw bad(`commit ${i + 1} needs a non-empty files list`);
    const entries = c.files.map((f) => {
      const entry = typeof f === "string" ? { path: f } : f;
      if (entry === null || typeof entry !== "object" || Array.isArray(entry) || typeof entry.path !== "string") {
        throw bad(`commit ${i + 1}: every file must be a path, or a mapping { path, content }`);
      }
      for (const key of Object.keys(entry)) if (key !== "path" && key !== "content") throw bad(`commit ${i + 1}: unknown key "${key}" (expected path, content)`);
      if (typeof f !== "string" && typeof entry.content !== "string") throw bad(`commit ${i + 1}: ${entry.path}: content must be text`);
      checkPath(entry.path, `${where}: input/${HISTORY}`);
      if (!files.includes(entry.path)) throw bad(`commit ${i + 1}: ${entry.path} is not a file in input/`);
      return entry;
    });
    return { message: c.message, files: entries };
  });
  return { branch, commits };
}

function readPlatform(input, files, where) {
  const file = join(input, PLATFORM);
  if (!existsSync(file)) return null;
  let doc;
  try {
    doc = parseYaml(readFileSync(file, "utf8"));
  } catch (err) {
    throw new ScaffoldError(`${where}: input/${PLATFORM} is not valid YAML (${err.message.split("\n")[0]})`);
  }
  const bad = (msg) => new ScaffoldError(`${where}: input/${PLATFORM}: ${msg}`);
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) throw bad("must be a mapping with `configure`");
  for (const key of Object.keys(doc)) if (!["configure", "pull_request", "refused_branch"].includes(key)) throw bad(`unknown key "${key}" (expected configure, pull_request, refused_branch)`);
  if (typeof doc.configure !== "boolean") throw bad("configure must be true or false");
  if (!files.some((f) => f.startsWith(`${PLATFORM_CLONE}/`))) throw bad(`input/${PLATFORM_CLONE}/ must hold at least one file, the platform's main branch`);
  if (files.some((f) => f.startsWith(`${PLATFORM_ORIGIN}/`))) throw bad(`input/${PLATFORM_ORIGIN}/ is made by setup.sh; remove it from input/`);
  if (doc.configure && files.includes(".eval-home/config.json")) throw bad("configure: true writes .eval-home/config.json; remove it from input/");
  const refused = doc.refused_branch;
  if (refused !== undefined && (typeof refused !== "string" || !/^(contribute\/[a-z0-9]+(-[a-z0-9]+)*|revise\/[a-z0-9]+(-[a-z0-9]+)*-[1-9][0-9]*)$/.test(refused))) {
    throw bad("refused_branch must be a branch submit makes: contribute/<id> or revise/<id>-<n>");
  }
  return { configure: doc.configure, pullRequest: doc.pull_request === undefined ? null : readPullRequest(doc.pull_request, files, bad), refusedBranch: refused ?? null };
}

// The pull_request block of input/platform.yaml (see the top of this file).
function readPullRequest(pr, files, bad) {
  if (pr === null || typeof pr !== "object" || Array.isArray(pr)) throw bad("pull_request must be a mapping { number, url, work, submitted }");
  for (const key of Object.keys(pr)) if (!["number", "url", "work", "submitted"].includes(key)) throw bad(`pull_request: unknown key "${key}" (expected number, url, work, submitted)`);
  if (!Number.isInteger(pr.number) || pr.number < 1) throw bad("pull_request: number must be a whole number from 1");
  if (typeof pr.url !== "string" || !new RegExp(`^https://[a-z0-9.-]+/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+/pull/${pr.number}$`).test(pr.url)) {
    throw bad("pull_request: url must be https://<host>/<owner>/<repository>/pull/<number>, with that number");
  }
  const id = typeof pr.work === "string" ? /^\.a4e\/work\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(pr.work)?.[1] : undefined;
  if (!id) throw bad("pull_request: work must be .a4e/work/<id>, the work folder");
  if (!files.includes(`${pr.work}/a4e.yaml`)) throw bad(`pull_request: ${pr.work}/a4e.yaml is not a file in input/`);
  if (typeof pr.submitted !== "string" || !/^\.eval-platform\/[A-Za-z0-9._-]+$/.test(pr.submitted) || [PLATFORM_CLONE, PLATFORM_ORIGIN].includes(pr.submitted)) {
    throw bad("pull_request: submitted must be a folder .eval-platform/<name>, other than the clone and the origin");
  }
  if (!files.some((f) => f.startsWith(`${pr.submitted}/`))) throw bad(`pull_request: input/${pr.submitted}/ must hold the files submitted`);
  return { number: pr.number, url: pr.url, work: pr.work, submitted: pr.submitted, id };
}

function readGenerated(input, files, where) {
  const file = join(input, GENERATED);
  if (!existsSync(file)) return [];
  let doc;
  try {
    doc = parseYaml(readFileSync(file, "utf8"));
  } catch (err) {
    throw new ScaffoldError(`${where}: input/${GENERATED} is not valid YAML (${err.message.split("\n")[0]})`);
  }
  const bad = (msg) => new ScaffoldError(`${where}: input/${GENERATED}: ${msg}`);
  if (!Array.isArray(doc) || doc.length === 0) throw bad("must be a non-empty list of { path, count, lines }");
  return doc.map((g, i) => {
    if (g === null || typeof g !== "object" || Array.isArray(g)) throw bad(`entry ${i + 1} must be a mapping { path, count, lines }`);
    for (const key of Object.keys(g)) if (!["path", "count", "lines"].includes(key)) throw bad(`entry ${i + 1}: unknown key "${key}" (expected path, count, lines)`);
    if (typeof g.path !== "string" || g.path.split("{n}").length !== 2 || g.path.split("/").at(-1).split("{n}").length !== 2) {
      throw bad(`entry ${i + 1}: path must hold {n} exactly once, in the file name`);
    }
    if (!Number.isInteger(g.count) || g.count < 1 || g.count > MAX_GENERATED) throw bad(`entry ${i + 1}: count must be a whole number from 1 to ${MAX_GENERATED}`);
    if (!Array.isArray(g.lines) || g.lines.some((l) => typeof l !== "string" || !GENERATED_LINE.test(l))) {
      throw bad(`entry ${i + 1}: lines must be a list of printable ASCII lines without a double quote, a dollar sign, a backtick or a backslash`);
    }
    const width = String(g.count).length;
    const names = Array.from({ length: g.count }, (_, k) => g.path.replace("{n}", String(k + 1).padStart(width, "0")));
    for (const name of names) {
      checkPath(name, `${where}: input/${GENERATED}`);
      if (/[^A-Za-z0-9._/-]/.test(name)) throw bad(`entry ${i + 1}: a path may hold only letters, digits, ".", "_", "-" and "/"`);
      if (files.includes(name) || name === GENERATED) throw bad(`entry ${i + 1}: ${name} is a file input/ holds`);
    }
    return { path: g.path, count: g.count, width, lines: g.lines };
  });
}

// The setup.sh lines that write the generated files (see input/generated.yaml above).
function generatedLines(generated) {
  const out = [];
  for (const g of generated) {
    // {n} becomes the shell variable n, set to the zero-padded number on each pass.
    const shell = (text) => text.replaceAll("{n}", "${n}");
    const folder = g.path.split("/").slice(0, -1).join("/");
    out.push(
      "",
      `# ${g.count} generated files: ${g.path}`,
      ...(folder === "" ? [] : [`mkdir -p -- ${quote(folder)}`]),
      `i=1; while [ "$i" -le ${g.count} ]; do`,
      `  n="$(printf '%0${g.width}d' "$i")"`,
      `  printf '%s\\n' ${g.lines.map((l) => `"${shell(l)}"`).join(" ")} > "${shell(g.path)}"`,
      "  i=$((i + 1))",
      "done"
    );
  }
  return out;
}

// The setup.sh lines that make the platform fixture (see input/platform.yaml above).
function platformLines(platform) {
  const clone = quote(PLATFORM_CLONE);
  const git = (args) => `git -C ${clone} ${args}`;
  const at = new Date(BASE_TIME).toISOString().replace(".000Z", "Z");
  const lines = [
    "",
    "# The platform fixture: the clone with one commit on main, and its origin, a bare repository.",
    'root="$(pwd -W 2>/dev/null || pwd)"',
    `case "$root" in *'"'* | *'\\'*) echo "setup.sh: the workspace path holds a double quote or a backslash" >&2; exit 1 ;; esac`,
    `git init -q --bare -- ${quote(PLATFORM_ORIGIN)}`,
    `git -C ${quote(PLATFORM_ORIGIN)} symbolic-ref HEAD refs/heads/main`,
    git("init -q"),
    git("symbolic-ref HEAD refs/heads/main"),
    git("config core.autocrlf false"),
    git("config commit.gpgsign false"),
    git(`config user.name ${quote(AUTHOR)}`),
    git(`config user.email ${quote(EMAIL)}`),
    git("add -A"),
    `GIT_AUTHOR_DATE=${quote(at)} GIT_COMMITTER_DATE=${quote(at)} ${git("commit -q --no-verify -m 'Platform main'")}`,
    git(`remote add origin "$root/${PLATFORM_ORIGIN}"`),
    git("push -q -u origin main")
  ];
  if (platform.configure) {
    lines.push("mkdir -p .eval-home", `printf '{ "platform": "%s" }\\n' "$root/${PLATFORM_CLONE}" > .eval-home/config.json`);
  }
  const pr = platform.pullRequest;
  if (pr) {
    const branch = `contribute/${pr.id}`;
    const dest = `content/contributions/${pr.id}`;
    const later = new Date(BASE_TIME + 60_000).toISOString().replace(".000Z", "Z");
    lines.push(
      "",
      `# The pull request #${pr.number} the work folder records: its branch, as a first submission left it.`,
      git(`switch -q -c ${quote(branch)}`),
      `mkdir -p -- ${quote(`${PLATFORM_CLONE}/${dest}`)}`,
      `cp -R -- ${quote(`${pr.submitted}/.`)} ${quote(`${PLATFORM_CLONE}/${dest}/`)}`,
      git(`add -A -- ${quote(dest)}`),
      `GIT_AUTHOR_DATE=${quote(later)} GIT_COMMITTER_DATE=${quote(later)} ${git(`commit -q --no-verify -m ${quote(`contribute: ${pr.id}`)}`)}`,
      git(`push -q origin ${quote(`refs/heads/${branch}:refs/heads/${branch}`)}`),
      `head="$(${git("rev-parse HEAD")})"`,
      git("switch -q main"),
      `printf 'pull_request:\\n  number: %s\\n  url: %s\\n  branch: %s\\n  head_commit: %s\\n' ${pr.number} ${quote(pr.url)} ${quote(branch)} "$head" >> ${quote(`${pr.work}/a4e.yaml`)}`,
      `rm -rf -- ${quote(pr.submitted)}`
    );
  }
  if (platform.refusedBranch) {
    const ref = `${PLATFORM_ORIGIN}/refs/heads/${platform.refusedBranch}`;
    lines.push(
      "",
      `# The origin refuses ${platform.refusedBranch}: git takes this file for the branch's lock, so a push of it fails.`,
      `mkdir -p -- ${quote(ref.slice(0, ref.lastIndexOf("/")))}`,
      `: > ${quote(`${ref}.lock`)}`
    );
  }
  return lines;
}

const isExecutable = (path, bytes) => path.startsWith(".eval-bin/") || (bytes[0] === 0x23 && bytes[1] === 0x21);

// The setup.sh text for one case folder (LF only, deterministic).
// Every file of a case's input/ folder, as build-scaffold reads it (slash-separated, relative to input/): what setup.sh
// embeds or reads. Each must be tracked by git, or a fresh clone's setup.sh cannot be rebuilt (test/evals.test.js).
export function caseInputFiles(caseDir) {
  return inputFiles(join(caseDir, "input"), caseDir);
}

export function buildSetup(caseDir) {
  const where = caseDir;
  const input = join(caseDir, "input");
  const all = inputFiles(input, where);
  const history = readHistory(input, all, where);
  const files = all.filter((f) => f !== HISTORY && f !== PLATFORM && f !== GENERATED);
  const platform = readPlatform(input, files, where);
  const generated = readGenerated(input, files, where);
  const lines = [
    "#!/usr/bin/env bash",
    HEADER,
    "# Recreates this case's input/ folder in the current folder (the evaluation's workspace).",
    "# Rebuild: node toolkit/plugins/a4e/evals/build-scaffold.mjs",
    "set -euo pipefail",
    ""
  ];
  const dirs = [...new Set(files.map((f) => workspacePath(f).split("/").slice(0, -1).join("/")).filter(Boolean))].sort(byCodePoint);
  for (const d of dirs) lines.push(`mkdir -p -- ${quote(d)}`);
  const executables = [];
  const finalBytes = new Map();
  // Writes `bytes` to the workspace path of the fixture file `f` (the redirect keeps an existing file's mode).
  const emit = (f, bytes) => {
    const to = quote(workspacePath(f));
    if (bytes.length === 0) {
      lines.push(`: > ${to}`);
    } else {
      lines.push(`base64 -d > ${to} <<'${EOF_MARK}'`);
      lines.push(...(bytes.toString("base64").match(/.{1,76}/g)));
      lines.push(EOF_MARK);
    }
  };
  for (const f of files) {
    const bytes = readFileSync(join(input, f));
    finalBytes.set(f, bytes);
    emit(f, bytes);
    if (isExecutable(f, bytes)) executables.push(f);
  }
  if (executables.length > 0) lines.push(`chmod +x -- ${executables.map((f) => quote(workspacePath(f))).join(" ")}`);
  lines.push(...generatedLines(generated));
  if (history) {
    lines.push(
      "",
      "git init -q",
      `git symbolic-ref HEAD ${quote(`refs/heads/${history.branch}`)}`,
      "git config core.autocrlf false",
      "git config commit.gpgsign false",
      `git config user.name ${quote(AUTHOR)}`,
      `git config user.email ${quote(EMAIL)}`,
      "printf '%s\\n' '.eval-*/' >> .git/info/exclude"
    );
    // An entry with `content` commits that earlier text of the file; a later plain entry commits input/'s bytes
    // again. After the last commit every file holds input/'s bytes, so a file whose last committed text was an
    // earlier one is left changed and not committed.
    const holdsEarlier = new Set();
    history.commits.forEach((c, i) => {
      for (const entry of c.files) {
        if (entry.content !== undefined) {
          emit(entry.path, Buffer.from(entry.content, "utf8"));
          holdsEarlier.add(entry.path);
        } else if (holdsEarlier.delete(entry.path)) {
          emit(entry.path, finalBytes.get(entry.path));
        }
      }
      const at = new Date(BASE_TIME + i * 60_000).toISOString().replace(".000Z", "Z");
      lines.push(`git add -- ${c.files.map((e) => quote(workspacePath(e.path))).join(" ")}`);
      lines.push(`GIT_AUTHOR_DATE=${quote(at)} GIT_COMMITTER_DATE=${quote(at)} git commit -q --no-verify -m ${quote(c.message)}`);
    });
    for (const f of [...holdsEarlier].sort(byCodePoint)) emit(f, finalBytes.get(f));
  }
  if (platform) lines.push(...platformLines(platform));
  return `${lines.join("\n")}\n`;
}

// Writes every case's setup.sh; returns the paths written.
export function writeScaffolds(evalsDir = EVALS_DIR) {
  return findCases(evalsDir).map((dir) => {
    const path = join(dir, "setup.sh");
    writeFileSync(path, buildSetup(dir));
    return path;
  });
}

// The setup.sh paths that are missing or differ from a fresh build (byte comparison).
export function checkScaffolds(evalsDir = EVALS_DIR) {
  return findCases(evalsDir).filter((dir) => {
    const path = join(dir, "setup.sh");
    return !existsSync(path) || !readFileSync(path).equals(Buffer.from(buildSetup(dir), "utf8"));
  }).map((dir) => join(dir, "setup.sh"));
}

// Returns the exit code: 0 written or up to date, 1 stale (--check), 2 usage or fixture error.
export function main(argv, { evalsDir = EVALS_DIR, stdout = process.stdout, stderr = process.stderr } = {}) {
  let values;
  try {
    ({ values } = parseArgs({ args: argv, options: { check: { type: "boolean" }, help: { type: "boolean", short: "h" } }, strict: true, allowPositionals: false }));
  } catch (err) {
    stderr.write(`build-scaffold: ${err.message}\nusage: node build-scaffold.mjs [--check]\n`);
    return 2;
  }
  if (values.help) {
    stdout.write("usage: node build-scaffold.mjs [--check]\n  writes each case's setup.sh from its input/ folder; --check only compares\n");
    return 0;
  }
  try {
    if (values.check) {
      const stale = checkScaffolds(evalsDir);
      if (stale.length === 0) {
        stdout.write("every setup.sh is up to date\n");
        return 0;
      }
      for (const path of stale) stderr.write(`stale or missing: ${path}\n`);
      stderr.write("run node toolkit/plugins/a4e/evals/build-scaffold.mjs and commit the result\n");
      return 1;
    }
    for (const path of writeScaffolds(evalsDir)) stdout.write(`wrote ${path}\n`);
    return 0;
  } catch (err) {
    if (!(err instanceof ScaffoldError)) throw err;
    stderr.write(`build-scaffold: ${err.message}\n`);
    return 2;
  }
}

const invokedDirectly = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exitCode = main(process.argv.slice(2));
