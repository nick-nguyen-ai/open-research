// The Note's LaTeX body (scripts/note-latex.mjs), generated from the Markdown tree the site itself reads
// (scripts/build-pdf.mjs, noteTree: Astro's processor with the site's markdownConfig). No TeX is needed here;
// the compile is tested in build-pdf.test.js.
//
// Three groups: what each construct a Note uses becomes; that an author's text never reaches LaTeX as a command
// (ruling 3); and that the text is the web page's text (ruling 1), checked twice, against index.md itself and
// against the site's own rendered HTML.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fromHtml } from "hast-util-from-html";
import { loadContent } from "@openresearch/validator/load";
import { escapeLatex, noteToLatex, NoteLatexError } from "../scripts/note-latex.mjs";
import { noteTree, noteInputs } from "../scripts/build-pdf.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const NOTE_V1 = join(REPO, "site", "test", "fixtures", "note-v1", "contributions", "prefix-cache-wait");
const PLATFORM = { name: "A4E", expansion: "AI for Everyone" };
const FM = {
  id: "demo-note", title: "A demo Note", type: "note", category: "evals",
  authors: [{ name: "Ada Example", handle: "ada-example", team: "Evaluation" }, { name: "Ben Sample", handle: "ben-sample" }],
  updated: "2026-12-06"
};

// The body for a Markdown text, read as the site reads a Note in NOTE_V1's folder.
async function latexOf(md, { frontmatter = FM, claims = [], references = [] } = {}) {
  const { tree } = await noteTree(md, join(NOTE_V1, "index.md"));
  return noteToLatex({ slug: frontmatter.id, frontmatter, tree, claims, references, platform: PLATFORM });
}
const bodyOf = async (md, opts) => (await latexOf(md, opts)).body;
// The part between \maketitleblock and the end of the document.
const mainOf = (body) => body.slice(body.indexOf("\\maketitleblock") + "\\maketitleblock".length, body.indexOf("\\end{document}"));
async function rejects(md, code, opts) {
  await assert.rejects(latexOf(md, opts), (err) => {
    assert.ok(err instanceof NoteLatexError, `${err.name}: ${err.message}`);
    assert.equal(err.code, code, err.message);
    return true;
  });
}

// ---- escaping ------------------------------------------------------------------------------------------

test("escapeLatex escapes each character TeX reads as a command, a group, math, a parameter or a comment", () => {
  assert.equal(escapeLatex("\\ { } $ & # ^ _ % ~"),
    "\\textbackslash{} \\{ \\} \\$ \\& \\# \\textasciicircum{} \\_ \\% \\textasciitilde{}");
  assert.equal(escapeLatex("plain words, 1.2 (x) [y] <z> | ! ? @ * + = / ' \" `"), "plain words, 1.2 (x) [y] <z> | ! ? @ * + = / ' \" `");
  assert.equal(escapeLatex("\\input{/etc/passwd}"), "\\textbackslash{}input\\{/etc/passwd\\}");
  assert.equal(escapeLatex("^^5cinput"), "\\textasciicircum{}\\textasciicircum{}5cinput");
});

// escapeLatex leaves ' " ` and - as they are, so the main font must not turn them into other characters (TeX's
// ligatures make ` a quote and -- a dash); checked with pdftotext on a compiled PDF in Task 62a.
test("the preamble sets the main font with TeX ligatures off, so ` ' \" and -- print as written", () => {
  const preamble = readFileSync(join(REPO, "site", "latex", "a4e-note-preamble.tex"), "utf8");
  assert.match(/\\setmainfont\{LibertinusSerif\}\[[^\]]*\]/.exec(preamble)[0], /Ligatures=TeXOff/);
  assert.match(preamble, /\\tracinglostchars=3/);
});

test("escapeLatex makes every run of white space one space, so no text can end a paragraph inside a command", () => {
  assert.equal(escapeLatex("a\n\nb\tc\r\nd"), "a b c d");
});

test("escapeLatex refuses a control character with a named error", () => {
  for (const c of ["\u0000", "\u0007", "\u001b", "\u007f", "\u000c"]) {
    assert.throws(() => escapeLatex(`a${c}b`), (err) => err instanceof NoteLatexError && err.code === "control-character");
  }
});

// ---- the front matter ----------------------------------------------------------------------------------

test("the title block takes the title, each author with handle and team, the type, category and date", async () => {
  const body = await bodyOf("## Summary\n\nA sentence.\n");
  assert.match(body, /\\settitle\{A demo Note\}/);
  assert.match(body, /\\setauthors\{\\afeauthor\{Ada Example\}\{ada-example\}\{Evaluation\}, \\afeauthor\{Ben Sample\}\{ben-sample\}\{\}\}/);
  assert.match(body, /\\settype\{note\\afesep\{\}evals\}/);
  assert.match(body, /\\setdate\{6 December 2026\}/);
  // The platform's name from platform.config.json (decision 36), set in small capitals in the footer.
  assert.match(body, /\\setplatform\{a4e \(ai for everyone\)\}/);
});

