// The site build's PDF step (scripts/build-pdf.mjs): which Notes get PDFs, the manifest, the build without TeX
// and with A4E_REQUIRE_PDF=1, and (only where lualatex is installed) a real compile, hostile input included.
// Everything is written under a temporary folder; no test uses the network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildNotePdfs, findLualatex } from "../scripts/build-pdf.mjs";
import { MANIFEST, pdfFiles, pdfLinks } from "../src/lib/note-pdf.mjs";

const SITE = fileURLToPath(new URL("..", import.meta.url));
const REPO = join(SITE, "..");
const PUBLISHED = join(REPO, "content", "validator", "test", "fixtures", "published", "paper-orchestra-limitation-instruction");
const NOTE_V1 = join(SITE, "test", "fixtures", "note-v1");
const PLATFORM = { name: "A4E", expansion: "AI for Everyone" };

const tmp = mkdtempSync(join(tmpdir(), "a4e-build-pdf-test-"));
test.after(() => rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const fresh = (name) => {
  const dir = join(tmp, `${++n}-${name}`);
  mkdirSync(dir, { recursive: true });
  return dir;
};
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const frontmatter = (id, type, title = "A Note for the test") =>
  `---\nid: ${id}\ntitle: ${JSON.stringify(title)}\ntype: ${type}\nauthors:\n  - name: Ada Example\n    handle: ada-example\n` +
  "category: evals\ntags: [test]\nlifecycle: published\ncreated: 2026-12-01\nupdated: 2026-12-02\n---\n\n";
function writeContribution(root, id, type, body, title) {
  const dir = join(root, "contributions", id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.md"), frontmatter(id, type, title) + body);
  return join(dir, "index.md");
}
// A content root holding the published Note, note-v1 (with an image), a Tutorial and a Note the PDF cannot show.
function contentRoot() {
  const root = fresh("content");
  cpSync(join(PUBLISHED, "contributions"), join(root, "contributions"), { recursive: true });
  cpSync(join(NOTE_V1, "contributions"), join(root, "contributions"), { recursive: true });
  writeContribution(root, "a-tutorial", "tutorial", "## Outcome\n\nA tutorial is a web page only.\n");
  writeContribution(root, "struck-note", "note", "## Summary\n\nSome ~~struck~~ text.\n");
  return root;
}
const capture = () => {
  const lines = { warn: [], error: [] };
  return { lines, log: { warn: (m) => lines.warn.push(m), error: (m) => lines.error.push(m) } };
};

// ---- finding lualatex --------------------------------------------------------------------------------------

test("findLualatex finds lualatex on PATH, whatever the case of the variable's name, and null when it is not there", () => {
  const dir = fresh("bin");
  const name = process.platform === "win32" ? "lualatex.exe" : "lualatex";
  writeFileSync(join(dir, name), "");
  assert.equal(findLualatex({ PATH: dir }), join(dir, name));
  assert.equal(findLualatex({ Path: `${fresh("empty")}${process.platform === "win32" ? ";" : ":"}${dir}` }), join(dir, name));
  assert.equal(findLualatex({ PATH: fresh("empty") }), null);
  assert.equal(findLualatex({}), null);
});

// ---- without TeX -------------------------------------------------------------------------------------------

test("without lualatex the step prints one warning, writes an empty manifest and leaves no PDF from an earlier build", async () => {
  const data = fresh("data");
  mkdirSync(join(data, "pdf"));
  writeFileSync(join(data, "pdf", "old-note-a4.pdf"), "%PDF stale");
  const { lines, log } = capture();
  const { manifest, errors } = await buildNotePdfs({ contentRoot: contentRoot(), dataDir: data, lualatex: null, platform: PLATFORM, log });
  assert.equal(lines.warn.length, 1);
  assert.match(lines.warn[0], /lualatex is not on PATH/);
  assert.deepEqual(lines.error, []);
  assert.deepEqual(errors, []);
  assert.deepEqual(manifest.notes, {});
  assert.deepEqual(JSON.parse(readFileSync(join(data, MANIFEST), "utf8")), { dir: join(data, "pdf"), notes: {} });
  assert.deepEqual(readdirSync(join(data, "pdf")), []);
});

// The PATH of this process without any folder that holds lualatex.
function envWithoutTex() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toUpperCase() !== "PATH"));
  const path = Object.entries(process.env).find(([k]) => k.toUpperCase() === "PATH")?.[1] ?? "";
  const sep = process.platform === "win32" ? ";" : ":";
  env.PATH = path.split(sep).filter((dir) => findLualatex({ PATH: dir }) === null).join(sep);
  assert.equal(findLualatex(env), null);
  return env;
}
const runCli = (env, root, data) => spawnSync(process.execPath, [join(SITE, "scripts", "build-pdf.mjs"), root, data],
  { cwd: SITE, env, encoding: "utf8" });

