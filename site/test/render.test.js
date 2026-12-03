// Contribution content is hostile input: raw HTML is shown as text and only http:, https: and relative
// URLs survive as links. The Markdown cases run through Astro's own processor (createMarkdownProcessor
// from @astrojs/markdown-remark, the function Astro's content collections render with) configured with
// the same `markdownConfig` object astro.config.mjs uses, so they test the pipeline the site builds with.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createMarkdownProcessor } from "@astrojs/markdown-remark";
import { escapeText, markdownConfig, safeHref, safeImageSrc } from "../src/lib/render.mjs";
import { contentRoot, siteDataDir } from "../src/lib/site-paths.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const processor = await createMarkdownProcessor(markdownConfig);
const FILE = pathToFileURL(join(REPO, "site", "test", "fixtures", "unit", "contributions", "x", "index.md"));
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
  const image = await processor.render("![chart][i]\n\n[i]: ../../secret.png\n[i]: evidence/chart.png", { fileURL: FILE });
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
  const local = await processor.render("![local chart](evidence/chart.png)", { fileURL: FILE });
  assert.deepEqual(local.metadata.localImagePaths, ["evidence/chart.png"]);
  assert.match(local.code, /<img __ASTRO_IMAGE_="[^"]*evidence\/chart\.png/);
});

test("a claim marker is shown as plain text", async () => {
  const html = await render("Cost fell. [claim:wait-log]");
  assert.match(html, /<p>Cost fell\. \[claim:wait-log\]<\/p>/);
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
