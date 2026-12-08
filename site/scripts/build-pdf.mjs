// The typeset PDFs of every published Note (owner decision 38, Task 62a): A4 and phone, compiled with LuaLaTeX
// from the Note's own index.md, claims and references when the site is built. No PDF is committed.
//
// For each published Note: the Markdown tree the site renders (noteTree), the LaTeX body (note-latex.mjs), then,
// in a new temporary folder, lualatex with -no-shell-escape, -interaction=nonstopmode and -halt-on-error on two
// wrappers around site/latex/a4e-note-preamble.tex. Only the two PDFs are copied out, to <data>/pdf/ as
// <slug>-a4.pdf and <slug>-phone.pdf; the folder is removed. The site serves them from /pdf/ (src/pages/pdf/).
//
// The manifest, <data>/note-pdfs.json, lists the PDFs this run produced, each with the sha256 of the index.md
// it came from; a Note's page links only to the PDFs listed there. <data> is A4E_SITE_DATA, else site/src/data.
//
// Without lualatex on PATH (a contributor's machine, CI today) the step prints one warning, writes an empty
// manifest and the site builds with no PDF links. A Note the converter or the compile refuses gets no PDF and a
// named error. With A4E_REQUIRE_PDF=1 (a release build) either case fails the step.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import { loadContent } from "@openresearch/validator/load";
import { markdownConfig, safeImageSrc } from "../src/lib/render.mjs";
import { contentRoot as defaultContentRoot, siteDataDir, REPO_ROOT } from "../src/lib/site-paths.mjs";
import { MANIFEST, PDF_DIR } from "../src/lib/note-pdf.mjs";
import { claimEntries, referenceEntries } from "./derive.mjs";
import { noteToLatex } from "./note-latex.mjs";

const PREAMBLE = fileURLToPath(new URL("../latex/a4e-note-preamble.tex", import.meta.url));
const FORMATS = ["a4", "phone"];
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
// A compile pass that takes longer than this is stopped; a Note is a few pages.
const PASS_TIMEOUT_MS = 180_000;