// The strings that are not Markdown (the title, an author, a claim, a reference) are shown on the web page as
// written, so the PDF prints them as written too: a straight quote stays a straight quote. The main font has
// TeX's ligatures off, so ' and " print as the straight glyphs (checked on a compiled PDF in Task 62a fix 1).
test("the title, authors, claims and references print their quotes as written, as the web page does", async () => {
  const frontmatter = { ...FM, title: "A prompt says \"Never state a limit.\" (it's 'odd') a=\"b\"", authors: [{ name: "Ann O'Brien", handle: "ann", team: "\"Q\" team" }] };
  const claims = [{ id: "c", kind: "observation", text: "The file's header says \"Apache\".", files: [], refs: [], locator: "line \"3\"" }];
  const references = [{ key: "r", authors: ["Ann's"], title: "\"Guide\"", year: 2026, url: null }];
  const body = await bodyOf("## Summary\n\nA [@r]. [claim:c]\n", { frontmatter, claims, references });
  assert.ok(body.includes("\\settitle{A prompt says \"Never state a limit.\" (it's 'odd') a=\"b\"}"), body);
  assert.ok(body.includes("\\afeauthor{Ann O'Brien}{ann}{\"Q\" team}"), body);
  assert.ok(body.includes("{The file's header says \"Apache\".}"), body);
  assert.ok(body.includes("line \"3\""), body);
  assert.ok(body.includes("Ann's, \"Guide\", 2026"), body);
  assert.doesNotMatch(body, /[‘’“”]/, "no typographic quote is added");
  assert.ok(body.includes("pdftitle={A prompt says \"Never state a limit.\" (it's 'odd') a=\"b\"}"), body);
});

test("the PDF's metadata take the title and authors from the front matter", async () => {
  const body = await bodyOf("## Summary\n\nA sentence.\n");
  assert.match(body, /pdftitle=\{A demo Note\}/);
  assert.match(body, /pdfauthor=\{Ada Example \(@ada-example\), Ben Sample \(@ben-sample\)\}/);
  assert.match(body, /pdfsubject=\{A4E \(AI for Everyone\) Note, evals\}/);
});

// ---- the constructs a Note uses ------------------------------------------------------------------------

test("the Summary becomes the summary block and every other second-level heading a numbered section", async () => {
  const main = mainOf(await bodyOf("## Summary\n\nFirst.\n\n## Context\n\nSecond.\n\n### Detail\n\nThird.\n"));
  assert.match(main, /\\begin\{summary\}\s*First\.\s*\\end\{summary\}/);
  assert.match(main, /\\section\{\\texorpdfstring\{Context\}\{Context\}\}\s*Second\./);
  assert.match(main, /\\subsection\{\\texorpdfstring\{Detail\}\{Detail\}\}\s*Third\./);
});

test("emphasis, strong text and inline code keep their meaning; inline code may break after a slash", async () => {
  const main = mainOf(await bodyOf("## Context\n\nAn *emphasis*, a **strong** word and `a/b_c.py --x`.\n"));
  assert.ok(main.includes("An \\emph{emphasis}, a \\textbf{strong} word and "), main);
  assert.ok(main.includes("\\afecode{a/\\afeB{}b\\_\\afeb{}c.\\afeb{}py\\afesp{}--\\afeb{}x}"), main);
});

test("a hard line break in a paragraph stays a line break", async () => {
  const main = mainOf(await bodyOf("## Context\n\nFirst line  \nsecond line.\n"));
  assert.ok(main.includes("First line\\newline{}second line."), main);
});

test("a commit hash in inline code has no break point, so it stays whole", async () => {
  const main = mainOf(await bodyOf("## Context\n\nCommit `d9bae997e793a015ed38bb1605be9eb58c00284f`.\n"));
  assert.ok(main.includes("\\afecode{d9bae997e793a015ed38bb1605be9eb58c00284f}"), main);
});

test("an https link keeps its words, links them and prints the address in a footnote", async () => {
  const main = mainOf(await bodyOf("## Context\n\nThe [caching option](https://example.org/a_b?x=1&y=%20#f~g) helps.\n"));
  assert.ok(main.includes("\\afelink{https://example.org/a_b?x=1\\&y=\\%20\\#f\\~g}{caching option}" +
    "{https:\\afeB{}/\\afeB{}/\\afeB{}example.\\afeb{}org/\\afeB{}a\\_\\afeb{}b?\\afeB{}x=\\afeB{}1\\&\\afeB{}y=\\afeB{}\\%20\\#\\afeB{}f\\textasciitilde{}g}"), main);
});