test("the command without lualatex exits 0 with one warning; with A4E_REQUIRE_PDF=1 it fails", () => {
  const root = contentRoot();
  const data = fresh("data");
  const plain = runCli(envWithoutTex(), root, data);
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stderr.trim().split("\n").length, 1, plain.stderr);
  assert.match(plain.stderr, /^build-pdf: warning: lualatex is not on PATH/);
  assert.deepEqual(JSON.parse(readFileSync(join(data, MANIFEST), "utf8")).notes, {});
  const required = runCli({ ...envWithoutTex(), A4E_REQUIRE_PDF: "1" }, root, fresh("data"));
  assert.equal(required.status, 1);
  assert.match(required.stderr, /A4E_REQUIRE_PDF=1 and lualatex is not on PATH/);
});

// ---- the pipeline, with a stand-in for lualatex -------------------------------------------------------------

test("every published Note gets an A4 and a phone PDF, listed with the sha256 of its index.md; a Tutorial gets none", async () => {
  const root = contentRoot();
  const data = fresh("data");
  const seen = [];
  // The stand-in records what the work folder holds when it is compiled, and writes a PDF.
  const compile = (dir, job) => {
    seen.push({ dir, job, files: readdirSync(dir).sort(), wrapper: readFileSync(join(dir, `${job}.tex`), "utf8") });
    writeFileSync(join(dir, `${job}.pdf`), `%PDF-stand-in ${job}`);
    writeFileSync(join(dir, `${job}.log`), "a log that is not copied");
    return join(dir, `${job}.pdf`);
  };
  const { lines, log } = capture();
  const { manifest, errors } = await buildNotePdfs({ contentRoot: root, dataDir: data, lualatex: "lualatex", compile, platform: PLATFORM, log });

  const ids = ["paper-orchestra-limitation-instruction", "prefix-cache-wait"];
  assert.deepEqual(Object.keys(manifest.notes).sort(), ids);
  for (const id of ids) {
    assert.deepEqual(manifest.notes[id], {
      a4: `/pdf/${id}-a4.pdf`, phone: `/pdf/${id}-phone.pdf`,
      source_sha256: sha256(join(root, "contributions", id, "index.md"))
    });
  }
  assert.deepEqual(JSON.parse(readFileSync(join(data, MANIFEST), "utf8")), manifest);
  // Only the PDFs are copied out, named after the slug.
  assert.deepEqual(readdirSync(join(data, "pdf")).sort(), ids.flatMap((id) => [`${id}-a4.pdf`, `${id}-phone.pdf`]).sort());
  assert.equal(readFileSync(join(data, "pdf", "prefix-cache-wait-phone.pdf"), "utf8"), "%PDF-stand-in note-phone");

  // The Note the PDF cannot show gets none, with one named error; the Tutorial is not typeset at all.
  assert.deepEqual(errors.map((e) => [e.slug, e.code]), [["struck-note", "unsupported-construct"]]);
  assert.equal(lines.error.length, 1);
  assert.match(lines.error[0], /^build-pdf: struck-note: no PDF: unsupported-construct: strikethrough at line \d+/);
  assert.deepEqual(lines.warn, []);

  // Each work folder held the preamble, the body, the two wrappers and the files the body names, and is gone.
  const published = seen.find((s) => s.job === "note-a4" && s.files.includes("code-1.txt"));
  assert.deepEqual(published.files, ["a4e-note-preamble.tex", "code-1.txt", "note-a4.tex", "note-body.tex"]);
  const v1 = seen.find((s) => s.job === "note-phone" && s.files.includes("image-1.png"));
  assert.ok(v1, "note-v1's chart is copied into its work folder");
  assert.match(v1.wrapper, /\\newcommand\{\\AFformat\}\{phone\}\n\\input\{a4e-note-preamble\}\n\\input\{note-body\}/);
  // The PDF's identifier comes from the Note's text and the format, so a rebuild of an unchanged Note is identical.
  const id = createHash("sha256").update(`${manifest.notes["prefix-cache-wait"].source_sha256} phone`).digest("hex").slice(0, 32).toUpperCase();
  assert.ok(v1.wrapper.includes(`\\pdfvariable trailerid {[<${id}> <${id}>]}`), v1.wrapper);
  for (const s of seen) assert.ok(!existsSync(s.dir), `${s.dir} was removed`);
});

