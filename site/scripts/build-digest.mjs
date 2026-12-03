import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { loadContent } from "@openresearch/validator/load";
import { slugifyName } from "../src/lib/format.mjs";
import { contentRoot as defaultContentRoot, siteDataDir } from "../src/lib/site-paths.mjs";

const WINDOW_DAYS = 7;
const POINTS = { authored: 10 };

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Deterministic, port-stable window: anchor = the latest date in content (floored at now()),
// so the digest is never empty no matter when the site is built.
export function buildDigest(content, { now = () => new Date() } = {}) {
  if (content.errors && content.errors.length > 0) {
    const lines = content.errors.map((e) => `${e.file} · ${e.rule} · ${e.message}`);
    throw new Error(`build-digest: content has errors - run npm run validate\n${lines.join("\n")}`);
  }
  const published = content.contributions.filter((c) => c.frontmatter.lifecycle === "published");

  const dates = [];
  for (const c of published) dates.push(c.frontmatter.updated);
  const latest = dates.filter(Boolean).sort().at(-1) ?? now().toISOString().slice(0, 10);
  const anchor = latest; // floored at latest content activity; port-stable
  const start = addDays(anchor, -(WINDOW_DAYS - 1));
  const inWindow = (d) => d && d >= start && d <= anchor;

  const contributions = published
    .filter((c) => inWindow(c.frontmatter.updated))
    .map((c) => ({ slug: c.dirName, title: c.frontmatter.title, type: c.frontmatter.type, date: c.frontmatter.updated }))
    .sort((a, b) => b.date.localeCompare(a.date));

  // Replication and adoption records are retired; Stage 5 rebuilds these sections from verification records.
  const replications = [];
  const adoptions = [];

  // Movers: in-window scoring events with the arena's weights.
  const pts = new Map(); // name -> points
  const bump = (name, n) => pts.set(name, (pts.get(name) ?? 0) + n);
  for (const c of published) {
    if (!inWindow(c.frontmatter.updated)) continue;
    for (const au of c.frontmatter.authors) bump(au.name, POINTS.authored);
  }
  const movers = [...pts.entries()]
    .map(([name, points]) => ({ handle: slugifyName(name), name, points }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
    .slice(0, 5);

  return { anchor, window: { start, end: anchor }, contributions, replications, adoptions, movers, generated: now().toISOString().slice(0, 10) };
}

// CLI: node scripts/build-digest.mjs [contentRoot] [outDir]
// The content root defaults to A4E_CONTENT_ROOT, else content/; the output folder to A4E_SITE_DATA, else src/data.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const contentRoot = process.argv[2] ?? defaultContentRoot();
  const outDir = process.argv[3] ?? siteDataDir();
  try {
    const digest = buildDigest(loadContent(contentRoot));
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "digest.json"), JSON.stringify(digest, null, 2));
    console.log(`build-digest: window ${digest.window.start}..${digest.window.end} → ${join(outDir, "digest.json")}`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