// Each worded link makes one footnote, so a page can hold any number of them: the preamble's footnote marks have
// no upper bound (the compile is checked in build-pdf.test.js with a paragraph of ten links).
test("ten worded links in one paragraph make ten footnotes, and the footnote marks have no upper bound", async () => {
  const links = Array.from({ length: 10 }, (_, i) => `[source ${i + 1}](https://example.org/s${i + 1})`).join(", ");
  const main = mainOf(await bodyOf(`## Context\n\nSee ${links}.\n`));
  assert.equal((main.match(/\\afelink\{/g) ?? []).length, 10);
  const preamble = readFileSync(join(REPO, "site", "latex", "a4e-note-preamble.tex"), "utf8");
  assert.doesNotMatch(preamble, /\\DefineFNsymbols|\\setfnsymbol|\\fnsymbol\{footnote\}/, "a fixed table of marks stops at its last mark");
  assert.match(preamble, /\\renewcommand\{\\thefootnote\}\{\\afefnsymbol\{\\value\{footnote\}\}\}/);
});

test("an address whose words are the address is linked without a footnote", async () => {
  const main = mainOf(await bodyOf("## Context\n\nSee https://example.org/x for more.\n"));
  assert.ok(main.includes("See \\href{https://example.org/x}{\\afeurl{https:\\afeB{}/\\afeB{}/\\afeB{}example.\\afeb{}org/\\afeB{}x}} for more."), main);
});

test("only an https link becomes a link; an http, relative or refused link keeps its words as text", async () => {
  const main = mainOf(await bodyOf("## Context\n\n[plain](http://example.org), [here](#summary), [file](evidence/run-log.txt) and [bad](javascript:alert(1)).\n"));
  assert.ok(main.includes("plain, here, file and bad."), main);
  assert.doesNotMatch(main, /\\href|\\afelink/);
});

test("characters a link target may not carry are percent-encoded, so no brace or backslash reaches \\href", async () => {
  const main = mainOf(await bodyOf("## Context\n\n[q](https://example.org/p?a={b}^c|d\\e`f) end.\n"));
  const target = /\\afelink\{([^}]*)\}/.exec(main)[1];
  // % is escaped for \href, which reads the rest as written.
  assert.equal(target, "https://example.org/p?a=\\%7Bb\\%7D\\%5Ec\\%7Cd\\%5Ce\\%60f");
});

test("a fenced code block is written to its own file and read back verbatim", async () => {
  const { body, codeFiles } = await latexOf("## Evidence\n\nRun it:\n\n```bash\ngh api \"x\" > out.txt\n```\n\nThen look.\n");
  assert.ok(mainOf(body).includes("\\afecodeblock{command}{code-1.txt}"), body);
  assert.deepEqual(codeFiles, [{ name: "code-1.txt", text: "gh api \"x\" > out.txt\n" }]);
});

test("a code block of eight lines or more may break across pages; an output block keeps its own look", async () => {
  const long = Array.from({ length: 8 }, (_, i) => `line ${i}`).join("\n");
  const { body } = await latexOf(`## Evidence\n\n\`\`\`\n${long}\n\`\`\`\n\n\`\`\`output\nok\n\`\`\`\n`);
  assert.ok(body.includes("\\afecodeblock{longcommand}{code-1.txt}"), body);
  assert.ok(body.includes("\\afecodeblock{output}{code-2.txt}"), body);
});

test("bulleted and numbered lists, nested, keep their items", async () => {
  const main = mainOf(await bodyOf("## Context\n\n- one\n- two\n  1. inner\n\n3. three\n4. four\n"));
  assert.match(main, /\\begin\{itemize\}\s*\\item\{\}one\s*\\item\{\}two\s*\\begin\{enumerate\}\[start=1\]\s*\\item\{\}inner\s*\\end\{enumerate\}\s*\\end\{itemize\}/);
  assert.match(main, /\\begin\{enumerate\}\[start=3\]\s*\\item\{\}three\s*\\item\{\}four\s*\\end\{enumerate\}/);
});