test("the page's links come from the manifest: both PDFs of a listed Note, nothing for a Tutorial or an unlisted Note", () => {
  const manifest = { dir: join(tmp, "pdfs"), notes: { "a-note": { a4: "/pdf/a-note-a4.pdf", phone: "/pdf/a-note-phone.pdf", source_sha256: "x" } } };
  assert.deepEqual(pdfLinks(manifest, "a-note", "note"), { a4: "/pdf/a-note-a4.pdf", phone: "/pdf/a-note-phone.pdf" });
  assert.equal(pdfLinks(manifest, "a-note", "tutorial"), null);
  assert.equal(pdfLinks(manifest, "other-note", "note"), null);
  assert.equal(pdfLinks({ notes: {} }, "a-note", "note"), null);
  assert.deepEqual(pdfFiles(manifest), [
    { name: "a-note-a4", file: join(tmp, "pdfs", "a-note-a4.pdf") },
    { name: "a-note-phone", file: join(tmp, "pdfs", "a-note-phone.pdf") }
  ]);
  // An address that is not one of the step's own is never served.
  assert.deepEqual(pdfFiles({ dir: tmp, notes: { x: { a4: "/pdf/../../etc/passwd.pdf", phone: "https://example.org/x.pdf" } } }), []);
});

// ---- a real compile (only where lualatex is installed) ------------------------------------------------------

// A text string of the PDF's document information, such as /Title: a PDF literal string, UTF-16 with a BOM.
function pdfInfo(pdf, key) {
  const m = new RegExp(`/${key}\\(((?:\\\\.|[^\\\\)])*)\\)`).exec(pdf.toString("latin1"));
  if (!m) return null;
  const bytes = [];
  const s = m[1];
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "\\") {
      bytes.push(s.charCodeAt(i));
      continue;
    }
    const oct = /^[0-7]{1,3}/.exec(s.slice(i + 1));
    if (oct) {
      bytes.push(parseInt(oct[0], 8));
      i += oct[0].length;
    } else {
      bytes.push({ n: 10, r: 13, t: 9, b: 8, f: 12 }[s[i + 1]] ?? s.charCodeAt(i + 1));
      i++;
    }
  }
  const b = Buffer.from(bytes);
  return b[0] === 0xfe && b[1] === 0xff ? Buffer.from(b.subarray(2)).swap16().toString("utf16le") : b.toString("latin1");
}

