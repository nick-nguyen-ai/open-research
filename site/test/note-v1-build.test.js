// One real build of the site, as `npm run build -w site` runs it, on a content root made of the two fixture
// roots: note-v1 (one valid Note in the new format, with evidence/ and reviews/) and note-hostile (a
// contribution whose frontmatter and body are hostile input). Everything is written under a temporary
// folder: the content root (A4E_CONTENT_ROOT), the derived data (A4E_SITE_DATA) and the built site
// (--outDir). Nothing is written to site/src/data, site/public or site/dist. Slow: one Astro build.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { fromHtml } from "hast-util-from-html";
import { checkDist } from "../scripts/check-links.mjs";
import { findLualatex } from "../scripts/build-pdf.mjs";

const SITE = fileURLToPath(new URL("..", import.meta.url));
const FIXTURES = join(SITE, "test", "fixtures");
const require = createRequire(import.meta.url);
// A package's command-line script, from its package.json `bin`, run with this node (no shell, no .cmd shim).
function binOf(name) {
  const dir = require.resolve.paths(name).map((p) => join(p, name)).find((d) => existsSync(join(d, "package.json")));
  const { bin } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  return join(dir, typeof bin === "string" ? bin : bin[name]);
}
const ASTRO = binOf("astro");
const PAGEFIND = binOf("pagefind");
const MARKER = "a4e-hostile";

const NOTE = {
  slug: "prefix-cache-wait",
  title: "Caching a shared prompt prefix shortened our wait for the first token",
  authors: [["Ada Example", "ada-example"], ["Ben Sample", "ben-sample"]],
  first: "Caching the system prompt that every evaluation case shares shortened the wait for the first token on our nightly suite."
};

// Under the repository's node_modules/.cache (ignored by git), not os.tmpdir(): Astro's content loader needs
// the content root on the site's drive, and on Windows the system temporary folder may be on another.
const CACHE = join(SITE, "..", "node_modules", ".cache");
mkdirSync(CACHE, { recursive: true });
const tmp = mkdtempSync(join(CACHE, "a4e-site-build-"));
const root = join(tmp, "content");
const data = join(tmp, "data");
const dist = join(tmp, "dist");
test.after(() => rmSync(tmp, { recursive: true, force: true }));
// A second build of note-v1 alone: the site as a reader sees it with one contribution.
const oneTmp = join(tmp, "one");
const oneDist = join(oneTmp, "dist");
// A third build, of the work published on main, frozen as the validator's regression fixtures: the first Note (Task
// 44) and the first Tutorial (Task 66). The site must still build with work already published, and each page must
// render.
const PUBLISHED_FIXTURES = join(SITE, "..", "content", "validator", "published-fixtures");
const PUBLISHED = join(PUBLISHED_FIXTURES, "paper-orchestra-limitation-instruction");
const PUBLISHED_TUTORIAL_ROOT = join(PUBLISHED_FIXTURES, "publish-your-first-note");
const PUBLISHED_NOTE = {
  slug: "paper-orchestra-limitation-instruction",
  title: "A paper-revision prompt in google-research/paper-orchestra says \"Never explicitly state a limitation.\"",
  byline: "Nick @nick-nguyen-ai",
  sentences: [
    "The paper-revision system prompt (the standing instructions a model receives) in the public google-research/paper-orchestra repository says",
    "That bullet asks that every reviewer question be addressed by improving the presentation."
  ]
};
const PUBLISHED_TUTORIAL = {
  slug: "publish-your-first-note",
  title: "Publish your first Note with the a4e plugin",
  // A Tutorial's byline also gives its month and reading time.
  byline: "Nick @nick-nguyen-ai · December 2026 · 7 min read",
  sentences: [
    "a sample Note (a short contribution stating one claim) in its work folder",
    "The end result is this report from a4e check, with no findings:"
  ],
  headings: ["Outcome", "Prerequisites", "Setup", "Steps", "Verify", "Troubleshooting", "Tested on", "Next steps"]
};
const pubTmp = join(tmp, "published");
const pubDist = join(pubTmp, "dist");