// The page numbers every level of a numbered list 1., 2. (global.css: .article-body ol, list-style decimal) and
// marks every level of a bulleted list with a disc, so the PDF labels each level the same way, not (a), (i).
test("a numbered list inside a numbered list keeps the page's labels 1., 2. at every level", async () => {
  const main = mainOf(await bodyOf("## Context\n\n1. outer\n   1. inner one\n   2. inner two\n2. second\n"));
  assert.match(main, /\\begin\{enumerate\}\[start=1\]\s*\\item\{\}outer\s*\\begin\{enumerate\}\[start=1\]\s*\\item\{\}inner one\s*\\item\{\}inner two\s*\\end\{enumerate\}\s*\\item\{\}second\s*\\end\{enumerate\}/);
  const preamble = readFileSync(join(REPO, "site", "latex", "a4e-note-preamble.tex"), "utf8");
  // enumitem applies a \setlist key with no level to every level.
  assert.match(preamble, /\\setlist\[enumerate\]\{label=\\arabic\*\.,/);
  assert.match(preamble, /\\setlist\[itemize\]\{label=\\textbullet,/);
  assert.doesNotMatch(preamble, /\\setlist\[(?:enumerate|itemize),\s*\d/, "no level gets a label of its own");
});

test("a list item that starts with a bracket cannot be read as an item label", async () => {
  const main = mainOf(await bodyOf("## Context\n\n- [a] is read as text\n- [b] too\n"));
  assert.ok(main.includes("\\item{}[a] is read as text"), main);
});

test("claim markers become superscript numbers in order of first appearance, side by side in one superscript", async () => {
  const main = mainOf(await bodyOf("## Summary\n\nA. [claim:b-one] B. [claim:a-two][claim:b-one] C. [claim:a-two]\n"));
  assert.ok(main.includes("A.\\afeclaims{\\afeclaimref{1}} B.\\afeclaims{\\afeclaimref{2},\\afeclaimref{1}} C.\\afeclaims{\\afeclaimref{2}}"), main);
});

test("a claim marker in inline code stays as written; inside a link's words it is a plain number", async () => {
  const main = mainOf(await bodyOf("## Context\n\nWrite `[claim:x]` and [see [claim:y]](https://example.org/z).\n"));
  assert.ok(main.includes("\\afecode{[claim:\\afeB{}x]}"), main);
  assert.ok(main.includes("{see\\afeclaims{\\afeclaimplain{1}}}"), main);
});

test("the list of claims follows the order of the markers and shows each claim's kind, evidence and references", async () => {
  const claims = [
    { id: "cite-claim", kind: "citation", text: "A rule says so.", files: [], refs: ["rule-doc"], locator: "row 5" },
    { id: "obs", kind: "observation", text: "The log shows it.", files: ["evidence/run-log.txt"], refs: [], locator: null }
  ];
  const references = [{ key: "rule-doc", authors: ["A4E"], title: "Rules", year: 2026, url: "https://example.org/rules" }];
  const body = await bodyOf("## Summary\n\nSeen. [claim:obs] Ruled. [claim:cite-claim] Unlisted. [claim:ghost]\n\n## References\n\nNone.\n",
    { claims, references });
  assert.match(body, /\\begin\{claims\}\s*\\afeclaimitem\{1\}\{The log shows it\.\}\{\\evkind\{observation\}\\afesep\{\}\\afecode\{evidence\/\\afeB\{\}run-\\afeb\{\}log\.\\afeb\{\}txt\}\}/);
  assert.match(body, /\\afeclaimitem\{2\}\{A rule says so\.\}\{\\evkind\{citation\}\\afesep\{\}\[\\afeciteref\{1\}\{rule-doc\}\]\\afesep\{\}row 5\}/);
  // A marker with no entry in claims.yaml shows its id, as the site's list does.
  assert.match(body, /\\afeclaimitem\{3\}\{ghost\}\{\}\s*\\end\{claims\}/);
});

test("citations become the numbers of their entries in the References list, in the order the author lists them", async () => {
  const md = "## Context\n\nOne [@b-key]. Two [@a-key; @b-key, p. 3].\n\n## References\n\n" +
    "- [@a-key] Ann, First source, 2026, https://example.org/a\n- [@b-key] Bob, Second source, 2025, https://example.org/b\n";
  const main = mainOf(await bodyOf(md));
  assert.ok(main.includes("One~[\\afeciteref{2}{b-key}]. Two~[\\afeciteref{1}{a-key}; \\afeciteref{2}{b-key}, p. 3]."), main);
  assert.match(main, /\\section\*\{References\}[^\n]*\n\s*\\begin\{thebibliography\}\{9\}\s*\\afebibitem\{1\}\{a-key\} Ann, First source, 2026, \\href\{https:\/\/example\.org\/a\}/);
  assert.match(main, /\\afebibitem\{2\}\{b-key\} Bob, Second source, 2025, \\href\{https:\/\/example\.org\/b\}/);
});

test("References written as lines of one paragraph are read as entries, as the site reads them", async () => {
  const md = "## Context\n\nSee [@a-key].\n\n## References\n\n[@a-key] Ann, First source,\n2026\n[@b-key] Bob, Second, 2025\n";
  const main = mainOf(await bodyOf(md));
  assert.match(main, /\\afebibitem\{1\}\{a-key\} Ann, First source, 2026\s*\\afebibitem\{2\}\{b-key\} Bob, Second, 2025/);
});

test("a cited key the References section lacks is listed from references.yaml after the author's entries", async () => {
  const references = [{ key: "yaml-only", authors: ["Cy", "Di"], title: "From YAML", year: 2024, url: "https://example.org/y" }];
  const md = "## Context\n\nSee [@yaml-only] and [@a-key].\n\n## References\n\n- [@a-key] Ann, First, 2026\n";
  const main = mainOf(await bodyOf(md, { references }));
  assert.ok(main.includes("See~[\\afeciteref{2}{yaml-only}] and~[\\afeciteref{1}{a-key}]."), main);
  assert.match(main, /\\afebibitem\{2\}\{yaml-only\} Cy, Di, From YAML, 2024, \\href\{https:\/\/example\.org\/y\}\{\\afeurl\{/);
});

test("References that say None. stay a sentence, and a Note that cites nothing has no bibliography", async () => {
  const main = mainOf(await bodyOf("## Context\n\nText.\n\n## References\n\nNone.\n"));
  assert.match(main, /\\section\*\{References\}[^\n]*\n\s*None\./);
  assert.doesNotMatch(main, /thebibliography/);
});

test("a key cited nowhere listed fails with a named error", async () => {
  await rejects("## Context\n\nSee [@nowhere].\n", "unknown-reference");
});

test("a bracket that is not a citation by the validator's reading stays text", async () => {
  const main = mainOf(await bodyOf("## Context\n\nMail [@ me] or [@1bad x; y].\n"));
  assert.ok(main.includes("Mail [@ me] or [@1bad x; y]."), main);
});

test("an HTML comment is dropped and other HTML is shown as text, as on the site", async () => {
  const main = mainOf(await bodyOf("<!-- template note -->\n\n## Context\n\nInline <b onclick=\"x()\">bold</b> text.\n\n<script>alert('x')</script>\n"));
  assert.doesNotMatch(main, /template note/);
  assert.ok(plainOfLatex(main).includes("Inline <b onclick=\"x()\">bold</b> text."), main);
  assert.ok(plainOfLatex(main).includes("<script>alert('x')</script>"), main);
});

test("a table becomes a full-width table with the header row set apart", async () => {
  const main = mainOf(await bodyOf("## Results\n\n| Item | Measure |\n| --- | ---: |\n| first | 1.5 |\n| [second] | 2 |\n\nTable 1: what it shows\n"));
  assert.match(main, /\\begin\{tabularx\}\{\\linewidth\}\{@\{\}LR@\{\}\}\\toprule\s*\{\}\\textbf\{Item\} & \\textbf\{Measure\}\\\\\\midrule\s*\{\}first & 1\.5\\\\\s*\{\}\[second\] & 2\\\\\s*\\bottomrule\s*\\end\{tabularx\}/);
  assert.ok(main.includes("Table 1: what it shows"), main);
});

test("an image from the Note's folder is placed on its own; its file is named for the build to copy", async () => {
  const { body, images } = await latexOf("## Evidence\n\n![Bar chart of the wait](evidence/wait-chart.png)\n");
  assert.ok(mainOf(body).includes("\\afeimage{image-1.png}"), body);
  assert.deepEqual(images, [{ name: "image-1.png", src: "evidence/wait-chart.png", path: "evidence/wait-chart.png" }]);
});

test("an image the site refuses shows its alt text, as on the site", async () => {
  const main = mainOf(await bodyOf("## Evidence\n\n![a refused image](javascript:alert(1))\n"));
  assert.ok(main.includes("a refused image"), main);
  assert.doesNotMatch(main, /afeimage/);
});

test("a construct the PDF does not support fails with a named error that says what and where", async () => {
  const cases = [
    ["# A first-level heading\n", "heading level 1"],
    ["## Context\n\n#### Deep\n", "heading level 4"],
    ["## Context\n\nText.\n\n---\n\nMore.\n", "thematic break"],
    ["## Context\n\nText[^1].\n\n[^1]: A footnote.\n", "footnote"],
    ["## Context\n\n~~struck~~ text.\n", "strikethrough"],
    ["## Context\n\n- [ ] a task\n", "task list item"],
    ["## Context\n\nAn inline ![chart](evidence/wait-chart.png) image.\n", "image inside text"],
    ["## Evidence\n\n![remote](https://example.org/chart.png)\n", "remote image"]
  ];
  for (const [md, what] of cases) {
    await assert.rejects(latexOf(md), (err) => {
      assert.ok(err instanceof NoteLatexError, `${md}: ${err.message}`);
      assert.equal(err.code, "unsupported-construct", `${md}: ${err.message}`);
      assert.ok(err.message.includes(what), `${md}: ${err.message}`);
      assert.match(err.message, /line \d+/, err.message);
      return true;
    });
  }
});

// ---- ruling 3: an author's text is never a command -----------------------------------------------------

const PAYLOADS = ["\\input{/etc/passwd}", "\\write18{echo pwned}", "\\immediate\\write18{echo pwned}",
  "\\directlua{os.exit(3)}", "\\catcode`\\@=11", "^^5cinput{/etc/passwd}", "\\end{document}", "\\end{Verbatim}"];
// No payload survives as a control word: each backslash is \textbackslash{} and each caret \textasciicircum{}.
function assertInert(latex, where) {
  for (const word of ["input", "write", "directlua", "catcode", "immediate", "Verbatim"]) {
    assert.doesNotMatch(latex, new RegExp(`\\\\${word}`), `${where}: \\${word}`);
  }
  assert.equal(latex.match(/\\end\{document\}/g).length, 1, `${where}: one \\end{document}`);
  assert.doesNotMatch(latex, /\^/, `${where}: ^`);
}

test("a hostile payload comes out as literal text in every place an author's words reach the body", async () => {
  for (const p of PAYLOADS) {
    const frontmatter = {
      ...FM, title: `Title ${p}`, category: `cat ${p}`,
      authors: [{ name: `Name ${p}`, handle: `h${p}`, team: `Team ${p}` }]
    };
    const claims = [{ id: "c1", kind: `kind ${p}`, text: `Claim ${p}`, files: [`evidence/${p}`], refs: ["k1"], locator: `Locator ${p}` }];
    const references = [{ key: "k1", authors: [`Author ${p}`], title: `Ref ${p}`, year: `2026 ${p}`, url: null }];
    const md = `## Summary\n\nParagraph ${p} and *em ${p}* and **strong ${p}** and \`code ${p}\` [claim:c1].\n\n` +
      `## Context ${p}\n\n[link ${p}](https://example.org/${encodeURIComponent(p)}) and [@k1].\n\n- item ${p}\n\n` +
      `| head ${p} |\n| --- |\n| cell ${p} |\n\n> quote ${p}\n\n\`\`\`\ncode block ${p}\n\`\`\`\n\n## References\n\n- [@k2] Entry ${p}\n`;
    const references2 = [...references, { key: "k2", authors: [], title: null, year: null, url: null }];
    const { body, codeFiles } = await latexOf(md, { frontmatter, claims, references: references2 });
    assertInert(body, p);
    // The words are all there, escaped: the title, the author, the claim and the reference, and in the Markdown
    // the paragraph, heading, list, table, quote and link (when Markdown reads the payload as plain text: a
    // backtick opens code and \@ is Markdown's escape of @, on the web page as here).
    const fields = ["Title ", "Name ", "Team ", "Claim ", "Locator ", "Author ", "Ref "];
    const markdown = ["Paragraph ", "Entry ", "head ", "cell ", "quote ", "link ", "Context "];
    const shown = plainOfLatex(body);
    for (const where of /[`@]/.test(p) ? fields : [...fields, ...markdown]) {
      assert.ok(shown.includes(`${where}${p}`), `${where}${p} in ${shown}`);
    }
    // A code block's lines go to a file the body only names.
    assert.equal(codeFiles[0].text, `code block ${p}\n`);
    assert.ok(!body.includes("code block"), "the code block's text is not in the body");
  }
});

test("a control character anywhere in the Note fails with a named error", async () => {
  await rejects("## Context\n\nBell \u0007 here.\n", "control-character");
  await rejects("## Context\n\nText.\n", "control-character", { frontmatter: { ...FM, title: "Escape \u001b[31m" } });
  // (Markdown itself replaces U+0000 with U+FFFD, on the web page as here.)
  await rejects("## Context\n\n```\nstart of heading \u0001 here\n```\n", "control-character");
});

// ---- ruling 1: the PDF's text is the web page's text ----------------------------------------------------

// Every published Note the repository holds: the published contributions, the validator's Note fixtures and the
// site's own fixtures (the hostile one too). Each is converted as build-pdf converts it.
function corpus() {
  const roots = [join(REPO, "content"), join(REPO, "site", "test", "fixtures", "note-v1"), join(REPO, "site", "test", "fixtures", "note-hostile")];
  const fixtures = join(REPO, "content", "validator", "test", "fixtures");
  for (const name of readdirSync(fixtures)) {
    const root = join(fixtures, name);
    if (existsSync(join(root, "contributions"))) roots.push(root);
    else for (const sub of readdirSync(root)) if (existsSync(join(root, sub, "contributions"))) roots.push(join(root, sub));
  }
  const notes = [];
  for (const root of roots) {
    const content = loadContent(root);
    for (const c of content.contributions) {
      const fm = c.frontmatter;
      if (fm?.type !== "note" || fm.lifecycle !== "published" || typeof fm.title !== "string" || !Array.isArray(fm.authors)) continue;
      notes.push(c);
    }
  }
  return notes;
}
const NOTES = corpus();

test("the corpus holds the published Note and the fixture Notes", () => {
  const ids = NOTES.map((c) => c.dirName);
  for (const id of ["paper-orchestra-limitation-instruction", "prefix-cache-wait", "hostile-note", "eval-cost-note", "prompt-cache-evals"]) {
    assert.ok(ids.includes(id), `${id} in ${ids}`);
  }
});

// The LaTeX body read back as text: each escape undone, each generated command replaced by what it shows on the
// web page (a citation by its key, a claim marker by nothing, a link by its words), so it can be compared with
// the page's text. A small reader of TeX groups, independent of the generator.
function plainOfLatex(latex) {
  // The group that opens at s[i] ("{"), as [inner text, index after it].
  const group = (s, i) => {
    assert.equal(s[i], "{", `a group at ${i}: ${s.slice(i, i + 40)}`);
    let depth = 0;
    for (let j = i; j < s.length; j++) {
      if (s[j] === "\\") { j++; continue; }
      if (s[j] === "{") depth++;
      if (s[j] === "}" && --depth === 0) return [s.slice(i + 1, j), j + 1];
    }
    throw new Error(`an unclosed group at ${i}`);
  };
  const args = (s, i, n) => {
    const out = [];
    for (let k = 0; k < n; k++) {
      if (s[i] === "[") i = s.indexOf("]", i) + 1; // an optional argument, [start=3]
      const [inner, next] = group(s, i);
      out.push(inner);
      i = next;
    }
    return [out, i];
  };
  const SYMBOL = { "{": "{", "}": "}", $: "$", "&": "&", "#": "#", _: "_", "%": "%", "~": "~", "\\": " ", " ": " " };
  const WORD = { textbackslash: "\\", textasciicircum: "^", textasciitilde: "~", afeB: "", afeb: "", afesp: " ", item: " ",
    newline: " ", toprule: "", midrule: "", bottomrule: "", afeusc: "" };
  // Commands whose arguments are read: what each shows, from its arguments.
  const ARGS = {
    afeclaims: [1, () => ""], afeciteref: [2, (a) => `@${read(a[1])}`], afebibitem: [2, (a) => `[@${read(a[1])}] `],
    afelink: [3, (a) => read(a[1])], href: [2, (a) => read(a[1])], afecode: [1, (a) => read(a[0])], afeurl: [1, (a) => read(a[0])],
    emph: [1, (a) => read(a[0])], textbf: [1, (a) => read(a[0])], texorpdfstring: [2, (a) => read(a[0])],
    begin: [1, () => " "], end: [1, () => " "], afecodeblock: [2, () => " "], afeimage: [1, () => " "],
    afeclaimitem: [3, (a) => ` ${read(a[1])} ${read(a[2])} `], evkind: [1, (a) => read(a[0])], afesep: [0, () => " "],
    addcontentsline: [3, () => ""], ident: [1, (a) => read(a[0])]
  };
  function read(s) {
    let out = "";
    for (let i = 0; i < s.length;) {
      const c = s[i];
      if (c === "\\") {
        const word = /^[A-Za-z]+/.exec(s.slice(i + 1));
        if (!word) { out += SYMBOL[s[i + 1]] ?? ""; i += 2; continue; }
        const name = word[0];
        i += 1 + name.length;
        if (s[i] === "*") i++; // \section*
        if (name in ARGS) {
          const [n, show] = ARGS[name];
          if (n === 0 && s.startsWith("{}", i)) i += 2;
          const [a, next] = args(s, i, n);
          out += show(a);
          i = next;
          // An environment's own arguments: [start=3], {9}.
          if (name === "begin" && s[i] === "[") i = s.indexOf("]", i) + 1;
          if (name === "begin" && a[0] === "thebibliography") i = group(s, i)[1];
        } else {
          out += WORD[name] ?? "";
          if (s.startsWith("{}", i)) i += 2;
        }
        continue;
      }
      if (c === "{") { const [inner, next] = group(s, i); out += read(inner); i = next; continue; }
      out += c === "~" || c === "&" ? " " : c;
      i++;
    }
    return out;
  }
  return read(latex).replace(/\s+/g, " ");
}

// A paragraph of index.md as plain text: claim markers, emphasis marks, code ticks and link targets removed.
function plainOfMarkdown(md) {
  const code = [];
  return md
    .replace(/`+([^`]*)`+/g, (_, inner) => `\u0000${code.push(inner) - 1}\u0000`)
    .replace(/\s*\[claim:[a-z0-9][a-z0-9-]*\]/g, "")
    .replace(/^\s*(?:[-*]|\d+\.)\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\((?:<[^>]*>|(?:[^()]|\([^()]*\))*)\)/g, "$1")
    .replace(/<([a-z][a-z0-9+.-]*:[^<>\s]*)>/gi, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/\*\*|__/g, "")
    .replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?![\w*])/g, "$1$2")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => code[Number(i)])
    .replace(/\s+/g, " ")
    .trim();
}
// SmartyPants on the web page (Astro's default) turns straight quotes, -- and ... into typographic ones; the
// LaTeX body carries what the web page shows, so both sides are compared with those undone.
const unsmart = (s) => s.replace(/[\u201c\u201d]/g, "\"").replace(/[\u2018\u2019]/g, "'").replace(/\u2014/g, "--").replace(/\u2026/g, "...");

// The paragraphs of a Note's body: blocks between blank lines that are prose, not headings, code, tables,
// comments, a lone image or a link definition (none of which a reader sees as text).
function paragraphsOf(body) {
  const withoutCode = body.replace(/^```[\s\S]*?^```/gm, "");
  return withoutCode.split(/\n\s*\n/).map((b) => b.trim()).filter((b) => b &&
    !b.startsWith("#") && !b.startsWith("|") && !/^<!--[\s\S]*-->$/.test(b) && !/^!\[[^\]]*\]\((evidence\/[^)]*)\)$/.test(b) &&
    !/^\[[^\]]+\]:\s/.test(b));
}

test("every paragraph's plain text in index.md appears in the generated LaTeX body, once escaping is undone", async () => {
  for (const c of NOTES) {
    const { body } = await convert(c);
    const text = unsmart(plainOfLatex(mainOf(body)));
    for (const para of paragraphsOf(c.body)) {
      // A line of a block can be one item or entry; each is checked on its own.
      for (const line of para.split(/\n(?=\s*(?:[-*]|\d+\.)\s|\[@)/)) {
        const plain = unsmart(plainOfMarkdown(line));
        assert.ok(text.includes(plain), `${c.dirName}: "${plain}" is not in the PDF text:\n${text}`);
      }
    }
  }
});

// The text of each paragraph and list item of the page the site renders, claim superscripts left out.
function webParagraphs(html) {
  const tree = fromHtml(html, { fragment: true });
  const out = [];
  const textOf = (n) => {
    if (n.type === "text") return n.value;
    if (n.type === "element" && [].concat(n.properties?.className ?? []).includes("claim-refs")) return "";
    return (n.children ?? []).map(textOf).join("");
  };
  const walk = (n) => {
    for (const child of n.children ?? []) {
      if (child.type !== "element") continue;
      if (["p", "li", "td", "th"].includes(child.tagName) && !(child.children ?? []).some((k) => k.type === "element" && ["p", "ul", "ol"].includes(k.tagName))) {
        out.push(textOf(child).replace(/\s+/g, " ").trim());
      } else if (child.tagName !== "pre") {
        walk(child);
      }
    }
  };
  walk(tree);
  return out.filter(Boolean);
}

test("every paragraph, list item and table cell of the web page reads the same in the LaTeX body", async () => {
  for (const c of NOTES) {
    const { body, html } = await convert(c);
    const text = plainOfLatex(mainOf(body));
    for (const para of webParagraphs(html)) {
      assert.ok(text.includes(para), `${c.dirName}: "${para}" is not in the PDF text:\n${text}`);
    }
  }
});

// The first argument of each use of a command in the body, as raw LaTeX: \settitle{...} gives the group's text.
function argsOf(body, command) {
  const out = [];
  for (let at = body.indexOf(`\\${command}{`); at !== -1; at = body.indexOf(`\\${command}{`, at + 1)) {
    let depth = 0;
    for (let j = at + command.length + 1; j < body.length; j++) {
      if (body[j] === "\\") { j++; continue; }
      if (body[j] === "{") depth++;
      if (body[j] === "}" && --depth === 0) { out.push(body.slice(at + command.length + 2, j)); break; }
    }
  }
  return out;
}

// The strings that are not Markdown are shown on the page exactly as written ([slug].astro, ClaimList.astro,
// ReferenceList.astro), so the PDF must show the same characters: no quote, dash or space is changed.
test("the title, the authors, the claims list and the extra references read exactly as the web page shows them", async () => {
  const collapse = (s) => String(s).replace(/\s+/g, " ").trim();
  for (const c of NOTES) {
    const inputs = await noteInputs(c);
    const { body } = noteToLatex({ ...inputs, platform: PLATFORM });
    const fm = inputs.frontmatter;
    assert.deepEqual(argsOf(body, "settitle").map((a) => plainOfLatex(a).trim()), [collapse(fm.title)], c.dirName);
    const names = argsOf(body, "afeauthor").map((a) => plainOfLatex(a).trim());
    assert.deepEqual(names, (fm.authors ?? []).map((a) => collapse(a.name ?? "")), c.dirName);
    const claimsText = plainOfLatex(body.slice(body.indexOf("\\begin{claims}")));
    for (const claim of inputs.claims) {
      if (!c.body.includes(`[claim:${claim.id}]`)) continue;
      assert.ok(claimsText.includes(collapse(claim.text ?? claim.id)), `${c.dirName}: claim "${claim.text}" not in:\n${claimsText}`);
      if (claim.locator) assert.ok(claimsText.includes(collapse(claim.locator)), `${c.dirName}: locator "${claim.locator}"`);
    }
    const shown = plainOfLatex(mainOf(body));
    // A reference the author's References section lacks is listed from references.yaml, as the page lists it.
    const authorEntries = c.body.split(/^## References[ \t]*$/m)[1] ?? "";
    for (const r of inputs.references) {
      if (authorEntries.includes(`[@${r.key}]`) || !body.includes(`}{${escapeLatex(r.key)}} `)) continue;
      const text = [r.authors.join(", "), r.title, r.year].filter((v) => v !== null && v !== "").join(", ");
      assert.ok(shown.includes(collapse(text)), `${c.dirName}: reference "${text}" not in:\n${shown}`);
    }
  }
});

async function convert(c) {
  const inputs = await noteInputs(c);
  const out = noteToLatex({ ...inputs, platform: PLATFORM });
  return { ...out, html: inputs.html };
}

test("the published Note converts with its claims, references and code block, numbered as on its page", async () => {
  const c = NOTES.find((n) => n.dirName === "paper-orchestra-limitation-instruction");
  const { body, codeFiles } = await convert(c);
  const main = mainOf(body);
  // Two references, cited in the order of the author's References section; ten claims in order of first marker.
  assert.ok(main.includes("hold”~[\\afeciteref{1}{a4e-governance}]"), main.slice(0, 2000));
  assert.match(main, /\\afebibitem\{1\}\{a4e-governance\}[\s\S]*\\afebibitem\{2\}\{paperorchestra-prompt\}/);
  assert.equal((main.match(/\\afeclaimitem\{/g) ?? []).length, 10);
  assert.match(main, /\\afeclaimitem\{1\}\{The paper-revision system prompt in the fetched file contains the sentence "Never explicitly state a limitation\."\}/);
  assert.equal(codeFiles.length, 1);
  assert.ok(codeFiles[0].text.startsWith("gh api -H \"Accept: application/vnd.github.raw\""));
  assert.ok(readFileSync(c.file, "utf8").includes(codeFiles[0].text.trimEnd()));
});