export class PdfBuildError extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`);
    this.name = "PdfBuildError";
    this.code = code;
  }
}

// ---- the Markdown tree the site renders --------------------------------------------------------------------

// The tree after every remark step the site runs (GFM, SmartyPants, remarkSafeMarkdown), recorded in the
// render's frontmatter the way claim-markers.mjs records its values.
function recordTree() {
  return (tree, file) => {
    const astro = (file.data.astro ??= {});
    astro.frontmatter = { ...(astro.frontmatter ?? {}), noteTree: structuredClone(tree) };
  };
}
let processor;
// A Note's body as the site reads it, from its index.md at `file`: the Markdown tree and the rendered HTML.
export async function noteTree(markdown, file) {
  processor ??= await createMarkdownProcessor({ ...markdownConfig, remarkPlugins: [...markdownConfig.remarkPlugins, recordTree] });
  const out = await processor.render(markdown, { fileURL: pathToFileURL(file) });
  return { tree: out.metadata.frontmatter.noteTree, html: out.code };
}

// Everything noteToLatex reads for a contribution loaded by the validator's loader, and its rendered HTML.
export async function noteInputs(c) {
  const { tree, html } = await noteTree(c.body, c.file);
  return { slug: c.dirName, frontmatter: c.frontmatter, tree, html, claims: claimEntries(c), references: referenceEntries(c) };
}

// ---- lualatex ----------------------------------------------------------------------------------------------

// lualatex on PATH, or null. On Windows only an .exe is run (no shell, no .cmd shim).
export function findLualatex(env = process.env) {
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === "PATH")?.[1] ?? "";
  const name = process.platform === "win32" ? "lualatex.exe" : "lualatex";
  for (const dir of path.split(delimiter).filter(Boolean)) {
    const file = join(dir, name);
    try {
      if (statSync(file).isFile()) return file;
    } catch {
      // not in this folder
    }
  }
  return null;
}

// The first error of a log, with the two lines after it.
function firstError(log) {
  const lines = log.split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith("!"));
  return at === -1 ? null : lines.slice(at, at + 3).join(" ").replace(/\s+/g, " ").trim();
}

// Compiles <job>.tex in `dir` until its cross-references settle (two passes, a third if the log asks), and
// returns the PDF's path. `epoch` (the Note's updated date) dates the PDF, so a rebuild of the same Note gives
// the same bytes.
export function lualatexCompile(lualatex, dir, job, epoch) {
  const env = { ...process.env, ...(epoch ? { SOURCE_DATE_EPOCH: String(epoch), FORCE_SOURCE_DATE: "1" } : {}) };
  for (let pass = 1; pass <= 3; pass++) {
    const run = spawnSync(lualatex, ["-no-shell-escape", "-interaction=nonstopmode", "-halt-on-error", `${job}.tex`],
      { cwd: dir, env, encoding: "utf8", timeout: PASS_TIMEOUT_MS, windowsHide: true });
    const logFile = join(dir, `${job}.log`);
    const log = existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
    const missing = /Missing character: There is no (.+?) \(U\+([0-9A-F]+)\)/.exec(log);
    if (missing) throw new PdfBuildError("missing-glyph", `${job}: the fonts have no ${missing[1]} (U+${missing[2]})`);
    if (run.error) throw new PdfBuildError("compile-failed", `${job}: lualatex did not finish (${run.error.code ?? run.error.message})`);
    const error = firstError(log);
    if (run.status !== 0 || error) throw new PdfBuildError("compile-failed", `${job}: ${error ?? `lualatex exited with ${run.status}`}`);
    if (pass >= 2 && !/Rerun/.test(log)) break;
  }
  const pdf = join(dir, `${job}.pdf`);
  if (!existsSync(pdf)) throw new PdfBuildError("compile-failed", `${job}: no PDF was written`);
  return pdf;
}

// ---- one Note ----------------------------------------------------------------------------------------------

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
function startsWith(file, bytes) {
  const head = Buffer.alloc(bytes.length);
  const fd = openSync(file, "r");
  try {
    readSync(fd, head, 0, bytes.length, 0);
  } finally {
    closeSync(fd);
  }
  return head.equals(Buffer.from(bytes));
}
// An image the body places: the site's own check (a raster file inside the Note's folder, links followed), and
// its first bytes those of the PNG or JPEG its name says.
function checkedImage(dir, { src, path, name }) {
  if (safeImageSrc(src, dir) === null) throw new PdfBuildError("image-refused", `${src} is not a raster image inside the Note's folder`);
  const file = resolve(dir, path);
  const ok = name.endsWith(".png") ? startsWith(file, PNG) : startsWith(file, [0xff, 0xd8, 0xff]);
  if (!ok) throw new PdfBuildError("image-refused", `${src} is not the ${name.endsWith(".png") ? "PNG" : "JPEG"} file its name says`);
  return file;
}

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
function epochOf(updated) {
  const date = updated instanceof Date ? updated : new Date(`${updated}T00:00:00Z`);
  const t = date.getTime();
  return Number.isNaN(t) ? null : Math.floor(t / 1000);
}

