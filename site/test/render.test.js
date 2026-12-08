// Contribution content is hostile input: raw HTML is shown as text and only http:, https: and relative
// URLs survive as links. The Markdown cases run through Astro's own processor (createMarkdownProcessor
// from @astrojs/markdown-remark, the function Astro's content collections render with) configured with
// the same `markdownConfig` object astro.config.mjs uses, so they test the pipeline the site builds with.
import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import { escapeText, insideFolder, markdownConfig, safeHref, safeImageSrc } from "../src/lib/render.mjs";
import { contentRoot, siteDataDir } from "../src/lib/site-paths.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const processor = await createMarkdownProcessor(markdownConfig);
// The fixture Note's index.md: a local image is checked against the files of its folder.
const NOTE_DIR = join(REPO, "site", "test", "fixtures", "note-v1", "contributions", "prefix-cache-wait");
const FILE = pathToFileURL(join(NOTE_DIR, "index.md"));
const render = async (md) => (await processor.render(md, { fileURL: FILE })).code;

// No element of the output is a script, style, iframe, object or embed, and no tag carries an event handler.
function assertInert(html) {
  assert.doesNotMatch(html, /<(script|style|iframe|object|embed|svg|math)\b/i, html);
  assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+\s*=/i, html);
}
// Every href and src value of the output, entities decoded.
function urlsOf(html) {
  const decode = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#([0-9]+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, "&");
  return [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => decode(m[1]));
}
function assertNoLink(html) {
  assert.doesNotMatch(html, /<a\b/i, html);
  assert.doesNotMatch(html, /<img\b/i, html);
}

// ---- safeHref and escapeText -------------------------------------------------------------------------

test("safeHref keeps http:, https: and relative URLs", () => {
  for (const url of ["https://example.org/a?b=1#c", "http://example.org", "HTTPS://example.org", "evidence/run-log.txt",
    "./evidence/a.txt", "../other", "/browse", "#summary", "?q=1", "page.html"]) {
    assert.equal(safeHref(url), url, url);
  }
});

test("safeHref refuses every other scheme, however it is written", () => {
  for (const url of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", " javascript:alert(1)", "\u0001javascript:alert(1)",
    "java\tscript:alert(1)", "java\nscript:alert(1)", "javascript\r:alert(1)", "vbscript:msgbox(1)",
    "data:text/html;base64,PHNjcmlwdD4=", "mailto:a@example.org", "file:///etc/passwd", "ftp://example.org"]) {
    assert.equal(safeHref(url), null, JSON.stringify(url));
  }
});

test("safeHref refuses a protocol-relative link: it leaves the site for a host the author names without a scheme", () => {
  for (const url of ["//evil.example/x", "/\\evil.example/x", "\\\\evil.example/x", "\t//evil.example", "/\t/evil.example"]) {
    assert.equal(safeHref(url), null, JSON.stringify(url));
  }
});

test("safeHref refuses what is not a string, and an empty link", () => {
  for (const url of [undefined, null, 42, "", "   "]) assert.equal(safeHref(url), null, String(url));
});

test("safeImageSrc keeps https and a relative path inside the contribution; refuses the rest", () => {
  for (const src of ["https://example.org/a.png", "evidence/chart.png", "./evidence/chart.png"]) assert.equal(safeImageSrc(src), src, src);
  for (const src of ["http://example.org/a.png", "data:image/png;base64,AAAA", "javascript:alert(1)", "/favicon.svg",
    "../other/a.png", "evidence/../../a.png", "//evil.example/a.png", "\\\\evil.example\\a.png"]) {
    assert.equal(safeImageSrc(src), null, src);
  }
});

test("safeHref refuses a scheme written without // (https:host): a browser on an http page would leave the site", () => {
  for (const url of ["https:evil.example", "https:javascript:alert(1)", "http:evil.example/x", "HTTPS:/evil.example"]) {
    assert.equal(safeHref(url), null, url);
  }
  assert.equal(safeHref("http:/\\/evil.example"), "http:/\\/evil.example", "an explicit http link stays a link");
});