const LUALATEX = findLualatex();
test("with lualatex: real PDFs, metadata from the front matter, hostile input inert and a missing glyph named",
  { skip: LUALATEX ? false : "lualatex is not on PATH" }, async () => {
    const root = fresh("content");
    cpSync(join(PUBLISHED, "contributions"), join(root, "contributions"), { recursive: true });
    cpSync(join(NOTE_V1, "contributions"), join(root, "contributions"), { recursive: true });
    // Each payload would leave a file behind if TeX ran it; the folder is outside every work folder.
    const marks = fresh("marks").replace(/\\/g, "/");
    writeFileSync(join(marks, "secret.tex"), `\\directlua{io.open("${marks}/pwned-input.txt","w"):close()}`);
    const payloads = [
      `\\input{${marks}/secret.tex}`, `\\immediate\\write18{echo x > ${marks}/pwned-shell.txt}`,
      `\\directlua{io.open("${marks}/pwned-lua.txt","w"):close()}`, "\\catcode`\\{=12", "^^5cinput{x}", "\\end{document}"
    ];
    const hostile = payloads.join(" ");
    writeContribution(root, "hostile-pdf-note", "note",
      `## Summary\n\nParagraph ${hostile}.\n\n## Context ${payloads[2]}\n\n- item ${payloads[0]}\n\n` +
      `\`\`\`\n${payloads.join("\n")}\n\\end{Verbatim}\n\\end{minipage}\n\`\`\`\n\nInline \`${payloads[1]}\`.\n`, `Title ${hostile}`);
    writeContribution(root, "glyph-note", "note", "## Summary\n\nA character the fonts lack: 漢.\n");
    // Ten worded links on one page (ten footnotes), a numbered list in a numbered list, and straight quotes in the
    // title: each once broke the compile or changed the text (Task 62a fix round 1).
    const links = Array.from({ length: 10 }, (_, i) => `[source ${i + 1}](https://example.org/s${i + 1})`).join(", ");
    writeContribution(root, "busy-note", "note",
      `## Summary\n\nSee ${links}.\n\n## Context\n\n1. outer\n   1. inner one\n   2. inner two\n2. second\n`, "A probe a=\"b\" title, it's \"odd\"");
    const data = fresh("data");
    const { lines, log } = capture();
    const { manifest, errors } = await buildNotePdfs({ contentRoot: root, dataDir: data, platform: PLATFORM, log });

    assert.deepEqual(Object.keys(manifest.notes).sort(), ["busy-note", "hostile-pdf-note", "paper-orchestra-limitation-instruction", "prefix-cache-wait"]);
    assert.deepEqual(readdirSync(join(data, "pdf")).sort(), Object.keys(manifest.notes).sort().flatMap((id) => [`${id}-a4.pdf`, `${id}-phone.pdf`]));
    for (const file of readdirSync(join(data, "pdf"))) {
      assert.equal(readFileSync(join(data, "pdf", file)).subarray(0, 5).toString("latin1"), "%PDF-", file);
    }
    const published = readFileSync(join(data, "pdf", "paper-orchestra-limitation-instruction-a4.pdf"));
    assert.equal(pdfInfo(published, "Title"), "A paper-revision prompt in google-research/paper-orchestra says \"Never explicitly state a limitation.\"");
    assert.equal(pdfInfo(published, "Author"), "Nick (@nick-nguyen-ai)");
    assert.equal(pdfInfo(published, "Subject"), "A4E (AI for Everyone) Note, prompting");
    // The hostile title is the PDF's title, character for character, and no payload ran.
    assert.equal(pdfInfo(readFileSync(join(data, "pdf", "hostile-pdf-note-phone.pdf")), "Title"), `Title ${hostile}`);
    assert.deepEqual(readdirSync(marks), ["secret.tex"]);
    // The glyph the fonts lack is named, and that Note gets no PDF.
    assert.deepEqual(errors.map((e) => [e.slug, e.code]), [["glyph-note", "missing-glyph"]]);
    assert.match(lines.error[0], /glyph-note: no PDF: missing-glyph: note-a4: the fonts have no 漢 \(U\+6F22\)/);

    // The printed text of the busy Note, only where pdftotext sits beside lualatex (MiKTeX ships it there; a
    // distribution without it skips these checks): the quotes as written, every level of the list numbered 1.,
    // 2., every address in a footnote, and the fifth mark on the page a doubled dagger.
    const pdftotext = join(dirname(LUALATEX), process.platform === "win32" ? "pdftotext.exe" : "pdftotext");
    if (!existsSync(pdftotext)) return;
    for (const format of ["a4", "phone"]) {
      const run = spawnSync(pdftotext, ["-enc", "UTF-8", join(data, "pdf", `busy-note-${format}.pdf`), "-"], { encoding: "utf8" });
      assert.equal(run.status, 0, run.stderr);
      const text = run.stdout;
      assert.ok(text.includes("A probe a=\"b\" title, it's \"odd\""), `${format}: ${text}`);
      assert.match(text, /1\.\s+outer\s+1\.\s+inner one\s+2\.\s+inner two\s+2\.\s+second/, `${format}: ${text}`);
      assert.doesNotMatch(text, /\(a\)\s+inner/, format);
      for (let i = 1; i <= 10; i++) assert.ok(text.includes(`https://example.org/s${i}`), `${format}: footnote ${i}: ${text}`);
      assert.ok(text.includes("††"), `${format}: no doubled mark: ${text}`);
    }
  });