async function buildNote(c, { compile, platform, pdfDir }) {
  const slug = c.dirName;
  if (!SLUG.test(slug)) throw new PdfBuildError("slug", `the folder name ${JSON.stringify(slug)} is not a lower-case slug`);
  const source = sha256(c.file);
  const inputs = await noteInputs(c);
  const { body, codeFiles, images } = noteToLatex({ ...inputs, platform });
  const work = mkdtempSync(join(tmpdir(), "a4e-note-pdf-"));
  try {
    copyFileSync(PREAMBLE, join(work, "a4e-note-preamble.tex"));
    writeFileSync(join(work, "note-body.tex"), body);
    for (const { name, text } of codeFiles) writeFileSync(join(work, name), text);
    for (const image of images) copyFileSync(checkedImage(c.dir, image), join(work, image.name));
    const epoch = epochOf(c.frontmatter.updated);
    const out = {};
    for (const format of FORMATS) {
      const job = `note-${format}`;
      // The PDF's identifier comes from the Note's text and the format, not from the time or the folder, so a
      // rebuild of an unchanged Note gives the same bytes.
      const id = createHash("sha256").update(`${source} ${format}`).digest("hex").slice(0, 32).toUpperCase();
      writeFileSync(join(work, `${job}.tex`),
        `\\documentclass[11pt]{article}\n\\pdfvariable trailerid {[<${id}> <${id}>]}\n` +
        `\\newcommand{\\AFformat}{${format}}\n\\input{a4e-note-preamble}\n\\input{note-body}\n`);
      const pdf = compile(work, job, epoch);
      const name = `${slug}-${format}.pdf`;
      copyFileSync(pdf, join(pdfDir, name));
      out[format] = `/${PDF_DIR}/${name}`;
    }
    return { ...out, source_sha256: source };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// ---- every published Note ----------------------------------------------------------------------------------

function readPlatform() {
  return JSON.parse(readFileSync(join(REPO_ROOT, "platform.config.json"), "utf8"));
}

// Builds the PDFs of every published Note under `contentRoot` into <dataDir>/pdf/ and writes the manifest.
// Returns { manifest, errors: [{ slug, code, message }], lualatex }. Messages go to `log` (console by default):
// one warning when lualatex is missing, one error line per Note that gets no PDF. `compile` (dir, job, epoch)
// stands in for lualatex in tests that run without TeX.
export async function buildNotePdfs({
  contentRoot, dataDir, env = process.env, lualatex = findLualatex(env), platform = readPlatform(), log = console,
  compile = (dir, job, epoch) => lualatexCompile(lualatex, dir, job, epoch)
} = {}) {
  const pdfDir = join(dataDir, PDF_DIR);
  rmSync(pdfDir, { recursive: true, force: true });
  mkdirSync(pdfDir, { recursive: true });
  const manifest = { dir: pdfDir, notes: {} };
  const errors = [];
  if (lualatex) {
    const content = loadContent(contentRoot);
    const notes = content.contributions.filter((c) => c.frontmatter?.type === "note" && c.frontmatter.lifecycle === "published");
    for (const c of notes) {
      try {
        manifest.notes[c.dirName] = await buildNote(c, { compile, platform, pdfDir });
      } catch (err) {
        if (!err.code) throw err;
        errors.push({ slug: c.dirName, code: err.code, message: err.message });
        log.error(`build-pdf: ${c.dirName}: no PDF: ${err.message}`);
      }
    }
  } else {
    log.warn("build-pdf: warning: lualatex is not on PATH, so no Note PDF is built and Note pages show no PDF links " +
      "(install a TeX distribution with LuaLaTeX; A4E_REQUIRE_PDF=1 makes this an error)");
  }
  writeFileSync(join(dataDir, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, errors, lualatex };
}

// CLI: node scripts/build-pdf.mjs [contentRoot] [dataDir]. Exit 1 only with A4E_REQUIRE_PDF=1, when lualatex is
// missing or a Note got no PDF.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const required = process.env.A4E_REQUIRE_PDF === "1";
  const contentRoot = process.argv[2] ?? defaultContentRoot();
  const dataDir = process.argv[3] ?? siteDataDir();
  const quiet = { warn: () => {}, error: (m) => console.error(m) };
  try {
    const { manifest, errors, lualatex } = await buildNotePdfs({ contentRoot, dataDir, log: required ? quiet : console });
    if (!lualatex && required) {
      console.error("build-pdf: A4E_REQUIRE_PDF=1 and lualatex is not on PATH");
      process.exit(1);
    }
    if (lualatex) console.log(`build-pdf: ${Object.keys(manifest.notes).length} Note(s) typeset as PDF → ${join(dataDir, PDF_DIR)}`);
    if (errors.length > 0 && required) {
      console.error(`build-pdf: A4E_REQUIRE_PDF=1 and ${errors.length} Note(s) got no PDF`);
      process.exit(1);
    }
  } catch (err) {
    console.error(`build-pdf: ${err.message}`);
    process.exit(1);
  }
}
