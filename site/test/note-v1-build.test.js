// One real build of the site, as `npm run build -w site` runs it, on a content root made of the two fixture
// roots: note-v1 (one valid Note in the new format, with evidence/ and reviews/) and note-hostile (a
// contribution whose frontmatter and body are hostile input). Everything is written under a temporary
// folder: the content root (A4E_CONTENT_ROOT), the derived data (A4E_SITE_DATA) and the built site
// (--outDir). Nothing is written to site/src/data, site/public or site/dist. Slow: one Astro build.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { fromHtml } from "hast-util-from-html";
import { checkDist } from "../scripts/check-links.mjs";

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

let built = null;
function build() {
  if (built instanceof Error) throw built;
  if (built) return built;
  try {
    built = buildOnce();
  } catch (err) {
    built = new Error(`the fixture build failed: ${err.message}\n${err.stderr ?? ""}`);
    throw built;
  }
  return built;
}
function buildOnce() {
  for (const fixture of ["note-v1", "note-hostile"]) {
    cpSync(join(FIXTURES, fixture, "contributions"), join(root, "contributions"), { recursive: true });
  }
  const before = snapshot();
  // ASTRO_TELEMETRY_DISABLED: astro build would otherwise send usage telemetry; tests make no network requests.
  const env = { ...process.env, A4E_CONTENT_ROOT: root, A4E_SITE_DATA: data, ASTRO_TELEMETRY_DISABLED: "1" };
  const run = (args) => execFileSync(process.execPath, args, { cwd: SITE, env, stdio: "pipe", encoding: "utf8" });
  // The scripts read the content root and the data folder from the environment when given no arguments.
  run([join(SITE, "scripts", "derive.mjs")]);
  run([join(SITE, "scripts", "build-digest.mjs")]);
  run([ASTRO, "build", "--outDir", dist]);
  run([join(SITE, "scripts", "build-index.mjs"), root, dist]);
  run([PAGEFIND, "--site", dist]);
  return { before, after: snapshot() };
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
  assert.ok(body.includes("[claim:wait-log]"), "the claim marker is shown as plain text");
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
    "Five instruction-only skills", "Verifying earns like authoring", "Same-team replications"]) {
    assert.ok(!home.includes(claim), `the home page says "${claim}"`);
  }
  assert.match(home, /All 2 contributions/);
  // Star totals are not shown until verification exists: no ranked board with scores on the home page.
  const homeEls = elements(fromHtml(readFileSync(join(dist, "index.html"), "utf8")));
  assert.deepEqual(byClass(homeEls, "ar-score"), []);
  assert.deepEqual(byClass(homeEls, "arboard"), []);
  // The skill count in the toolkit line is the roster's own count.
  const shipped = byClass(homeEls, "tkskills")[0].children.filter((c) => c.type === "element").length;
  const words = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
  assert.ok(home.includes(`${words[shipped]} instruction-only skill${shipped === 1 ? "" : "s"}`), `${shipped} skills named in "${home}"`);
});

test("the arena and people pages show no star totals, ranks or verification claims", () => {
  build();
  const pages = [join(dist, "arena", "index.html"), ...listFiles(join(dist, "people")).filter((f) => f.endsWith(".html"))];
  assert.ok(pages.length >= 3);
  for (const page of pages) {
    const els = elements(fromHtml(readFileSync(page, "utf8")));
    const text = textOf({ children: els.filter((e) => e.tagName === "main") }).replace(/\s+/g, " ");
    for (const claim of ["points", "rank #", "Currently leading", "Score", "replicat", "verified", "endorse", "adopt"]) {
      assert.ok(!text.includes(claim), `${page} says "${claim}"`);
    }
    assert.deepEqual([...byClass(els, "score"), ...byClass(els, "leader-score")], [], page);
  }
  const arena = textOf(fromHtml(readFileSync(join(dist, "arena", "index.html"), "utf8")));
  assert.ok(arena.includes("Ada Example") && arena.includes("Ben Sample"), "the arena lists who has contributed");});

test("the build leaves the working tree's generated files untouched", () => {
  const { before, after } = build();
  assert.deepEqual(after, before);
});