test("safeHref refuses a link to the site's build assets (/_astro/), however it reaches them", () => {
  for (const url of ["/_astro/evil.DTeZniYj.svg", "/_ASTRO/x.svg", "../../_astro/evil.svg", "/%5Fastro/evil.svg", "./../../_astro/x.js",
    "/x/..%2F_astro/y", "/x/..%5C_astro/y", "/a/b/..%2F..%2F_astro/y"]) {
    assert.equal(safeHref(url), null, url);
  }
});

test("safeHref keeps a safe link whose path holds a malformed % escape", () => {
  for (const url of ["https://example.org/100%", "https://example.org/a%zz/b", "/notes/50%", "https://example.org/%E0%A4%A"]) {
    assert.equal(safeHref(url), url, url);
  }
});

test("safeHref still refuses /_astro/ when the path also holds a malformed % escape", () => {
  for (const url of ["/_astro/x%", "/x/..%2F_astro/y%", "/%5Fastro/%zz", "https://example.org/x/..%2F_astro/%E0%A4%A"]) {
    assert.equal(safeHref(url), null, url);
  }
});

test("safeImageSrc refuses encoded or backslash separators, .. segments and absolute paths", () => {
  for (const src of ["evidence/..%5C..%5Csecret.png", "evidence/..%2F..%2Fsecret.png", "evidence/%2e%2e/%2e%2e/secret.png",
    "evidence%2Fchart.png", "evidence\\chart.png", "evidence/%255C/chart.png", "D:/Project/secret.png", "C:\\secret.png",
    "/abs/secret.png", "evidence/chart.png?x=1", "evidence/chart.png#a", "evidence/%E0%A4%A.png"]) {
    assert.equal(safeImageSrc(src), null, src);
  }
});

test("safeImageSrc accepts only raster images for a local path: an SVG or any other file is refused", () => {
  for (const src of ["evidence/a.png", "evidence/a.JPG", "evidence/a.jpeg", "evidence/a.gif", "evidence/a.webp"]) {
    assert.equal(safeImageSrc(src), src, src);
  }
  for (const src of ["evidence/evil.svg", "evidence/evil.SVG", "evidence/page.html", "evidence/a.png.svg", "evidence/noext", "evidence/a.avif"]) {
    assert.equal(safeImageSrc(src), null, src);
  }
});

