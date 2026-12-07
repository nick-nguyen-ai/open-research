import { readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { isMap, isScalar, isSeq, parseDocument } from "yaml";
import { listFiles, resolveInside } from "../../files.js";
import { hashFile } from "../../fingerprint.js";
import { fencedBlocks, imageReferences, sectionOf } from "../../prose.js";
import { runField } from "../../runs.js";
import { lineOffset } from "../claims.js";

// The script checks that belong to the Tutorial type only (spec 8.5; tutorial.yaml): U3 pinned installs
// in the Setup section, U4 code and output blocks in the Steps and Verify sections, U9 the Tested on
// record, U11.s alt text that names code, a terminal or a console, and U12 the one clean recorded run
// (N14). Paths in output blocks and run records are relative to evidence/, as in the claim registry.
export const CHECKS = ["U3", "U4", "U9", "U11.s", "U12"];
export const KIND = "publication";

const TUTORIAL_RULE = "typechecks-tutorial";
const toLines = (text) => String(text).split(/\r\n|\r|\n/);
const normalise = (text) => String(text).replace(/\r\n|\r/g, "\n").replace(/\n$/, "");

// The lines of a section that are outside fenced code, and the fenced blocks, with 1-based body lines.
function sectionParts(body, heading) {
  const section = sectionOf(body, heading);
  if (!section) return null;
  const blocks = fencedBlocks(section.text).map((b) => ({ ...b, line: b.line + section.startLine - 1 }));
  const fenced = new Set();
  for (const b of blocks) for (let i = b.line; i <= b.line + b.lines.length + 1; i++) fenced.add(i);
  const prose = toLines(section.text)
    .map((text, i) => ({ text, line: section.startLine + i }))
    .filter((l) => !fenced.has(l.line));
  return { blocks, prose };
}

// ---- U3: every install command in the Setup section pins a version ----------------------------------------

// The installers U3 reads (spec 8.5); any other installer is a reviewer matter under U2. A command is found
// wherever it starts a word, so `uv pip install`, `sudo pip install`, `RUN pip install` and
// `conda run -n env pip install` are read too, and so are options before the subcommand, with or without a value
// (`pip -q install`, `npm --prefix ./app install`).
// `locks`: the lock files npm, pnpm and yarn read by themselves, by name. pip, uv pip and conda read no lock file
// by themselves (`requirements: true`): their lock is a requirements, pylock.toml or environment file whose every requirement
// is pinned, and it counts only when the install command takes it (`-r`, `-c`, `--file`, `-f`, or the file
// `uv pip sync` installs). `named`: a command that installs only from the files it names.
const before = (sub) => String.raw`(?:\s+--?[A-Za-z][\w-]*(?:=\S+|\s+(?!-|(?:${sub})(?:\s|$))\S+)?)*\s+(?:${sub})(?=\s|$)`;
const INSTALLERS = [
  { re: new RegExp(String.raw`(?:^|\s)(?:python[\d.]*\s+-m\s+)?pip[\d.]*${before("install")}`), kind: "pip", requirements: true, locks: [] },
  { re: new RegExp(String.raw`(?:^|\s)uv${before("pip")}${before("sync")}`), kind: "pip", requirements: true, locks: [], named: true, sync: true },
  { re: new RegExp(String.raw`(?:^|\s)npm${before("install|i|add")}`), kind: "npm", locks: ["package-lock.json", "npm-shrinkwrap.json"] },
  { re: new RegExp(String.raw`(?:^|\s)pnpm${before("add|install|i")}`), kind: "npm", locks: ["pnpm-lock.yaml"] },
  { re: new RegExp(String.raw`(?:^|\s)yarn${before("add|install")}`), kind: "npm", locks: ["yarn.lock"] },
  { re: new RegExp(String.raw`(?:^|\s)conda${before("env")}${before("create|update")}`), kind: "condaEnv", requirements: true, locks: [], named: true },
  { re: new RegExp(String.raw`(?:^|\s)conda${before("install|create")}`), kind: "conda", requirements: true, locks: [] }
];
// Options that take a value, by installer; `FROM_FILE` options name a file the command installs from or is
// constrained by, and `TARGET` options name what is installed (`pip install -e .`).
const VALUE_OPTIONS = {
  pip: ["-r", "--requirement", "-c", "--constraint", "-e", "--editable", "-i", "--index-url", "--extra-index-url", "-f", "--find-links",
    "-t", "--target", "--prefix", "--root", "--src", "--python", "-p", "--platform", "--python-version", "--implementation", "--abi",
    "--upgrade-strategy", "--cache-dir", "--log", "--proxy", "--retries", "--timeout", "--trusted-host", "--cert", "--client-cert",
    "--no-binary", "--only-binary", "--config-settings", "-C", "--report", "--progress-bar", "--exists-action"],
  npm: ["--prefix", "--registry", "-w", "--workspace", "--filter", "--omit", "--include", "--tag", "--cache", "--userconfig", "-C", "--dir", "--cwd"],
  conda: ["-c", "--channel", "-n", "--name", "-p", "--prefix", "--file"],
  condaEnv: ["-f", "--file", "-n", "--name", "-p", "--prefix"]
};
const FROM_FILE = { pip: ["-r", "--requirement", "-c", "--constraint"], npm: [], conda: ["--file"], condaEnv: ["-f", "--file"] };
const TARGET = { pip: ["-e", "--editable"], npm: [], conda: [], condaEnv: [] };
// A pinned package, in each installer's own syntax: pip `name==1.2` or `name[extra]===1.2`, npm `name@1.2` or
// `@scope/name@1.2`, conda `name=1.2`, `name==1.2` or `channel::name=1.2=build`.
const PINNED_RE = {
  pip: /^[A-Za-z0-9_][\w.-]*(?:\[[^\]]*\])?===?(\d[\w.+!-]*)$/,
  npm: /^(?:@[\w.-]+\/)?[A-Za-z0-9_][\w.-]*@(\d[\w.+-]*)$/,
  conda: /^(?:[\w.-]+::)?[A-Za-z0-9_][\w.-]*==?(\d[\w.+!-]*)(?:=[\w.+-]+)?$/
};
const WILDCARD_RE = /(?:^|\.)[xX*](?:\.|$)|\*/;
const NAME_RE = /^(?:[\w.-]+::)?((?:@[\w.-]+\/)?[A-Za-z0-9_][\w.-]*)/;
const LOCK_PATH_RE = /(?:^|[\s`'"(\[=])(?:\.\/)?(evidence\/code\/[^\s`'")\]]+)/g;
const CODE_DIR = "evidence/code/";

const pinned = (token, kind) => {
  const m = PINNED_RE[kind].exec(token);
  return Boolean(m) && !WILDCARD_RE.test(m[1]);
};
const nameOf = (spec) => (NAME_RE.exec(spec)?.[1] ?? "").toLowerCase().replace(/[-_.]+/g, "-");
const unquote = (t) => t.replace(/^(["'])(.*)\1$/, "$2");
const cleanPath = (p) => posix.normalize(unquote(p).replace(/[.,;:]+$/, "")).replace(/^\.\//, "");
// A path as a message may show it: a URL may carry a token, so it is never echoed.
const shownPath = (p) => (/:\/\//.test(p) ? "a URL" : cleanPath(p));

// What an install argument is: a package from an index (pinned or not), a VCS URL (pinned to a commit or tag,
// or not), or a source that pins nothing by itself: a local path, an archive or another URL, which needs a lock
// file. pip reads `name @ <url>` as the URL; npm reads `o/r`, `github:o/r` and `git+<url>` as a repository and
// `#<ref>` as its commit or tag. In a pip VCS URL the ref follows the last `@` of the path, after any user name.
function classify(token, kind) {
  const direct = kind === "pip" ? /^[A-Za-z0-9][\w.-]*(?:\[[^\]]*\])?\s*@\s*(\S+)$/.exec(token) : null;
  const target = direct && /:|^[.\/~]/.test(direct[1]) ? direct[1] : token;
  if (kind === "pip" && /^(?:git|hg|svn|bzr)\+/i.test(target)) {
    const path = target.replace(/^[^:]+:\/\//, "").replace(/^[^/@]*@/, "").replace(/[#?].*$/, "");
    return { kind: "vcs", pinned: /@[^@/]+$/.test(path) };
  }
  const local = /^[.\/~]|^file:/i.test(target);
  if (kind === "npm" && !local && (/^(?:git\+|git:\/\/|github:|gitlab:|bitbucket:|gist:)/i.test(target) || /^[\w-][\w.-]*\/[\w.-]+(?:#.*)?$/.test(target))) {
    const ref = /#(.+)$/.exec(target)?.[1] ?? "";
    return { kind: "vcs", pinned: ref !== "" && !/^semver:/i.test(ref) };
  }
  const source = local || /:\/\/|\\/.test(target) || /\.(?:whl|tar\.gz|tar\.bz2|tgz|zip|conda)$/i.test(target) ||
    (target.includes("/") && !(kind === "npm" && target.startsWith("@")));
  if (source) return { kind: "source", shown: /:\/\//.test(target) ? "a URL" : target };
  return { kind: "package", pinned: pinned(token, kind), name: nameOf(token), shown: token };
}

// The shell commands on one line: a prompt, a notebook `!` or `%`, a comment and environment assignments go.
function commandsOf(line) {
  const text = line.replace(/^\s*(?:\$|>|!|%)\s*/, "");
  if (/^\s*#/.test(text)) return [];
  return text.split(/&&|\|\||;|\|/).map((part) => part.replace(/\s#.*$/, "").trim().replace(/^(?:[A-Za-z_]\w*=\S*\s+)+/, ""));
}

function parseInstall(command) {
  const installer = INSTALLERS.find((i) => i.re.test(command));
  if (!installer) return null;
  const { kind } = installer;
  const at = installer.re.exec(command);
  const tokens = (command.slice(at.index + at[0].length).match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(unquote);
  const targets = [];
  const files = [];
  for (let i = 0; i < tokens.length; i++) {
    let t = tokens[i];
    if (/^[<>]|^\d*>/.test(t)) break; // a redirection ends the arguments
    if (t.startsWith("-")) {
      let [flag, value] = t.split(/=(.*)/s);
      // An attached short option value: `-rrequirements.txt`.
      if (value === undefined && /^-[A-Za-z]./.test(t) && VALUE_OPTIONS[kind].includes(t.slice(0, 2))) [flag, value] = [t.slice(0, 2), t.slice(2)];
      if (value === undefined && VALUE_OPTIONS[kind].includes(flag)) value = tokens[++i];
      if (value === undefined) continue;
      if (FROM_FILE[kind].includes(flag)) files.push({ path: value });
      if (TARGET[kind].includes(flag)) targets.push(classify(value, kind));
      continue;
    }
    // `uv pip sync` installs exactly the files it is given; `conda env create` and `update` read only `-f`.
    if (installer.sync) {
      files.push({ path: t });
      continue;
    }
    if (kind === "condaEnv") continue;
    // pip's direct reference written with spaces: `name @ <url>`.
    if (kind === "pip" && tokens[i + 1] === "@" && tokens[i + 2] !== undefined) t = `${t} @ ${tokens[(i += 2)]}`;
    targets.push(classify(t, kind));
  }
  return { ...installer, targets, files };
}

// The install commands in the Setup section's code: its fenced blocks (a line ending in `\` continues on
// the next) and the inline code of its prose. Prose itself is not read.
function setupCommands(parts) {
  const found = [];
  for (const b of parts.blocks) {
    let pending = null;
    b.lines.forEach((text, i) => {
      const line = b.line + 1 + i;
      const joined = pending ? { text: `${pending.text} ${text}`, line: pending.line } : { text, line };
      if (/\\\s*$/.test(text)) {
        pending = { text: joined.text.replace(/\\\s*$/, ""), line: joined.line };
        return;
      }
      pending = null;
      found.push(joined);
    });
    if (pending) found.push(pending);
  }
  for (const l of parts.prose) for (const m of l.text.matchAll(/`([^`]+)`/g)) found.push({ text: m[1], line: l.line });
  return found.flatMap(({ text, line }) => commandsOf(text).map(parseInstall).filter(Boolean).map((cmd) => ({ ...cmd, line })));
}

// A file under evidence/code/ that the contribution holds, as a path relative to the contribution folder, or null.
function codeFile(c, path) {
  const p = cleanPath(path);
  if (!p.startsWith(CODE_DIR)) return null;
  const r = resolveInside(c.dir, p);
  try {
    return r.ok && statSync(r.abs).isFile() ? p : null;
  } catch {
    return null;
  }
}

// Reads a requirements file (pip `-r`/`-c`, `uv pip sync`, conda `--file`) line by line: every requirement must be
// pinned, and a nested `-r` or `-c` is followed. Comments, blank lines and options (`--hash`, `--index-url`) are
// skipped, a line ending in `\` continues on the next, and an environment marker after `;` is not part of the version.
// A local path, an archive or another URL is allowed (the project itself, which the file's pins constrain), but only a
// pinned package or a VCS URL with a commit or tag counts as a pin. A conda `@EXPLICIT` file lists exact package URLs.
// Returns { problem, names, count }: the first problem as a message part, the names pinned and the number of pins.
function readRequirements(c, path, kind, seen = new Set()) {
  if (seen.has(path)) return { problem: null, names: new Set(), count: 0 };
  seen.add(path);
  let text = "";
  try {
    text = readFileSync(resolveInside(c.dir, path).abs, "utf8");
  } catch {
    return { problem: `installs from ${path}, which cannot be read`, names: new Set(), count: 0 };
  }
  const logical = [];
  toLines(text).forEach((raw, i) => {
    const last = logical[logical.length - 1];
    if (last?.open) last.text += ` ${raw}`;
    else logical.push({ text: raw, line: i + 1, kind });
    const now = logical[logical.length - 1];
    now.open = /\\\s*$/.test(now.text);
    now.text = now.text.replace(/\\\s*$/, "");
  });
  return readEntries(c, path, logical, seen);
}

// Reads a conda environment file (`conda env create -f`): each entry of `dependencies` is a conda requirement, and
// each entry of its `pip:` list a pip requirement, read as in a requirements file, with its line in the file.
function readEnvironment(c, path) {
  const none = { names: new Set(), count: 0 };
  let text = "";
  try {
    text = readFileSync(resolveInside(c.dir, path).abs, "utf8");
  } catch {
    return { ...none, problem: `installs from ${path}, which cannot be read` };
  }
  const doc = parseDocument(text);
  if (doc.errors.length > 0) return { ...none, problem: `installs from ${path}, which is not a YAML environment file` };
  const lineAt = (node) => (Array.isArray(node.range) ? text.slice(0, node.range[0]).split("\n").length : 1);
  const entries = [];
  const deps = doc.get("dependencies", true);
  for (const item of isSeq(deps) ? deps.items : []) {
    if (isScalar(item) && typeof item.value === "string") entries.push({ text: item.value, line: lineAt(item), kind: "conda" });
    if (isMap(item) && isSeq(item.get("pip", true))) {
      for (const pip of item.get("pip", true).items) {
        if (isScalar(pip) && typeof pip.value === "string") entries.push({ text: pip.value, line: lineAt(pip), kind: "pip" });
      }
    }
  }
  return readEntries(c, path, entries, new Set([path]));
}

// A PEP 751 lock file (`pylock.toml`, `pylock.<name>.toml`), which uv installs from (`uv pip sync`, `uv pip install -r`).
// U3 reads only what it needs, line by line, with no TOML library: each `[[packages]]` table's `name`, its `version`,
// and its source. A package pins when it has an exact `version`, or is a VCS source with a `commit-id`; a `directory`
// or `archive` source is allowed (the project itself) but is no pin. Any other table ends the package.
const PYLOCK_RE = /^pylock\.(?:[^.]+\.)?toml$/;

function readPylock(c, path) {
  const out = { problem: null, names: new Set(), count: 0 };
  let text = "";
  try {
    text = readFileSync(resolveInside(c.dir, path).abs, "utf8");
  } catch {
    return { ...out, problem: `installs from ${path}, which cannot be read` };
  }
  const packages = [];
  let current = null;
  let table = null; // the package's sub-table, `vcs`, `directory`, `archive`, ...
  toLines(text).forEach((raw, i) => {
    const line = raw.replace(/^\s+/, "");
    const header = /^\[\[?\s*([^\]]+?)\s*\]\]?\s*(?:#.*)?$/.exec(line);
    if (header) {
      if (/^\[\[/.test(line) && header[1] === "packages") {
        current = { line: i + 1, name: "", version: "", source: "", commit: false };
        packages.push(current);
        table = null;
      } else if (current && header[1].startsWith("packages.")) {
        table = header[1].slice("packages.".length);
        if (["vcs", "directory", "archive"].includes(table)) current.source = table;
      } else {
        current = null;
      }
      return;
    }
    if (!current) return;
    const key = /^([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(line);
    if (!key) return;
    const value = /^"([^"]*)"/.exec(key[2])?.[1];
    if (table === null && key[1] === "name" && value !== undefined) {
      current.name = value;
      current.line = i + 1;
    } else if (table === null && key[1] === "version" && value !== undefined) current.version = value;
    else if (table === null && ["vcs", "directory", "archive"].includes(key[1])) {
      current.source = key[1];
      if (/(?:^|[\s{,])commit-id\s*=\s*"[^"]+"/.test(key[2])) current.commit = true;
    } else if (table === "vcs" && key[1] === "commit-id" && value) current.commit = true;
  });
  for (const p of packages) {
    const at = `${path}, whose line ${p.line}`;
    const name = nameOf(p.name) || "a package";
    if (p.version !== "") {
      out.names.add(nameOf(p.name));
      out.count += 1;
    } else if (p.source === "vcs") {
      if (!p.commit) return { ...out, problem: `installs from ${at} names ${name}, a VCS source with no commit-id` };
      out.count += 1;
    } else if (p.source === "") {
      return { ...out, problem: `installs from ${at} names ${name} without an exact version` };
    }
  }
  return out;
}

function readEntries(c, path, entries, seen) {
  const out = { problem: null, names: new Set(), count: 0 };
  for (const { text: raw, line, kind } of entries) {
    const entry = raw.replace(/(?:^|\s)#.*$/, "").trim();
    if (entry === "") continue;
    if (kind === "conda" && entry === "@EXPLICIT") return { ...out, count: out.count + 1 };
    const at = `${path}, whose line ${line}`;
    if (entry.startsWith("-")) {
      const nested = /^(?:-r|--requirement|-c|--constraint)(?:\s*=\s*|\s+|(?<=^-[rc]))(\S+)$/.exec(entry);
      const editable = /^(?:-e|--editable)(?:\s*=\s*|\s+)(\S+)$/.exec(entry);
      if (nested) {
        const target = codeFile(c, posix.join(posix.dirname(path), nested[1]));
        if (!target) return { ...out, problem: `installs from ${at} includes ${shownPath(nested[1])}, which is not a file under evidence/code/ that the contribution holds` };
        const inner = readRequirements(c, target, kind, seen);
        if (inner.problem) return { ...out, problem: inner.problem };
        for (const n of inner.names) out.names.add(n);
        out.count += inner.count;
      } else if (editable) {
        const t = classify(editable[1], "pip");
        if (t.kind === "vcs" && !t.pinned) return { ...out, problem: `installs from ${at} names a VCS URL with no commit or tag` };
        if (t.kind === "vcs") out.count += 1;
      }
      continue;
    }
    const spec = entry.replace(/\s--\S+(?:\s+[^-\s]\S*)?/g, "").split(";")[0].trim();
    // conda also writes a version after a space (`numpy 1.26.4`, `numpy 1.26.4 py312_0`).
    const compact = kind === "conda" && !/[=<>!~@]/.test(spec) ? spec.replace(/\s+/g, "=") : spec.replace(/\s+/g, "");
    const t = classify(/\s@\s/.test(spec) || /:\/\/|^[.\/~]/.test(spec) ? spec : compact, kind);
    if (t.kind === "vcs" && !t.pinned) return { ...out, problem: `installs from ${at} names a VCS URL with no commit or tag` };
    if (t.kind === "package" && !t.pinned) return { ...out, problem: `installs from ${at} names ${t.name || "a package"} without an exact version` };
    if (t.kind === "package") out.names.add(t.name);
    if (t.kind !== "source") out.count += 1;
  }
  return out;
}

// Whether a file under evidence/code/ is a lock file of the installer. For npm, pnpm and yarn: one of their own
// lock files, by name. For pip, uv pip and conda: a requirements file, a `pylock.toml`, a conda `@EXPLICIT` file or (for
// `conda env create -f`) an environment file, whose every requirement is pinned and which pins something.
// Returns { problem, names }.
function lockOf(c, path, installer) {
  if (!installer.requirements) {
    return installer.locks.includes(posix.basename(path))
      ? { problem: null, names: new Set() }
      : { problem: `installs from ${path}, which is not a ${installer.locks.join(" or ")}`, names: new Set() };
  }
  const read = installer.kind === "condaEnv" && /\.ya?ml$/i.test(path)
    ? readEnvironment(c, path)
    : installer.kind === "pip" && PYLOCK_RE.test(posix.basename(path))
      ? readPylock(c, path)
      : readRequirements(c, path, installer.kind === "condaEnv" ? "conda" : installer.kind);
  if (!read.problem && read.count === 0) return { ...read, problem: `installs from ${path}, which holds no pinned requirement, so it pins nothing` };
  return read;
}

function checkInstalls(c, findings, offset) {
  const parts = sectionParts(c.body ?? "", "Setup");
  if (!parts) return; // C-S2 reports a missing Setup section
  const commands = setupCommands(parts);
  const sectionText = sectionOf(c.body ?? "", "Setup").text;
  // The lock files the Setup section names: paths under evidence/code/ in its text or in its install commands.
  const named = [...sectionText.matchAll(LOCK_PATH_RE)].map((m) => m[1]).concat(commands.flatMap((cmd) => cmd.files.map((f) => f.path)));
  const lockPaths = [...new Set(named.map((p) => codeFile(c, p)).filter(Boolean))];
  const fileOf = (file) => {
    const f = cleanPath(file);
    return lockPaths.find((p) => p === f) ?? lockPaths.find((p) => p.endsWith(`/${f}`)) ?? null;
  };
  const FIX = "pin every package to an exact version (pip install name==1.2.3, npm install name@1.2.3, conda install name=1.2.3) and every " +
    "VCS install to a commit or tag (git+https://host/org/repo@v1.2.3), or install from a lock file kept under evidence/code/: for pip and conda " +
    "the install command itself takes it (pip install -r evidence/code/requirements.txt, uv pip sync <file>, conda install --file <file>, " +
    "conda env create -f <file>), and a requirements or environment file counts only when every requirement in it pins an exact version; " +
    "for npm, pnpm and yarn, keep their own lock file under evidence/code/ and name its path in the Setup section";
  for (const cmd of commands) {
    const problems = [];
    // The files the command installs from or is constrained by, each of which must be a lock file.
    const constrained = new Set();
    let ownLock = false;
    for (const file of cmd.files) {
      const path = fileOf(file.path);
      if (!path) {
        problems.push(`installs from ${shownPath(file.path)}, which is not a file under evidence/code/ that the Setup section names and the contribution holds`);
        continue;
      }
      const lock = lockOf(c, path, cmd);
      if (lock.problem) problems.push(lock.problem);
      else {
        ownLock = true;
        for (const n of lock.names) constrained.add(n);
      }
    }
    const unpinned = cmd.targets.filter((t) => t.kind === "package" && !t.pinned && !constrained.has(t.name));
    if (unpinned.length > 0) problems.push(`installs ${unpinned.map((t) => t.shown).join(", ")} without an exact version`);
    const vcs = cmd.targets.filter((t) => t.kind === "vcs" && !t.pinned);
    if (vcs.length > 0) problems.push(`installs from ${vcs.length === 1 ? "a VCS URL" : `${vcs.length} VCS URLs`} with no commit or tag`);
    // A command that installs only from the files it names (`uv pip sync`, `conda env create`) must name one.
    if (cmd.named && cmd.files.length === 0) problems.push("names no file to install from: give it the lock file under evidence/code/");
    // A local path, an archive or a URL, or a manifest install (npm, pnpm, yarn with no package), pins nothing
    // itself. pip, uv pip and conda read no lock file by themselves, so the command must take one (spec 8.5: a lock
    // file "that the setup installs from"); npm, pnpm and yarn read their own, which the Setup section names.
    const sources = cmd.targets.filter((t) => t.kind === "source");
    const manifest = cmd.kind === "npm" && cmd.targets.length === 0;
    const locked = ownLock || (!cmd.requirements && lockPaths.some((p) => lockOf(c, p, cmd).problem === null));
    if ((sources.length > 0 || manifest) && !locked) {
      const what = manifest ? "from the project's manifest" : sources.map((t) => t.shown).join(", ");
      problems.push(cmd.requirements
        ? `installs ${what}, but the command itself installs from no lock file under evidence/code/ (${cmd.kind === "pip" ? "-r or -c" : "--file"} with a requirements file that pins every requirement)`
        : `installs ${what}, but the Setup section names no lock file (${cmd.locks.join(" or ")}) under evidence/code/ that the contribution holds`);
    }
    if (problems.length === 0) continue;
    findings.push({ file: c.file, rule: TUTORIAL_RULE, check: "U3", line: cmd.line + offset, message: `the install command on line ${cmd.line + offset} ${problems.join("; and ")}`, fix: FIX });
  }
}

// ---- U4: every block in Steps and Verify is named code or an output block equal to a run's file ----------

// Info strings that name no programming language: an example tagged with one of these is output in disguise.
const NOT_A_LANGUAGE = ["text", "txt", "plain", "plaintext", "nohighlight", "output", "out", "log", "console", "shell-session", "terminal"];
const OUTPUT_RE = /^output\s+file=(?:"([^"]*)"|'([^']*)'|(\S+))\s*$/;

function outputBlocks(c) {
  const blocks = [];
  for (const heading of ["Steps", "Verify"]) blocks.push(...(sectionParts(c.body ?? "", heading)?.blocks ?? []));
  return blocks;
}

// The run records of the contribution that list `path` among their outputs.
function runsListing(c, path) {
  return (c.evidence?.runs ?? []).flatMap((record) => {
    const outputs = runField(record.data, "outputs");
    const listed = Array.isArray(outputs) ? outputs.find((o) => typeof o?.path === "string" && posix.normalize(o.path) === path) : undefined;
    return listed ? [{ record, listed }] : [];
  });
}

function checkOutputBlock(c, block, path, evidenceDir) {
  if (!path) return { message: `the output block on line ${block.line} names no file`, fix: "write the block's info string as output file=<path>, the run output's path relative to evidence/" };
  const resolved = resolveInside(evidenceDir, path);
  if (!resolved.ok) {
    return resolved.reason === "missing"
      ? { message: `the output block on line ${block.line} shows evidence/${path}, which does not exist`, fix: "run the tutorial through the run wrapper so it writes the file, or correct the path (relative to evidence/)" }
      : { message: `the output block on line ${block.line} names the path "${path}", which is not allowed (${resolved.reason})`, fix: "write the path relative to evidence/, with forward slashes and no .. segments" };
  }
  const listings = runsListing(c, posix.normalize(path));
  const RERUN = "run the whole tutorial again through the run wrapper so a run that exits with code 0 writes and lists the file, then copy the block from it";
  if (listings.length === 0) return { message: `the output block on line ${block.line} shows evidence/${path}, which no run record lists among its outputs`, fix: RERUN };
  const good = listings.filter(({ record }) => runField(record.data, "exit_code") === 0);
  if (good.length === 0) {
    const ids = listings.map(({ record }) => `"${record.data?.id ?? "?"}"`).join(", ");
    return { message: `the output block on line ${block.line} shows evidence/${path}, an output only of run ${ids}, which did not exit with code 0`, fix: RERUN };
  }
  // The file is as one of the successful runs recorded it.
  const hash = hashFile(resolved.abs);
  if (!good.some(({ listed }) => typeof listed.sha256 !== "string" || listed.sha256.toLowerCase() === hash)) {
    const ids = good.map(({ record }) => `"${record.data?.id ?? "?"}"`).join(", ");
    return { message: `evidence/${path}, shown on line ${block.line}, changed after run ${ids} recorded it`, fix: "restore the file the run wrote, or run the tutorial again and copy the new output" };
  }
  let file = "";
  try {
    file = readFileSync(resolved.abs, "utf8");
  } catch {
    // an unreadable file differs from any block
  }
  const want = toLines(normalise(file));
  const have = toLines(normalise(block.lines.join("\n")));
  if (want.join("\n") === have.join("\n")) return null;
  let at = 0;
  while (at < want.length && at < have.length && want[at] === have[at]) at++;
  return {
    message: `the output block on line ${block.line} differs from evidence/${path} (first at line ${at + 1} of the block)`,
    fix: `copy the block from evidence/${path} exactly as the run wrote it; never type or edit expected output`
  };
}

function checkSteps(c, findings, offset) {
  const evidenceDir = join(c.dir, "evidence");
  const shown = [];
  for (const block of outputBlocks(c).map((b) => ({ ...b, line: b.line + offset }))) {
    const word = block.info.split(/\s+/)[0] ?? "";
    let problem = null;
    if (word === "output") {
      const m = OUTPUT_RE.exec(block.info);
      const path = m ? (m[1] ?? m[2] ?? m[3]) : "";
      problem = checkOutputBlock(c, block, path, evidenceDir);
      // U12 asks a clean run for every file shown; a path U4 refuses as unsafe is reported once, here.
      const safe = resolveInside(evidenceDir, path);
      if (path && (safe.ok || safe.reason === "missing")) shown.push(posix.normalize(path));
    } else if (word === "" || NOT_A_LANGUAGE.includes(word.toLowerCase())) {
      problem = {
        message: `the fenced block on line ${block.line} ${word === "" ? "has no language" : `is tagged "${word}", which is not a programming language`}: code needs its language, and expected output needs the tag output file=<path>`,
        fix: "tag code with its language (```bash, ```python) and show expected output as ```output file=<path>, copied from a file the clean run wrote"
      };
    }
    if (problem) findings.push({ file: c.file, rule: TUTORIAL_RULE, check: "U4", line: block.line, ...problem });
  }
  return [...new Set(shown)];
}

// ---- U9: the Tested on record ---------------------------------------------------------------------------

const LABEL_RE = /^\s*(?:[-*+]\s+)?(?:\*\*|__)?(Work|Environment|Date)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.*?)\s*$/i;

function utcDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === text ? d : null;
}

// `today` less six calendar months, the day of the month kept where the month has it (else its last day).
function sixMonthsBefore(today) {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth() - 6;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(today.getUTCDate(), last)));
}

// U9 depends on today's date, so it runs only on what is being changed: the --contribution folder, or, with a scope,
// the contributions the runner gives a publication rule (those in scope.changed). On a whole content root with no
// scope (a push to main, npm run validate) it does not run: a published Tutorial would otherwise start failing six
// months after its clean run. The runner does the scope filtering; this gate keeps only the date logic's need.
const datedChecksRun = (ctx) => Boolean(ctx.contributionDir) || ctx.scope != null;

function checkTestedOn(c, ctx, findings, offset) {
  const parts = sectionParts(c.body ?? "", "Tested on");
  if (!parts) return; // C-S2 reports a missing Tested on section
  const values = {};
  const at = {};
  for (const l of parts.prose) {
    const m = LABEL_RE.exec(l.text);
    if (!m) continue;
    const label = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
    if (values[label] === undefined || values[label] === "") {
      values[label] = m[2].replace(/^`|`$/g, "").trim();
      at[label] = l.line;
    }
  }
  const sectionLine = sectionOf(c.body ?? "", "Tested on").startLine - 1 + offset;
  const missing = ["Work", "Environment", "Date"].filter((label) => !values[label]);
  if (missing.length > 0) {
    findings.push({
      file: c.file, rule: TUTORIAL_RULE, check: "U9", line: sectionLine,
      message: `the Tested on section has no ${missing.map((l) => `${l}:`).join(", ")} line${missing.length === 1 ? "" : "s"} with a value`,
      fix: "give the Tested on section three lines from the clean run: Work: (what was run), Environment: (operating system, runtime and versions) and Date: (YYYY-MM-DD)"
    });
  }
  if (!values.Date) return;
  const line = at.Date + offset;
  const date = utcDate(values.Date);
  const today = utcDate(ctx.today);
  const RERUN = "run the whole tutorial again in a clean environment and write that run's date, YYYY-MM-DD, on the Date: line";
  if (!date) {
    findings.push({ file: c.file, rule: TUTORIAL_RULE, check: "U9", line, message: "the Date: line of the Tested on section is not a date written YYYY-MM-DD", fix: "write the date of the clean run as YYYY-MM-DD, for example 2026-11-30" });
  } else if (today && date > today) {
    findings.push({ file: c.file, rule: TUTORIAL_RULE, check: "U9", line, message: `the tested-on date ${values.Date} is after today (${ctx.today})`, fix: "write the date the clean run actually happened" });
  } else if (today && date < sixMonthsBefore(today)) {
    findings.push({ file: c.file, rule: TUTORIAL_RULE, check: "U9", line, message: `the tested-on date ${values.Date} is more than 6 months before today (${ctx.today})`, fix: RERUN });
  }
}

// ---- U11.s: alt text that names code, a terminal or a console -------------------------------------------

const SCREEN_RE = /\b(?:code|terminal|console)s?\b/i;

function checkAltText(c, findings, offset) {
  for (const img of imageReferences(c.body ?? "")) {
    if (!SCREEN_RE.test(img.alt)) continue;
    findings.push({
      file: c.file, rule: TUTORIAL_RULE, check: "U11.s", line: img.line + offset,
      message: `the image on line ${img.line + offset} has alt text that names code, a terminal or a console: code and terminal output must be text`,
      fix: "show the code in a fenced block with its language and the output in an output file=<path> block; keep images for what text cannot show, with alt text that says what they show"
    });
  }
}

// ---- U12: code under evidence/code/ and one clean recorded run ------------------------------------------

// A source file is code a reader can run: a script, a notebook, a query, a program, or a build, pipeline or
// infrastructure file. A lock file, a requirements file or data is not one.
const SOURCE_EXTENSIONS = [
  "py", "pyx", "ipynb", "r", "rmd", "qmd", "jl", "m", "sas", "do", "ado", "sps", "stan", // analysis
  "js", "mjs", "cjs", "ts", "tsx", "jsx", // JavaScript
  "sh", "bash", "zsh", "fish", "ps1", "psm1", "bat", "cmd", "awk", // shells
  "sql", "hql", // queries
  "go", "rs", "java", "kt", "kts", "scala", "sc", "groovy", "cs", "fs", "vb", "c", "cc", "cpp", "h", "hpp", "swift", "dart",
  "rb", "pl", "php", "lua", "ex", "exs", "erl", "hs", "ml", "clj", // programs
  "tf", "hcl", "nf", "wdl", "smk", "cwl" // infrastructure and pipelines
];
const SOURCE_RE = new RegExp(`\\.(?:${SOURCE_EXTENSIONS.join("|")})$`, "i");
const SOURCE_NAMES = ["Dockerfile", "Containerfile", "Makefile", "Justfile", "Snakefile"];

function hasSource(c) {
  const codeDir = join(c.dir, "evidence", "code");
  if (!resolveInside(join(c.dir, "evidence"), "code").ok) return false;
  try {
    return listFiles(codeDir).some((f) => {
      if (f.symlink || !(SOURCE_RE.test(f.path) || SOURCE_NAMES.includes(posix.basename(f.path)))) return false;
      try {
        return /\S/.test(readFileSync(f.abs, "utf8"));
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

// A clean run, read from the record as the wrapper writes it: the exit code it observed and the author's
// declaration that the environment was fresh. An exit code the author supplied does not count.
const isClean = (record) => record !== null && typeof record === "object" && record.observed?.exit_code === 0 && record.supplied?.environment_clean === true;
const afterTheFact = (record) => record !== null && typeof record === "object" && record.observed?.exit_code === undefined && record.supplied?.exit_code !== undefined;
// The outputs a run lists, each path with the hash the run recorded (null when it recorded none).
const outputsOf = (record) => new Map((Array.isArray(record.observed?.outputs) ? record.observed.outputs : [])
  .filter((o) => typeof o?.path === "string").map((o) => [posix.normalize(o.path), typeof o.sha256 === "string" ? o.sha256.toLowerCase() : null]));

function checkCleanRun(c, shown, findings) {
  if (!hasSource(c)) {
    findings.push({
      file: c.file, rule: TUTORIAL_RULE, check: "U12",
      message: "evidence/code/ holds no non-empty source file",
      fix: "put the script that runs the tutorial top to bottom under evidence/code/, with any lock file it installs from"
    });
  }
  const FIX = "write the tutorial's steps as one script and run it once, top to bottom, through the run wrapper in a fresh environment " +
    "with environment_clean: true in its run input, so one run record exits with code 0 and lists every output the Tutorial shows";
  const records = (c.evidence?.runs ?? []).map((r) => r.data);
  const clean = records.filter(isClean);
  if (clean.length === 0) {
    const late = records.filter(afterTheFact).map((r) => `"${r.id ?? "?"}"`);
    const why = late.length === 0 ? "" : `; run ${late.join(", ")} was recorded after the fact, so its exit code is the author's word and does not count`;
    findings.push({ file: c.file, rule: TUTORIAL_RULE, check: "U12", message: `no run record made by the run wrapper (which observes the exit code) has exit code 0 and environment_clean: true${why}`, fix: FIX });
    return;
  }
  // Each file shown must be listed by the clean run with the hash of the file as it is now, so the text shown is
  // what that run wrote. A file that is missing is reported by U4.
  const evidenceDir = join(c.dir, "evidence");
  const hashes = new Map(shown.flatMap((p) => {
    const r = resolveInside(evidenceDir, p);
    return r.ok ? [[p, hashFile(r.abs)]] : [];
  }));
  const holds = (outputs, p) => outputs.has(p) && (!hashes.has(p) || outputs.get(p) === null || outputs.get(p) === hashes.get(p));
  const gaps = clean.map((record) => {
    const outputs = outputsOf(record);
    return { record, missing: shown.filter((p) => !outputs.has(p)), differs: shown.filter((p) => outputs.has(p) && !holds(outputs, p)) };
  });
  if (gaps.some((g) => g.missing.length + g.differs.length === 0)) return;
  const best = gaps.reduce((a, b) => (b.missing.length + b.differs.length < a.missing.length + a.differs.length ? b : a));
  const split = shown.every((p) => clean.some((record) => holds(outputsOf(record), p)));
  const list = (paths) => paths.map((p) => `evidence/${p}`).join(", ");
  const lacks = [
    best.missing.length > 0 ? `lacks ${list(best.missing)}` : "",
    best.differs.length > 0 ? `recorded other content for ${list(best.differs)}` : ""
  ].filter(Boolean).join(" and ");
  findings.push({
    file: c.file, rule: TUTORIAL_RULE, check: "U12",
    message: split
      ? `the outputs the Tutorial shows are split across clean runs (${clean.map((r) => `"${r.id ?? "?"}"`).join(", ")}); one run must list them all, and run "${best.record.id ?? "?"}" ${lacks}`
      : `no clean run lists every output the Tutorial shows as the files now hold it: run "${best.record.id ?? "?"}" ${lacks}`,
    fix: FIX
  });
}

export function check(content, ctx) {
  const findings = [];
  for (const c of content.contributions) {
    if (c.frontmatter?.type !== "tutorial") continue;
    if (!ctx.standard.types.tutorial) continue;
    const offset = lineOffset(c);
    checkInstalls(c, findings, offset);
    const shown = checkSteps(c, findings, offset);
    if (datedChecksRun(ctx)) checkTestedOn(c, ctx, findings, offset);
    checkAltText(c, findings, offset);
    checkCleanRun(c, shown, findings);
  }
  return findings;
}