// The working tree's generated files, to prove the build leaves them alone.
const watched = [join(SITE, "src", "data"), join(SITE, "public"), join(SITE, "dist")];
const snapshot = () => watched.map((dir) => (existsSync(dir) ? listFiles(dir).map((f) => `${f} ${statSync(f).mtimeMs}`) : []));

function listFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) listFiles(p, out);
    else out.push(p);
  }
  return out;
}

const builds = new Map();
function cached(key, make) {
  let b = builds.get(key);
  if (!b) {
    try {
      b = make();
    } catch (err) {
      b = new Error(`the fixture build failed: ${err.message}\n${err.stderr ?? ""}`);
    }
    builds.set(key, b);
  }
  if (b instanceof Error) throw b;
  return b;
}
const build = () => cached("both", () => {
  const before = snapshot();
  buildOnce([join(FIXTURES, "note-v1"), join(FIXTURES, "note-hostile")], root, data, dist);
  return { before, after: snapshot() };
});
const buildOne = () => cached("one", () => {
  buildOnce([join(FIXTURES, "note-v1")], join(oneTmp, "content"), join(oneTmp, "data"), oneDist);
  return true;
});
// The published Note's build stands in for the PDF step with a manifest and two stub PDFs written by hand, so the
// page's PDF line and the served files are tested on every machine, with or without TeX (build-pdf.test.js
// compiles real ones where lualatex is installed).
const STUB_PDF = "%PDF-1.5 stand-in for the test";
function stubPdfs(data) {
  mkdirSync(join(data, "pdf"), { recursive: true });
  const notes = {};
  for (const format of ["a4", "phone"]) writeFileSync(join(data, "pdf", `${PUBLISHED_NOTE.slug}-${format}.pdf`), `${STUB_PDF} ${format}`);
  notes[PUBLISHED_NOTE.slug] = { a4: `/pdf/${PUBLISHED_NOTE.slug}-a4.pdf`, phone: `/pdf/${PUBLISHED_NOTE.slug}-phone.pdf`, source_sha256: "stub" };
  writeFileSync(join(data, "note-pdfs.json"), JSON.stringify({ dir: join(data, "pdf"), notes }));
}
const buildPublished = () => cached("published", () => {
  buildOnce([PUBLISHED, PUBLISHED_TUTORIAL_ROOT], join(pubTmp, "content"), join(pubTmp, "data"), pubDist, { pdf: stubPdfs });
  return true;
});
// The PATH of this process without any folder that holds lualatex: the other builds run the real PDF step as a
// machine without TeX runs it.
function envWithoutTex(env) {
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => k.toUpperCase() !== "PATH"));
  const sep = process.platform === "win32" ? ";" : ":";
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === "PATH")?.[1] ?? "";
  out.PATH = path.split(sep).filter((dir) => findLualatex({ PATH: dir }) === null).join(sep);
  return out;
}
// fixtures: content roots, each holding a contributions/ folder. pdf: a stand-in for the PDF step, given the data folder.
function buildOnce(fixtures, root, data, dist, { pdf = null } = {}) {
  for (const fixture of fixtures) {
    cpSync(join(fixture, "contributions"), join(root, "contributions"), { recursive: true });
  }
  // ASTRO_TELEMETRY_DISABLED: astro build would otherwise send usage telemetry; tests make no network requests.
  const env = envWithoutTex({ ...process.env, A4E_CONTENT_ROOT: root, A4E_SITE_DATA: data, ASTRO_TELEMETRY_DISABLED: "1" });
  const run = (args) => execFileSync(process.execPath, args, { cwd: SITE, env, stdio: "pipe", encoding: "utf8" });
  // The scripts read the content root and the data folder from the environment when given no arguments.
  run([join(SITE, "scripts", "derive.mjs")]);
  if (pdf) pdf(data);
  else run([join(SITE, "scripts", "build-pdf.mjs")]);
  run([join(SITE, "scripts", "build-digest.mjs")]);
  run([ASTRO, "build", "--outDir", dist]);
  run([join(SITE, "scripts", "build-index.mjs"), root, dist]);
  run([PAGEFIND, "--site", dist]);
}