test("safeImageSrc with the contribution's folder: the file must exist inside it and start like the image it names", () => {
  const work = mkdtempSync(join(tmpdir(), "a4e-image-"));
  try {
    const dir = join(work, "contrib");
    mkdirSync(join(dir, "evidence"), { recursive: true });
    copyFileSync(join(NOTE_DIR, "evidence", "wait-chart.png"), join(dir, "evidence", "chart.png"));
    writeFileSync(join(dir, "evidence", "fake.png"), "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>");
    copyFileSync(join(NOTE_DIR, "evidence", "wait-chart.png"), join(work, "secret.png"));
    assert.equal(safeImageSrc("evidence/chart.png", dir), "evidence/chart.png");
    assert.equal(safeImageSrc("./evidence/chart.png", dir), "./evidence/chart.png");
    assert.equal(safeImageSrc("evidence/fake.png", dir), null, "an SVG named .png");
    assert.equal(safeImageSrc("evidence/missing.png", dir), null, "a file that is not there");
    assert.equal(safeImageSrc("evidence/..%5C..%5Csecret.png", dir), null);
    assert.equal(safeImageSrc(join(work, "secret.png"), dir), null, "an absolute path");
    assert.equal(safeImageSrc("https://example.org/a.png", dir), "https://example.org/a.png");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("insideFolder: a path that resolves outside the folder is refused, also through a link on disk", () => {
  const work = mkdtempSync(join(tmpdir(), "a4e-inside-"));
  try {
    const dir = join(work, "contrib");
    mkdirSync(dir);
    writeFileSync(join(work, "secret.png"), "x");
    assert.equal(insideFolder(dir, "../secret.png"), false);
    assert.equal(insideFolder(dir, join(work, "secret.png")), false);
    let linked = true;
    try {
      symlinkSync(work, join(dir, "evidence"), "junction");
    } catch (err) {
      linked = false;
      console.log(`# symlink case skipped: ${err.code}`);
    }
    if (linked) assert.equal(insideFolder(dir, "evidence/secret.png"), false, "a junction out of the folder");
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});

test("escapeText escapes the five HTML-special characters", () => {
  assert.equal(escapeText(`<script>alert("x" & 'y')</script>`), "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;");
  assert.equal(escapeText("plain"), "plain");
});

// ---- the Markdown pipeline ---------------------------------------------------------------------------

test("a script tag in index.md is shown as text", async () => {
  const html = await render("Before.\n\n<script>alert(1)</script>\n\nAfter.");
  assertInert(html);
  assert.match(html, /&#x3C;script>alert\(1\)&#x3C;\/script>/);
  assert.match(html, /<p>After\.<\/p>/);
});

test("an img with onerror is shown as text", async () => {
  const html = await render("Look <img src=x onerror=alert(1)> here.");
  assertInert(html);
  assertNoLink(html);
  assert.match(html, /Look &#x3C;img src=x onerror=alert\(1\)> here\./);
});

test("an HTML block of several lines is shown as text, not markup", async () => {
  const html = await render('<div onclick="alert(1)">\n<iframe src="https://evil.example"></iframe>\n</div>');
  assertInert(html);
  assert.doesNotMatch(html, /<(div|iframe)\b/);
  assert.match(html, /&#x3C;div onclick="alert\(1\)">/);
});

test("a <style> tag is shown as text", async () => {
  const html = await render("<style>body { display: none }</style>");
  assertInert(html);
  assert.match(html, /&#x3C;style>body \{ display: none \}&#x3C;\/style>/);
});

test("an HTML comment on its own is dropped, as every Markdown reader hides it", async () => {
  const html = await render("Kept.\n\n<!-- A Note is up to 1,200 words. -->\n\nAlso <!-- inline note --> kept.");
  assert.doesNotMatch(html, /1,200|inline note|<!--|&#x3C;!--/);
  assert.match(html, /<p>Kept\.<\/p>/);
  assert.match(html, /Also\s+kept\./);
});

test("a comment followed by markup on the same line is shown as text, comment included", async () => {
  const html = await render("<!-- c --><script>alert(1)</script>");
  assertInert(html);
  assert.match(html, /&#x3C;!-- c -->&#x3C;script>/);
});

test("a javascript: link is rendered as text", async () => {
  const html = await render("[click me](javascript:alert(1))");
  assertNoLink(html);
  assert.match(html, /<p>click me<\/p>/);
});

test("a javascript: autolink and a javascript: reference-style link are rendered as text", async () => {
  const html = await render("See <javascript:alert(1)> and [this][evil].\n\n[evil]: javascript:alert(2)");
  assertNoLink(html);
  assert.match(html, /See javascript:alert\(1\) and this\./);
});

test("a label defined twice is judged by its first definition, as CommonMark renders it", async () => {
  const link = await render("[x][e]\n\n[e]: javascript:alert(1)\n[e]: https://ok.example");
  assertNoLink(link);
  assert.match(link, /<p>x<\/p>/);
  const kept = await render("[x][e]\n\n[e]: https://ok.example\n[e]: javascript:alert(1)");
  assert.deepEqual(urlsOf(kept), ["https://ok.example"]);
  const image = await processor.render("![chart][i]\n\n[i]: ../../secret.png\n[i]: evidence/wait-chart.png", { fileURL: FILE });
  assert.match(image.code, /<p>chart<\/p>/);
  assert.deepEqual(image.metadata.localImagePaths, []);
});

test("mixed-case, space, control-character, tab and entity-obfuscated schemes are rendered as text", async () => {
  const cases = [
    "[a](JaVaScRiPt:alert(1))",
    "[a](< javascript:alert(1)>)",
    "[a](<java\tscript:alert(1)>)",
    "[a](javascript&#58;alert(1))",
    "[a](jav&Tab;ascript:alert(1))",
    "[a](<\u0001javascript:alert(1)>)",
    "[a](&#x20;javascript:alert(1))"
  ];
  for (const md of cases) {
    const html = await render(md);
    assertNoLink(html);
    assert.match(html, /<p>a<\/p>/, md);
  }
  // A control character written as an entity is decoded to U+FFFD, which no scheme starts with: the link
  // stays, as a harmless relative path on this site.
  assert.deepEqual(urlsOf(await render("[a](&#x01;javascript:alert(1))")), ["%EF%BF%BDjavascript:alert(1)"]);
});

test("vbscript:, data: and mailto: links are rendered as text", async () => {
  for (const md of ["[a](vbscript:msgbox(1))", "[a](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)", "[a](mailto:x@example.org)"]) {
    const html = await render(md);
    assertNoLink(html);
    assert.match(html, /<p>a<\/p>/, md);
  }
});

test("a protocol-relative link is rendered as text", async () => {
  for (const md of ["[a](//evil.example/x)", "[a](/\\evil.example/x)"]) {
    const html = await render(md);
    assertNoLink(html);
  }
});

test("a relative link is kept", async () => {
  const html = await render("[the log](evidence/run-log.txt), [above](#summary) and [browse](/browse)");
  assert.deepEqual(urlsOf(html), ["evidence/run-log.txt", "#summary", "/browse"]);
});

test("http and https links are kept, including a GFM bare link", async () => {
  const html = await render("[guide](https://example.org/guide) and <http://example.org/a> and www.example.org");
  assert.deepEqual(urlsOf(html), ["https://example.org/guide", "http://example.org/a", "http://www.example.org"]);
});

test("an image with a javascript:, data:, http: or escaping source is shown as its alt text", async () => {
  for (const md of ["![chart one](javascript:alert(1))", "![chart one](data:image/png;base64,iVBORw0KGgo=)",
    "![chart one](http://example.org/a.png)", "![chart one](../../secret.png)", "![chart one][img]\n\n[img]: javascript:alert(1)"]) {
    const html = await render(md);
    assertNoLink(html);
    assert.match(html, /<p>chart one<\/p>/, md);
  }
});

test("an https image is kept as an img; a relative image goes to Astro's image pipeline", async () => {
  const remote = await render("![remote chart](https://example.org/a.png)");
  assert.deepEqual(urlsOf(remote), ["https://example.org/a.png"]);
  const local = await processor.render("![local chart](evidence/wait-chart.png)", { fileURL: FILE });
  assert.deepEqual(local.metadata.localImagePaths, ["evidence/wait-chart.png"]);
  assert.match(local.code, /<img __ASTRO_IMAGE_="[^"]*evidence\/wait-chart\.png/);
});

test("a local SVG, a mislabelled or missing image and an encoded separator become alt text; nothing reaches Astro's image import", async () => {
  for (const src of ["evidence/evil.svg", "evidence/run-log.txt", "evidence/missing.png", "evidence/..%5C..%5Csecret.png",
    "evidence/..%2F..%2Fsecret.png", "evidence\\wait-chart.png"]) {
    const out = await processor.render(`![chart one](${src})`, { fileURL: FILE });
    assert.match(out.code, /<p>chart one<\/p>/, src);
    assert.deepEqual(out.metadata.localImagePaths, [], src);
  }
});

test("a local image whose path a browser would clean differently (a tab, a newline) is refused before Astro imports it", async () => {
  // Astro imports the path as written; the check must judge that same string, not the browser's cleaned form.
  const out = await processor.render("![chart one](<evidence/wait\t-chart.png>)", { fileURL: FILE });
  assert.match(out.code, /<p>chart one<\/p>/);
  assert.deepEqual(out.metadata.localImagePaths, []);
  for (const src of ["evidence/wait\t-chart.png", "evidence/wait-\nchart.png", "evidence/wait-chart.png\r", " evidence/wait-chart.png"]) {
    assert.equal(safeImageSrc(src, NOTE_DIR), null, JSON.stringify(src));
  }
  assert.equal(safeImageSrc("evidence/wait-chart.png", NOTE_DIR), "evidence/wait-chart.png");
});

test("a local image is refused when the processor is given no file to check it against", async () => {
  const out = await processor.render("![chart one](evidence/wait-chart.png)");
  assert.match(out.code, /<p>chart one<\/p>/);
});

test("a link to the site's build assets is rendered as text", async () => {
  const html = await render("[open the chart](/_astro/evil.DTeZniYj.svg) and [up](../../_astro/x.svg)");
  assertNoLink(html);
  assert.match(html, /<p>open the chart and up<\/p>/);
});

test("a https:host link is rendered as text", async () => {
  for (const md of ["[a](https:evil.example)", "[a](https:javascript:alert(1))"]) {
    const html = await render(md);
    assertNoLink(html);
  }
});

test("@astrojs/markdown-remark is declared at exactly the version astro itself pins, so the tests run the site's processor", () => {
  const site = JSON.parse(readFileSync(join(REPO, "site", "package.json"), "utf8"));
  const astro = JSON.parse(readFileSync(join(REPO, "node_modules", "astro", "package.json"), "utf8"));
  const installed = JSON.parse(readFileSync(join(REPO, "node_modules", "@astrojs", "markdown-remark", "package.json"), "utf8"));
  assert.equal(site.devDependencies["@astrojs/markdown-remark"], astro.dependencies["@astrojs/markdown-remark"]);
  assert.equal(installed.version, astro.dependencies["@astrojs/markdown-remark"]);
});

// The full behaviour of markers and References is in claim-markers.test.js.
test("a claim marker becomes a superscript link to its evidence entry, not text", async () => {
  const html = await render("Cost fell. [claim:wait-log]");
  assert.equal(html, '<p>Cost fell.<sup class="claim-refs" data-pagefind-ignore=""><a href="#claim-wait-log" class="claim-ref" id="claim-ref-wait-log" aria-label="Evidence for claim 1">1</a></sup></p>');
});

test("markup inside code stays code: inline code and a fenced block show it escaped", async () => {
  const html = await render("Use `<b>bold</b>`.\n\n```html\n<script>alert(1)</script>\n```");
  assertInert(html);
  assert.match(html, /<code>&#x3C;b>bold&#x3C;\/b><\/code>/);
  assert.match(html, /<pre[^>]*><code>/);
  assert.match(html.replace(/<[^>]+>/g, ""), /&#x3C;script>alert\(1\)&#x3C;\/script>/);
});

test("the pipeline keeps headings and sections: Markdown that is not hostile renders as before", async () => {
  const html = await render("## Summary\n\nA *short* claim with **bold** text.\n\n- one\n- two");
  assert.match(html, /<section data-section="summary"><h2 id="summary">Summary<\/h2>/);
  assert.match(html, /<em>short<\/em>/);
  assert.match(html, /<li>one<\/li>/);
});

test("Astro's own default passes raw HTML through as markup; the failsafe alone drops it; the site's config shows it", async () => {
  const md = "a <b>x</b>\n\n<script>y</script>";
  const plain = await createMarkdownProcessor({});
  assert.equal((await plain.render(md)).code, "<p>a <b>x</b></p>\n<script>y</script>");
  const failsafe = await createMarkdownProcessor({ remarkRehype: markdownConfig.remarkRehype });
  assert.equal((await failsafe.render(md)).code, "<p>a x</p>");
  assert.equal(await render(md), "<p>a &#x3C;b>x&#x3C;/b></p>\n<p>&#x3C;script>y&#x3C;/script></p>");
});

// ---- the content root --------------------------------------------------------------------------------

test("the content root is content/ by default and A4E_CONTENT_ROOT otherwise, resolved against the repository root", () => {
  assert.equal(contentRoot({}), join(REPO, "content"));
  assert.equal(contentRoot({ A4E_CONTENT_ROOT: "" }), join(REPO, "content"));
  assert.equal(contentRoot({ A4E_CONTENT_ROOT: "site/test/fixtures/note-v1" }), join(REPO, "site", "test", "fixtures", "note-v1"));
  const abs = join(REPO, "elsewhere");
  assert.equal(contentRoot({ A4E_CONTENT_ROOT: abs }), abs);
});

test("the derived data folder is site/src/data by default and A4E_SITE_DATA otherwise", () => {
  assert.equal(siteDataDir({}), join(REPO, "site", "src", "data"));
  assert.equal(siteDataDir({ A4E_SITE_DATA: "tmp/data" }), join(REPO, "tmp", "data"));
});
