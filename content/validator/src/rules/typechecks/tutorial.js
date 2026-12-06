import { readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { isText, listFiles, resolveInside } from "../../files.js";
import { hashFile } from "../../fingerprint.js";
import { fencedBlocks, imageReferences, sectionOf } from "../../prose.js";
import { runField } from "../../runs.js";
import { lineOffset } from "../claims.js";

// The script checks that belong to the Tutorial type only (spec 8.5; tutorial.yaml): U3 pinned installs
// in the Setup section, U4 code and output blocks in the Steps and Verify sections, U9 the Tested on
// record, U11.s alt text that names code, a terminal or a console, and U12 the one clean recorded run
// (N14). Paths in output blocks and run records are relative to evidence/, as in the claim registry.
export const CHECKS = ["U3", "U4", "U9", "U11.s", "U12"];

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
// `conda run -n env pip install` are read too. `locks`: with no package named, the command installs from the project's manifest and one of
// these lock files, which the Setup section must name under evidence/code/.
const INSTALLERS = [
  { re: /(?:^|\s)(?:python[\d.]*\s+-m\s+)?pip[\d.]*\s+install(?=\s|$)/, kind: "pip" },
  { re: /(?:^|\s)npm\s+(?:install|i|add)(?=\s|$)/, kind: "npm", locks: ["package-lock.json", "npm-shrinkwrap.json"] },
  { re: /(?:^|\s)pnpm\s+(?:add|install|i)(?=\s|$)/, kind: "npm", locks: ["pnpm-lock.yaml"] },
  { re: /(?:^|\s)yarn\s+(?:add|install)(?=\s|$)/, kind: "npm", locks: ["yarn.lock"] },
  { re: /(?:^|\s)conda\s+install(?=\s|$)/, kind: "conda" }
];
// Options that take a value, by installer; `FROM_FILE` options name the file the command installs from.
const VALUE_OPTIONS = {
  pip: ["-r", "--requirement", "-c", "--constraint", "-e", "--editable", "-i", "--index-url", "--extra-index-url", "-f", "--find-links",
    "-t", "--target", "--prefix", "--root", "--src", "--python", "-p", "--platform", "--python-version", "--implementation", "--abi",
    "--upgrade-strategy", "--cache-dir", "--log", "--proxy", "--retries", "--timeout", "--trusted-host", "--cert", "--client-cert",
    "--no-binary", "--only-binary", "--config-settings", "-C", "--report", "--progress-bar", "--exists-action"],
  npm: ["--prefix", "--registry", "-w", "--workspace", "--filter", "--omit", "--include", "--tag", "--cache", "--userconfig", "-C", "--dir", "--cwd"],
  conda: ["-c", "--channel", "-n", "--name", "-p", "--prefix", "--file"]
};
const FROM_FILE = { pip: ["-r", "--requirement"], npm: [], conda: ["--file"] };
// A pinned package: `name==1.2`, `name=1.2` or `name@1.2` (scoped npm and conda channel forms included).
const PINNED_RE = /^(?:[\w.-]+::)?(?:@[\w.-]+\/)?[A-Za-z0-9_][\w.-]*(?:\[[^\]]*\])?(?:===?|=|@)(\d[\w.+!-]*)(?:=[\w.+-]+)?$/;
const WILDCARD_RE = /(?:^|\.)[xX*](?:\.|$)|\*/;
const LOCK_PATH_RE = /(?:^|[\s`'"(\[=])(?:\.\/)?(evidence\/code\/[^\s`'")\]]+)/g;

const pinned = (token) => {
  const m = PINNED_RE.exec(token);
  return Boolean(m) && !WILDCARD_RE.test(m[1]);
};
// A local path, URL or archive is not a package from an index: what it installs is a reviewer matter (U2).
const notAPackage = (token, kind) =>
  /^[.\/~]/.test(token) || token.includes("://") || /^git\+/.test(token) || /\.(?:whl|tar\.gz|zip|tgz)$/.test(token) ||
  (token.includes("/") && !(kind === "npm" && token.startsWith("@")));
const unquote = (t) => t.replace(/^(["'])(.*)\1$/, "$2");
const cleanPath = (p) => posix.normalize(unquote(p).replace(/[.,;:]+$/, "")).replace(/^\.\//, "");

// The shell commands on one line: a prompt, a notebook `!` or `%`, a comment and environment assignments go.
function commandsOf(line) {
  const text = line.replace(/^\s*(?:\$|>|!|%)\s*/, "");
  if (/^\s*#/.test(text)) return [];
  return text.split(/&&|\|\||;|\|/).map((part) => part.replace(/\s#.*$/, "").trim().replace(/^(?:[A-Za-z_]\w*=\S*\s+)+/, ""));
}

function parseInstall(command) {
  const installer = INSTALLERS.find((i) => i.re.test(command));
  if (!installer) return null;
  const at = installer.re.exec(command);
  const tokens = (command.slice(at.index + at[0].length).match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map(unquote);
  const packages = [];
  const files = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^[<>]|^\d*>/.test(t)) break; // a redirection ends the arguments
    if (t.startsWith("-")) {
      const [flag, inline] = t.split(/=(.*)/s);
      const value = inline ?? (VALUE_OPTIONS[installer.kind].includes(flag) ? tokens[++i] : undefined);
      if (FROM_FILE[installer.kind].includes(flag) && value !== undefined) files.push(value);
      continue;
    }
    if (!notAPackage(t, installer.kind)) packages.push(t);
  }
  return { ...installer, packages, files };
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

function checkInstalls(c, findings, offset) {
  const parts = sectionParts(c.body ?? "", "Setup");
  if (!parts) return; // C-S2 reports a missing Setup section
  const sectionText = sectionOf(c.body ?? "", "Setup").text;
  const lockPaths = [...new Set([...sectionText.matchAll(LOCK_PATH_RE)].map((m) => cleanPath(m[1])))]
    .filter((p) => {
      const r = resolveInside(c.dir, p);
      return r.ok && statSync(r.abs).isFile();
    });
  const isLock = (file) => {
    const f = cleanPath(file);
    return lockPaths.some((p) => p === f || p.endsWith(`/${f}`));
  };
  const FIX = "pin every package to an exact version (pip install name==1.2.3, npm install name@1.2.3, conda install name=1.2.3), " +
    "or install from a lock file kept under evidence/code/ and name its path, evidence/code/<file>, in the Setup section";
  for (const cmd of setupCommands(parts)) {
    const problems = [];
    const unpinned = cmd.packages.filter((p) => !pinned(p));
    if (unpinned.length > 0) problems.push(`installs ${unpinned.join(", ")} without an exact version`);
    for (const file of cmd.files) {
      if (!isLock(file)) problems.push(`installs from ${cleanPath(file)}, which is not a lock file under evidence/code/ that the Setup section names and the contribution holds`);
    }
    if (cmd.locks && cmd.packages.length === 0 && !lockPaths.some((p) => cmd.locks.includes(posix.basename(p)))) {
      problems.push(`installs from the project's manifest, but the Setup section names no ${cmd.locks.join(" or ")} under evidence/code/ that the contribution holds`);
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
  const good = listings.find(({ record }) => runField(record.data, "exit_code") === 0);
  if (!good) {
    const ids = listings.map(({ record }) => `"${record.data?.id ?? "?"}"`).join(", ");
    return { message: `the output block on line ${block.line} shows evidence/${path}, an output only of run ${ids}, which did not exit with code 0`, fix: RERUN };
  }
  if (typeof good.listed.sha256 === "string" && good.listed.sha256.toLowerCase() !== hashFile(resolved.abs)) {
    return { message: `evidence/${path}, shown on line ${block.line}, changed after run "${good.record.data?.id ?? "?"}" recorded it`, fix: "restore the file the run wrote, or run the tutorial again and copy the new output" };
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

function inScope(c, ctx) {
  if (ctx.contributionDir) return true;
  return ctx.scope?.changed instanceof Set && ctx.scope.changed.has(c.dirName);
}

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

function hasSource(c) {
  const codeDir = join(c.dir, "evidence", "code");
  if (!resolveInside(join(c.dir, "evidence"), "code").ok) return false;
  try {
    return listFiles(codeDir).some((f) => {
      if (f.symlink || !isText(f.path)) return false;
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
const outputsOf = (record) => new Set((Array.isArray(record.observed?.outputs) ? record.observed.outputs : [])
  .filter((o) => typeof o?.path === "string").map((o) => posix.normalize(o.path)));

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
  const clean = (c.evidence?.runs ?? []).map((r) => r.data).filter(isClean);
  if (clean.length === 0) {
    findings.push({ file: c.file, rule: TUTORIAL_RULE, check: "U12", message: "no run record has exit code 0 and environment_clean: true", fix: FIX });
    return;
  }
  const missingFrom = clean.map((record) => ({ record, missing: shown.filter((p) => !outputsOf(record).has(p)) }));
  if (missingFrom.some((x) => x.missing.length === 0)) return;
  const best = missingFrom.reduce((a, b) => (b.missing.length < a.missing.length ? b : a));
  const covered = new Set(clean.flatMap((record) => [...outputsOf(record)]));
  const split = shown.every((p) => covered.has(p));
  const list = (paths) => paths.map((p) => `evidence/${p}`).join(", ");
  findings.push({
    file: c.file, rule: TUTORIAL_RULE, check: "U12",
    message: split
      ? `the outputs the Tutorial shows are split across clean runs (${clean.map((r) => `"${r.id ?? "?"}"`).join(", ")}); one run must list them all, and run "${best.record.id ?? "?"}" lacks ${list(best.missing)}`
      : `no clean run lists every output the Tutorial shows: run "${best.record.id ?? "?"}" lacks ${list(best.missing)}`,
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
    if (inScope(c, ctx)) checkTestedOn(c, ctx, findings, offset);
    checkAltText(c, findings, offset);
    checkCleanRun(c, shown, findings);
  }
  return findings;
}