const page = (slug) => readFileSync(join(dist, "contributions", slug, "index.html"), "utf8");
const textOf = (node) => (node.type === "text" ? node.value : (node.children ?? []).map(textOf).join(""));
function elements(tree, out = []) {
  for (const child of tree.children ?? []) {
    if (child.type === "element") out.push(child);
    elements(child, out);
  }
  return out;
}
const byClass = (els, cls) => els.filter((e) => [].concat(e.properties.className ?? []).includes(cls));

test("the site builds on the fixture content root and check-links passes on the output", () => {
  build();
  // One page per contribution folder; evidence/ and reviews/ became no page.
  assert.deepEqual(readdirSync(join(dist, "contributions")).sort(), ["hostile-note", NOTE.slug]);
  assert.deepEqual(readdirSync(join(dist, "contributions", NOTE.slug)), ["index.html"]);
  assert.deepEqual(checkDist(dist, {
    requiredRoutes: ["/", "/browse/", "/contribute/", "/digest/", `/contributions/${NOTE.slug}/`, "/contributions/hostile-note/", "/404.html"]
  }), []);
});

test("the Note's page shows its title, both authors with handles, its type and its first body sentence", () => {
  build();
  const els = elements(fromHtml(page(NOTE.slug)));
  const article = els.find((e) => e.tagName === "article");
  assert.equal(textOf(els.find((e) => e.tagName === "h1")), NOTE.title);
  const byline = textOf(byClass(els, "byline")[0]).replace(/\s+/g, " ").trim();
  for (const [name, handle] of NOTE.authors) {
    assert.ok(byline.includes(name), `${name} in "${byline}"`);
    assert.ok(byline.includes(`@${handle}`), `@${handle} in "${byline}"`);
  }
  // A team sits in brackets after its author, so it never reads as another item; a Note's date is shown once.
  assert.equal(byline, "Ada Example @ada-example (Evaluation), Ben Sample @ben-sample");
  assert.equal(textOf(article).match(/December 2026/g)?.length, 1);
  assert.equal(textOf(byClass(els, "typeword")[0]), "Note");
  const body = textOf(byClass(els, "article-body")[0]).replace(/\s+/g, " ");
  assert.ok(body.includes(NOTE.first), body);
  assert.ok(!body.includes("[claim:"), "no claim marker is shown as text");
  assert.ok(!body.includes("1,200 words"), "the template comment is not shown");
  assert.ok(article, "the page has an article");
});

test("the Note's relative image is served from the built site and its https link is kept", () => {
  build();
  const els = elements(fromHtml(page(NOTE.slug)));
  const img = els.find((e) => e.tagName === "img" && e.properties.alt?.startsWith("Bar chart"));
  assert.ok(img, "the chart is an img");
  assert.match(img.properties.src, /^\/_astro\//);
  assert.ok(existsSync(join(dist, ...img.properties.src.split("/").filter(Boolean))), img.properties.src);
  assert.ok(els.some((e) => e.tagName === "a" && e.properties.href === "https://example.org/demo-eval-runner/caching"));
});

test("hostile frontmatter and body reach every built page only as text", () => {
  build();
  const files = listFiles(dist).filter((f) => f.endsWith(".html"));
  assert.ok(files.length > 5);
  for (const file of files) {
    for (const e of elements(fromHtml(readFileSync(file, "utf8")))) {
      const where = `${file}: <${e.tagName}>`;
      if (e.tagName === "script" || e.tagName === "style") assert.ok(!textOf(e).includes(MARKER), where);
      assert.ok(!["iframe", "object", "embed"].includes(e.tagName), where);
      for (const [key, value] of Object.entries(e.properties)) {
        assert.ok(!/^on/i.test(key), `${where} has an event handler ${key}`);
        if (["href", "src", "action", "formAction"].includes(key)) {
          assert.doesNotMatch(String(value), /^\s*(javascript|vbscript|data):|^\/\//i, `${where} ${key}=${value}`);
        }
      }
      if (e.tagName === "img") assert.notEqual(e.properties.src, "x", where);
    }
  }
  // The hostile page shows the title, the author and the raw HTML as the reader would read the source.
  const els = elements(fromHtml(page("hostile-note")));
  assert.equal(textOf(els.find((e) => e.tagName === "h1")), `<script>alert('${MARKER} title')</script> "Quoted" & 'single' title`);
  const byline = textOf(byClass(els, "byline")[0]);
  assert.ok(byline.includes(`<script>alert('${MARKER} author')</script> O"Brien`), byline);
  assert.ok(byline.includes(`@hostile-handle"><script>alert('${MARKER} handle')</script>`), byline);
  const body = textOf(byClass(els, "article-body")[0]);
  assert.ok(body.includes(`<script>alert('${MARKER} block')</script>`), "the script block is shown as text");
  assert.ok(body.includes(`<img src=x onerror="alert('${MARKER} img')">`), "the img is shown as text");
  assert.ok(body.includes("js link") && body.includes("protocol relative"), "unsafe links keep their text");
  assert.ok(els.some((e) => e.tagName === "a" && e.properties.href === "#summary"), "a relative link is kept");
  // No image of the hostile page was published: not its SVG, not its SVG named .png, not the other
  // contribution's PNG reached through %5C. Each is its alt text.
  const article = byClass(els, "article-body")[0];
  assert.deepEqual(elements(article).filter((e) => e.tagName === "img"), []);
  for (const alt of ["svg image", "svg named png", "escaping image", "assets link", "https colon"]) assert.ok(body.includes(alt), alt);
  assert.deepEqual(listFiles(dist).filter((f) => /\.svg$/i.test(f) && f.includes("_astro")), []);
  assert.equal(listFiles(join(dist, "_astro")).filter((f) => /wait-chart/.test(f)).length > 0, true, "the Note's own chart is there");
});

test("nothing unverified is presented as verified: the home page makes no verification claim", () => {
  build();
  const home = textOf(fromHtml(readFileSync(join(dist, "index.html"), "utf8"))).replace(/\s+/g, " ");
  for (const claim of ["already verified", "Nothing here is a claim", "Read a verified finding", "verified by", "evidence attached",
    "Latest verified", "1 contributions", "replication bundle", "publish skill", "who replicated it", "advisory review",
    "Verifying earns like authoring", "Same-team replications", "When other teams verify a finding"]) {
    assert.ok(!home.includes(claim), `the home page says "${claim}"`);
  }
  assert.match(home, /All 2 contributions/);
  // The skill count is derived from the roster: since Task 36 all five skills ship, Contribute included.
  assert.match(home, /Five instruction-only skills/);
  // Star totals are not shown until verification exists: no ranked board with scores on the home page.
  const homeEls = elements(fromHtml(readFileSync(join(dist, "index.html"), "utf8")));
  assert.deepEqual(byClass(homeEls, "ar-score"), []);
  assert.deepEqual(byClass(homeEls, "arboard"), []);
  // Without JavaScript the counter shows the real count beside its label, not "0 contribution(s)".
  const counter = byClass(homeEls, "statline")[0];
  assert.equal(textOf(counter).replace(/\s+/g, " ").trim(), "2contributions");
  assert.match(home, /Verification by other teams comes later/);
  // The skill count in the toolkit line is the roster's own count.
  const shipped = byClass(homeEls, "tkskills")[0].children.filter((c) => c.type === "element").length;
  const words = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
  assert.ok(home.includes(`${words[shipped]} instruction-only skill${shipped === 1 ? "" : "s"}`), `${shipped} skills named in "${home}"`);
});

// Star totals, ranks, points and verification records exist from Stage 5 (docs/governance.md). Until then no
// page shows them, nor counts of them, nor the retired record names (constraints.md). Every built page of the
// one-contribution site is read as a reader reads it: the visible text, without scripts, styles and island
// props, which hold data but show nothing. A contribution's own body is the author's text and is left out.
const UNVERIFIED_CLAIMS = [
  [/\bpoints?\b|\bpts\b/i, "points"],
  [/\+\s?\d/, "a points delta"],
  [/\branks?\b|\branked\b|#\s?\d/i, "a rank"],
  [/\bscores?\b/i, "a score"],
  [/\bstars?\b/i, "a star total"],
  [/\bleading\b|\bleaderboard\b|\bmovers\b/i, "a leader"],
  [/replicat|endorse|\badopt/i, "a retired record name"],
  [/\bverified\b|\bverifying\b/i, "a verification claim"],
  [/\b\d+\s*teams?\b/i, "a count of teams"]
];
function visibleText(node) {
  if (node.type === "text") return node.value;
  if (node.type === "element" && ["script", "style", "template", "noscript"].includes(node.tagName)) return " ";
  if (node.type === "element" && [].concat(node.properties.className ?? []).includes("article-body")) return " ";
  // The author's strings the site shows outside the body (a claim's text in the list of claims) carry data-author.
  if (node.type === "element" && node.properties.dataAuthor !== undefined) return " ";
  return (node.children ?? []).map(visibleText).join(" ");
}

test("no built page shows a star total, rank, points, score or verification claim for unverified work", () => {
  buildOne();
  const files = listFiles(oneDist).filter((f) => f.endsWith(".html"));
  const routes = files.map((f) => f.slice(oneDist.length + 1).replace(/\\/g, "/"));
  for (const route of ["index.html", "arena/", "digest/", "browse/", "people/", "benchmarks/", "toolkit/", "contributions/", "categories/", "tags/"]) {
    assert.ok(routes.some((r) => r.startsWith(route)), `the build has ${route}`);
  }
  const found = [];
  files.forEach((file, i) => {
    const text = visibleText(fromHtml(readFileSync(file, "utf8"))).replace(/\s+/g, " ");
    for (const [pattern, what] of UNVERIFIED_CLAIMS) {
      const m = text.match(pattern);
      if (m) found.push(`${routes[i]}: ${what} "${text.slice(Math.max(0, m.index - 50), m.index + 50)}"`);
    }
  });
  assert.deepEqual(found, []);
  const arena = textOf(fromHtml(readFileSync(join(oneDist, "arena", "index.html"), "utf8")));
  assert.ok(arena.includes("Ada Example") && arena.includes("Ben Sample"), "the arena lists who has contributed");
  // The browse island's cards are rendered on the server from the data the island filters in the browser.
  const browse = elements(fromHtml(readFileSync(join(oneDist, "browse", "index.html"), "utf8")));
  assert.ok(browse.some((e) => e.tagName === "a" && e.properties.href === `/contributions/${NOTE.slug}`), "the browse page shows the card");
});

test("the site builds with the published Note and Tutorial, check-links passes, and the Note's page renders its title, author, type and body", () => {
  buildPublished();
  assert.deepEqual(readdirSync(join(pubDist, "contributions")).sort(), [PUBLISHED_NOTE.slug, PUBLISHED_TUTORIAL.slug].sort());
  assert.deepEqual(readdirSync(join(pubDist, "contributions", PUBLISHED_NOTE.slug)), ["index.html"]);
  assert.deepEqual(checkDist(pubDist, {
    requiredRoutes: ["/", "/browse/", "/contribute/", "/digest/", `/contributions/${PUBLISHED_NOTE.slug}/`, `/contributions/${PUBLISHED_TUTORIAL.slug}/`, "/404.html"]
  }), []);
  const els = elements(fromHtml(readFileSync(join(pubDist, "contributions", PUBLISHED_NOTE.slug, "index.html"), "utf8")));
  assert.ok(els.some((e) => e.tagName === "article"), "the page has an article");
  assert.equal(textOf(els.find((e) => e.tagName === "h1")), PUBLISHED_NOTE.title);
  assert.equal(textOf(byClass(els, "byline")[0]).replace(/\s+/g, " ").trim(), PUBLISHED_NOTE.byline);
  assert.equal(textOf(byClass(els, "typeword")[0]), "Note");
  const body = textOf(byClass(els, "article-body")[0]).replace(/\s+/g, " ");
  for (const sentence of PUBLISHED_NOTE.sentences) assert.ok(body.includes(sentence), `"${sentence}" in the body`);
  for (const heading of ["Summary", "Context", "Evidence", "Limitations", "References"]) {
    assert.ok(els.some((e) => e.tagName === "h2" && textOf(e).trim() === heading), `the ${heading} heading`);
  }
});

test("the published Tutorial's page renders its title, author, type, body and every section of its template", () => {
  buildPublished();
  assert.deepEqual(readdirSync(join(pubDist, "contributions", PUBLISHED_TUTORIAL.slug)), ["index.html"]);
  const els = elements(fromHtml(readFileSync(join(pubDist, "contributions", PUBLISHED_TUTORIAL.slug, "index.html"), "utf8")));
  assert.ok(els.some((e) => e.tagName === "article"), "the page has an article");
  assert.equal(textOf(els.find((e) => e.tagName === "h1")), PUBLISHED_TUTORIAL.title);
  assert.equal(textOf(byClass(els, "byline")[0]).replace(/\s+/g, " ").trim(), PUBLISHED_TUTORIAL.byline);
  assert.equal(textOf(byClass(els, "typeword")[0]), "Tutorial");
  const body = textOf(byClass(els, "article-body")[0]).replace(/\s+/g, " ");
  for (const sentence of PUBLISHED_TUTORIAL.sentences) assert.ok(body.includes(sentence), `"${sentence}" in the body`);
  for (const heading of PUBLISHED_TUTORIAL.headings) {
    assert.ok(els.some((e) => e.tagName === "h2" && textOf(e).trim() === heading), `the ${heading} heading`);
  }
  // A Tutorial is not typeset as PDF: its page has no PDF line.
  assert.deepEqual(byClass(els, "pdfline"), []);
});

test("a Note the PDF step listed shows a quiet PDF line under its byline, and the site serves both PDFs", () => {
  buildPublished();
  const els = elements(fromHtml(readFileSync(join(pubDist, "contributions", PUBLISHED_NOTE.slug, "index.html"), "utf8")));
  const [line] = byClass(els, "pdfline");
  assert.ok(line, "the page has a PDF line");
  assert.equal(textOf(line).replace(/\s+/g, " ").trim(), "PDF: A4 · phone");
  assert.ok("dataPagefindIgnore" in line.properties, "search leaves the line out");
  const links = elements(line).filter((e) => e.tagName === "a").map((a) => a.properties.href);
  assert.deepEqual(links, [`/pdf/${PUBLISHED_NOTE.slug}-a4.pdf`, `/pdf/${PUBLISHED_NOTE.slug}-phone.pdf`]);
  // The line follows the byline, near the title.
  const article = els.find((e) => e.tagName === "article");
  const blocks = article.children.filter((c) => c.type === "element");
  assert.equal(blocks[blocks.indexOf(byClass(els, "byline")[0]) + 1], line);
  for (const format of ["a4", "phone"]) {
    assert.equal(readFileSync(join(pubDist, "pdf", `${PUBLISHED_NOTE.slug}-${format}.pdf`), "utf8"), `${STUB_PDF} ${format}`);
  }
});

test("without TeX the PDF step lists no PDF, and no page shows a PDF line or serves a PDF", () => {
  build();
  assert.deepEqual(JSON.parse(readFileSync(join(data, "note-pdfs.json"), "utf8")).notes, {});
  assert.ok(!existsSync(join(dist, "pdf")), "no /pdf/ folder");
  for (const file of listFiles(dist).filter((f) => f.endsWith(".html"))) {
    assert.ok(!readFileSync(file, "utf8").includes("pdfline"), `${file} has no PDF line`);
  }
});

test("the build leaves the working tree's generated files untouched", () => {
  const { before, after } = build();
  assert.deepEqual(after, before);
});

// ---- claim markers, references and the platform's name, on built pages (Task 58a) ---------------------

const htmlOf = (dir) => listFiles(dir).filter((f) => f.endsWith(".html"));
const idsOf = (els) => new Set(els.map((e) => e.properties.id).filter(Boolean));

test("a claim marker is a superscript link to the claim's entry in the page's list of claims, and back", () => {
  build();
  const els = elements(fromHtml(page(NOTE.slug)));
  const refs = byClass(els, "claim-ref");
  // The Note's two markers name one claim: number 1 twice, and only the first is the target of the link back.
  assert.deepEqual(refs.map((a) => [a.properties.href, textOf(a)]), [["#claim-wait-log", "1"], ["#claim-wait-log", "1"]]);
  assert.deepEqual(refs.map((a) => a.properties.id ?? null), ["claim-ref-wait-log", null]);
  assert.ok(refs.every((a) => els.some((e) => e.tagName === "sup" && e.children.includes(a))), "each link is in a superscript");
  const entry = els.find((e) => e.properties.id === "claim-wait-log");
  assert.equal(entry?.tagName, "li");
  const text = textOf(entry).replace(/\s+/g, " ");
  assert.ok(text.includes("The nightly run log shows a shorter wait for the first token after caching, with unchanged scores."), text);
  assert.ok(text.includes("evidence/run-log.txt"), text);
  assert.ok(elements(entry).some((e) => e.tagName === "a" && e.properties.href === "#claim-ref-wait-log"), "the entry links back");
  // The list follows the article body, as its sibling: it is the site's, not the author's text.
  const body = byClass(els, "article-body")[0];
  assert.ok(!elements(body).includes(entry), "the list is not inside the author's text");
  const parent = els.find((e) => e.children.includes(body));
  const siblings = parent.children.filter((c) => c.type === "element");
  const list = byClass(els, "claim-list")[0];
  assert.ok(siblings.indexOf(list) > siblings.indexOf(body), "the list is a sibling after the article body");
  assert.ok(elements(list).includes(entry));
});

test("a citation in the text links to its References entry; a key the page does not list comes from references.yaml", () => {
  buildOne();
  build();
  // The Note lists its source in its own References section; the citation links there.
  const note = elements(fromHtml(page(NOTE.slug)));
  const cite = byClass(note, "cite-ref").find((a) => textOf(a) === "@runner-docs");
  assert.equal(cite?.properties.href, "#ref-runner-docs");
  assert.ok(note.some((e) => e.tagName === "span" && [].concat(e.properties.className ?? []).includes("citation") && e.children.includes(cite)),
    "the citation is one unbreakable span");
  const entry = note.find((e) => e.properties.id === "ref-runner-docs");
  assert.equal(entry?.tagName, "li");
  assert.ok(elements(byClass(note, "article-body")[0]).includes(entry), "the Note's own References list holds it");
  assert.deepEqual(byClass(note, "ref-list"), [], "nothing is listed twice");
  // The hostile page has no References section: its entry is listed after the text, from references.yaml, as text,
  // and its javascript: address is not a link.
  const hostile = elements(fromHtml(page("hostile-note")));
  const hcite = byClass(hostile, "cite-ref").find((a) => textOf(a) === "@hostile-ref");
  assert.equal(hcite?.properties.href, "#ref-hostile-ref");
  const list = byClass(hostile, "ref-list")[0];
  const item = hostile.find((e) => e.properties.id === "ref-hostile-ref");
  assert.ok(list && elements(list).includes(item), "the fallback list holds the entry");
  assert.equal(textOf(item).replace(/\s+/g, " ").trim(),
    `[@hostile-ref] <img src=x onerror=alert('${MARKER} reference author')>, <script>alert('${MARKER} reference title')</script>, 2026`);
  assert.deepEqual(elements(item).filter((e) => e.tagName === "a"), [], "no address is a link");
  // On every built page, every link to a place on the page has its target.
  for (const file of [...htmlOf(dist), ...htmlOf(oneDist)]) {
    const els = elements(fromHtml(readFileSync(file, "utf8")));
    const ids = idsOf(els);
    for (const a of els.filter((e) => e.tagName === "a" && /^#./.test(String(e.properties.href ?? "")))) {
      assert.ok(ids.has(decodeURIComponent(a.properties.href.slice(1))), `${file}: ${a.properties.href} has a target`);
    }
  }
});

test("the published Note numbers its claims in order, every claim link has its target, and References is one list", () => {
  buildPublished();
  const els = elements(fromHtml(readFileSync(join(pubDist, "contributions", PUBLISHED_NOTE.slug, "index.html"), "utf8")));
  const ids = idsOf(els);
  const refs = byClass(els, "claim-ref");
  assert.ok(refs.length >= 10, `${refs.length} claim links`);
  for (const a of els.filter((e) => e.tagName === "a" && String(e.properties.href ?? "").startsWith("#"))) {
    assert.ok(ids.has(a.properties.href.slice(1)), `${a.properties.href} has a target on the page`);
  }
  const firsts = [...new Map(refs.map((a) => [a.properties.href, Number(textOf(a))])).values()];
  assert.deepEqual(firsts, firsts.map((_, i) => i + 1), "claims are numbered 1, 2, 3... by first appearance");
  const list = byClass(els, "claim-list")[0];
  assert.deepEqual(elements(list).filter((e) => e.tagName === "li").map((li) => li.properties.id),
    [...new Set(refs.map((a) => a.properties.href.slice(1)))], "the list holds the claims in the same order");
  const references = byClass(els, "references")[0];
  assert.equal(references?.tagName, "ul");
  assert.deepEqual(references.children.filter((c) => c.type === "element").map((li) => li.properties.id),
    ["ref-a4e-governance", "ref-paperorchestra-prompt"]);
});

test("no built page shows a claim marker as text", () => {
  build();
  buildPublished();
  const found = [];
  for (const file of [...htmlOf(dist), ...htmlOf(pubDist)]) {
    const text = visibleTextAll(fromHtml(readFileSync(file, "utf8")));
    if (text.includes("[claim:")) found.push(file);
  }
  assert.deepEqual(found, []);
});

// The platform is A4E (AI for Everyone). The old name survives only in addresses: the repository's URLs, npm
// package and command names (`npx openresearch init`, always lower case) and folders. Every built page's visible
// text, title and attribute values are read, with every URL taken out, and must not name the platform
// "OpenResearch" or "Open Research". A contribution's own body is the author's text and is left out (a Tutorial
// may quote a folder such as D:\Project\OpenResearch in its recorded output).
const URL_RE = /\bhttps?:\/\/\S+|\b[\w.-]+\.(?:internal|com|org|io)\b\S*/gi;
function visibleTextAll(node) {
  if (node.type === "text") return node.value;
  if (node.type === "element" && ["script", "style", "template"].includes(node.tagName)) return " ";
  return (node.children ?? []).map(visibleTextAll).join(" ");
}
function siteText(node) {
  if (node.type === "text") return node.value;
  if (node.type !== "element" && node.type !== "root") return " ";
  if (node.type === "element") {
    if (["script", "style", "template"].includes(node.tagName)) return " ";
    if ([].concat(node.properties.className ?? []).includes("article-body")) return " ";
  }
  const attrs = node.type === "element"
    ? Object.entries(node.properties).filter(([k]) => !["href", "src", "srcset", "action"].includes(k)).map(([, v]) => [].concat(v).join(" "))
    : [];
  return [...attrs, ...(node.children ?? []).map(siteText)].join(" ");
}

test("no built page names OpenResearch outside a URL; titles and the masthead name A4E", () => {
  build();
  buildPublished();
  const found = [];
  for (const file of [...htmlOf(dist), ...htmlOf(pubDist)]) {
    const tree = fromHtml(readFileSync(file, "utf8"));
    const text = siteText(tree).replace(URL_RE, " ");
    const m = /Open\s*Research/.exec(text);
    if (m) found.push(`${file}: "${text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " ")}"`);
    const title = textOf(elements(tree).find((e) => e.tagName === "title"));
    assert.match(title, /A4E/, `${file}: <title>${title}</title>`);
  }
  assert.deepEqual(found, []);
  const home = elements(fromHtml(readFileSync(join(dist, "index.html"), "utf8")));
  assert.equal(textOf(byClass(home, "logo")[0]).replace(/\s+/g, " ").trim(), "A4E AI for Everyone");
  assert.equal(textOf(home.find((e) => e.tagName === "title")), "A4E · AI for Everyone");
  const note = elements(fromHtml(page(NOTE.slug)));
  assert.equal(textOf(note.find((e) => e.tagName === "title")), `${NOTE.title} · A4E`);
  assert.match(textOf(byClass(note, "foot")[0]), /^\s*A4E · /);
});
