import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { loadContent } from "@openresearch/validator/load";
import { firstSentence, slugifyName } from "../src/lib/format.mjs";
import { stripClaimMarkers } from "../src/lib/claim-markers.mjs";
import { contentRoot as defaultContentRoot, siteDataDir } from "../src/lib/site-paths.mjs";

function gitRev(file) {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%h", "--", file], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return out || null;
  } catch {
    return null; // no git history available (e.g. tarball checkout) - citation omits the revision
  }
}

// Last 5 non-merge commits touching a directory: {rev, date, subject}. Empty when
// git history is unavailable (tarball / shallow clone) - same graceful degradation as gitRev.
// The \x1f (unit separator) delimiter cannot appear in commit subjects, so parsing is safe.
function gitLog(dir) {
  try {
    const out = execFileSync(
      "git",
      ["log", "-n", "5", "--no-merges", "--date=short", "--format=%h%x1f%ad%x1f%s", "--", dir],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    );
    return out.split("\n").filter(Boolean).map((line) => {
      const [rev, date, subject] = line.split("\x1f");
      return { rev, date, subject };
    });
  } catch {
    return [];
  }
}

function sectionText(body, heading) {
  const lines = body.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^##\s/.test(l));
  return rest.slice(0, end === -1 ? rest.length : end).join("\n").trim() || null;
}

// A card's summary as plain text: the first sentence of a Markdown passage without its claim markers,
// quote prefixes, emphasis marks, code ticks and link targets. Code spans are set aside first and put back
// last, so the marks inside them (`__init__.py`) stay as written.
export function summaryText(md) {
  const code = [];
  const plain = stripClaimMarkers(md)
    .replace(/`+([^`]*)`+/g, (_, inner) => `\u0000${code.push(inner) - 1}\u0000`)
    .replace(/^[ \t]*>[ \t]?/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__/g, "")
    .replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?![\w*])/g, "$1$2")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => code[Number(i)]);
  return firstSentence(plain);
}

// Each entry of evidence/references.yaml, for a page whose own References section lacks a cited key
// (ReferenceList.astro): authors, title, year and the address its identifier names. The site also builds
// content that has not passed validation, so only an https address is kept and only strings are authors.
const ADDRESS = {
  url: (v) => v,
  doi: (v) => `https://doi.org/${encodeURI(v)}`,
  arxiv: (v) => `https://arxiv.org/abs/${encodeURI(v)}`
};
function addressOf(identifier) {
  const address = identifier && ADDRESS[identifier.kind] ? ADDRESS[identifier.kind](String(identifier.value)) : null;
  return address && /^https:\/\/[^\s/?#]+/.test(address) ? address : null;
}
export function referenceEntries(c) {
  return (c.evidence?.references ?? []).map((r) => ({
    key: r.key,
    authors: Array.isArray(r.authors) ? r.authors.filter((a) => typeof a === "string") : [],
    title: typeof r.title === "string" ? r.title : null,
    year: typeof r.year === "number" || typeof r.year === "string" ? r.year : null,
    url: addressOf(r.identifier)
  }));
}

function summaryOf(c) {
  for (const h of ["Summary", "Abstract", "You'll build", "Outcome"]) {
    const s = sectionText(c.body, h);
    if (s) return summaryText(s);
  }
  const para = c.body.split(/\n\s*\n/).map((p) => p.trim()).find((p) => p && !p.startsWith("#"));
  return para ? summaryText(para) : "";
}

// Each claim's entry from evidence/claims.yaml, for the page's list of claims: where its evidence is, as paths
// inside the contribution folder (an observation's artifact, the files a result's values and table read), the
// reference keys a citation names, and its locator.
export function claimEntries(c) {
  return (c.evidence?.claims ?? []).map((claim) => {
    const files = [claim.artifact, ...(claim.values ?? []).map((v) => v?.file), claim.table?.file]
      .filter((f) => typeof f === "string" && f !== "");
    return {
      id: claim.id,
      kind: claim.kind,
      text: claim.text,
      files: [...new Set(files)].map((f) => `evidence/${f}`),
      refs: Array.isArray(claim.refs) ? claim.refs : [],
      locator: claim.locator ?? null
    };
  });
}

function countSorted(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function derive(contentRoot, { rev = gitRev, log = gitLog } = {}) {
  const content = loadContent(contentRoot);
  if (content.errors.length > 0) {
    const lines = content.errors.map((e) => `${e.file} · ${e.rule} · ${e.message}`);
    throw new Error(`derive: content has errors - run npm run validate\n${lines.join("\n")}`);
  }

  const published = content.contributions.filter((c) => c.frontmatter.lifecycle === "published");
  // The replication, endorsement, adoption and review records are retired; the verification
  // records that replace them arrive in Stage 5. Until then these stay empty so the page data keeps its shape.
  const reps = [];
  const endos = [];
  const adopts = [];
  const revws = [];

  // Review status ladder: human review outranks machine review outranks none.
  const reviewStatusOf = (id) => {
    const mine = revws.filter((r) => r.contribution_id === id);
    if (mine.some((r) => r.reviewer.kind === "human")) return "human";
    if (mine.length > 0) return "machine";
    return "none";
  };

  const cards = published.map((c) => {
    const fm = c.frontmatter;
    const mine = reps.filter((r) => r.contribution_id === fm.id);
    const verified = mine.filter((r) => r.outcome === "replicated");
    return {
      slug: c.dirName,
      title: fm.title,
      type: fm.type,
      category: fm.category,
      tags: fm.tags,
      date: fm.updated,
      summary: summaryOf(c),
      replications: verified.length,
      teams: new Set(verified.map((r) => r.replicator.team)).size,
      authors: fm.authors.map((a) => a.name),
      reviewStatus: reviewStatusOf(fm.id)
    };
  }).sort((a, b) => b.date.localeCompare(a.date));

  const verifiedAll = reps;

  const stats = {
    contributions: published.length,
    replications: verifiedAll.length,
    teams: new Set(verifiedAll.map((r) => r.replicator.team)).size
  };

  const filters = {
    types: countSorted(cards.map((c) => c.type)),
    categories: countSorted(cards.map((c) => c.category)),
    tags: countSorted(cards.flatMap((c) => c.tags))
  };

  const evidence = {};
  for (const c of published) {
    const id = c.frontmatter.id;
    evidence[c.dirName] = {
      replications: reps.filter((r) => r.contribution_id === id).map((r) => ({
        team: r.replicator.team,
        delta: r.measured_delta ?? null,
        benchmark: r.benchmark_id ?? "own workflow",
        date: r.date,
        outcome: r.outcome
      })),
      endorsements: endos.filter((e) => e.contribution_id === id).map((e) => ({
        type: e.type,
        quote: e.statement,
        by: `${e.by.name} · ${e.by.team}`,
        date: e.date
      })),
      adoptions: adopts.filter((a) => a.contribution_id === id).map((a) => ({
        team: a.adopter.team,
        pipeline: a.pipeline,
        status: a.status,
        impact: a.impact ?? null,
        since: a.since,
        date: a.date
      })),
      reviews: revws.filter((r) => r.contribution_id === id).map((r) => ({
        reviewer: r.reviewer.kind === "human"
          ? { kind: "human", name: r.reviewer.name, team: r.reviewer.team }
          : { kind: "llm-judge", model: r.reviewer.model },
        verdicts: { ...r.verdicts },
        statement: r.statement,
        suggestions: r.suggestions ?? [],
        override: r.override
          ? { by: `${r.override.by.name} · ${r.override.by.team}`, reason: r.override.reason, date: r.override.date }
          : null,
        date: r.date
      })),
      changelog: log(c.dir),
      rev: rev(c.file),
      claims: claimEntries(c),
      references: referenceEntries(c)
    };
  }

  return { stats, cards, filters, evidence };
}

// The skill roster is read from the plugin's own skills folder, so it cannot drift from what ships.
// A SKILL.md with no body after its frontmatter, or whose description says it is not yet available,
// is a stub and is reported as not yet available.
function readSkillRoster(skillsDir) {
  if (!existsSync(skillsDir)) return [];
  return readdirSync(skillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(skillsDir, d.name, "SKILL.md")))
    .map((d) => {
      const text = readFileSync(join(skillsDir, d.name, "SKILL.md"), "utf8").replace(/\r\n/g, "\n");
      const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
      if (!m) throw new Error(`derive: ${d.name}/SKILL.md has no frontmatter`);
      const field = (key) => {
        const kv = m[1].match(new RegExp(String.raw`^${key}:\s*(.*)$`, "m"));
        return kv ? kv[1].trim().replace(/^"(.*)"$/, "$1") : "";
      };
      const stub = !m[2].trim() || /not yet available/i.test(field("description"));
      return { name: field("name") || d.name, purpose: field("description"), shipsIn: stub ? "not yet available" : null };
    })
    .sort((x, y) => x.name.localeCompare(y.name));
}

export function deriveToolkit(toolkitDir, { repo = null, host = "github.com" } = {}) {
  const mkPath = join(toolkitDir, ".claude-plugin", "marketplace.json");
  const plDir = join(toolkitDir, "plugins", "a4e");
  const plPath = join(plDir, ".claude-plugin", "plugin.json");
  if (!existsSync(mkPath)) throw new Error(`derive: missing ${mkPath}`);
  if (!existsSync(plPath)) throw new Error(`derive: missing ${plPath}`);

  let marketplace, plugin;
  try {
    marketplace = JSON.parse(readFileSync(mkPath, "utf8"));
  } catch (err) {
    throw new Error(`derive: malformed ${mkPath} - ${err.message}`);
  }
  try {
    plugin = JSON.parse(readFileSync(plPath, "utf8"));
  } catch (err) {
    throw new Error(`derive: malformed ${plPath} - ${err.message}`);
  }

  const entry = (marketplace.plugins ?? []).find((p) => p.name === plugin.name);
  if (!entry) throw new Error(`derive: marketplace.json has no plugin named "${plugin.name}"`);
  const skills = readSkillRoster(join(plDir, "skills"));
  if (skills.length === 0) throw new Error(`derive: plugin "${plugin.name}" has no skills in ${join(plDir, "skills")}`);

  const marketplaceAdd = repo
    ? `claude plugin marketplace add https://${host}/${repo}`
    : "claude plugin marketplace add ./toolkit";

  return {
    name: plugin.name,
    version: plugin.version,
    description: plugin.description ?? entry.description ?? "",
    source: entry.source,
    skills,
    install: { init: "npx openresearch init", marketplaceAdd }
  };
}

// ---- Arena scoring. Only authoring scores until Stage 5 rebuilds scoring from verification records. ----
const POINTS = { authored: 10 };

// Builds the full scored model (individuals with detail + counts, teams, divisions), sorted.
// Exported so derivePeople reuses the exact same scoring. Fails loud on loader errors.
export function buildScoreModel(content) {
  if (content.errors && content.errors.length > 0) {
    const lines = content.errors.map((e) => `${e.file} · ${e.rule} · ${e.message}`);
    throw new Error(`buildScoreModel: content has errors - run npm run validate\n${lines.join("\n")}`);
  }

  const published = content.contributions.filter((c) => c.frontmatter.lifecycle === "published");
  const people = new Map(); // name -> detail
  const teams = new Map();  // team -> { team, division, score, members:Set, repCount }

  const person = (name) => {
    if (!people.has(name)) {
      people.set(name, {
        name, team: null, division: null, score: 0, repCount: 0,
        breakdown: { authored: 0, replicationsReceived: 0, replicationsPerformed: 0, adoptions: 0, endorsements: 0, reviewsPerformed: 0 },
        contributions: [], replicationsPerformed: [], reviewsPerformed: [], received: []
      });
    }
    return people.get(name);
  };
  const teamOf = (t) => {
    if (!teams.has(t)) teams.set(t, { team: t, division: null, score: 0, members: new Set(), repCount: 0 });
    return teams.get(t);
  };
  // Credit points to a person AND to the team they were on at event time.
  const credit = (name, team, division, points, repDelta = 0) => {
    const p = person(name);
    if (p.team === null && team != null) { p.team = team; p.division = division ?? null; } // home team = first crediting event
    p.score += points;
    p.repCount += repDelta;
    if (team == null) return; // team is optional on an author; no team, no team score
    const tm = teamOf(team);
    tm.score += points;
    tm.repCount += repDelta;
    tm.members.add(name);
    if (division != null && tm.division == null) tm.division = division;
  };

  // Deterministic processing order: authored, by id. Scoring from records is retired; Stage 5 rebuilds it.
  const sortedPub = [...published].sort((a, b) => a.frontmatter.id.localeCompare(b.frontmatter.id));

  // 1. Authored
  for (const c of sortedPub) {
    const fm = c.frontmatter;
    const card = { slug: c.dirName, title: fm.title, type: fm.type };
    for (const a of fm.authors) {
      credit(a.name, a.team, a.division, POINTS.authored);
      const p = person(a.name);
      p.breakdown.authored += 1;
      p.contributions.push(card);
    }
  }

  const byScore = (keyName) => (a, b) =>
    b.score - a.score || b.repCount - a.repCount || a[keyName].localeCompare(b[keyName]);

  // Individuals - sort, then assign collision-safe handles.
  const individuals = [...people.values()].sort(byScore("name"));
  const seen = new Set();
  for (const ind of individuals) {
    const base = slugifyName(ind.name);
    let handle = base, n = 1;
    while (seen.has(handle)) { n += 1; handle = `${base}-${n}`; }
    seen.add(handle);
    ind.handle = handle;
  }

  // Teams
  const teamList = [...teams.values()].map((t) => ({
    team: t.team, division: t.division, score: t.score, repCount: t.repCount,
    members: [...t.members].sort((x, y) => x.localeCompare(y))
  })).sort(byScore("team"));

  // Divisions - exclude teams with no division.
  const divMap = new Map();
  for (const t of teamList) {
    if (t.division == null) continue;
    if (!divMap.has(t.division)) divMap.set(t.division, { division: t.division, score: 0, repCount: 0, teams: [] });
    const d = divMap.get(t.division);
    d.score += t.score;
    d.repCount += t.repCount;
    d.teams.push(t.team);
  }
  const divisions = [...divMap.values()].map((d) => ({
    division: d.division, score: d.score, repCount: d.repCount,
    teams: [...d.teams].sort((x, y) => x.localeCompare(y))
  })).sort(byScore("division"));

  return { individuals, teams: teamList, divisions };
}

export function derivePeople(content) {
  const model = buildScoreModel(content);
  const out = {};
  model.individuals.forEach((ind, i) => {
    out[ind.handle] = {
      handle: ind.handle, name: ind.name, team: ind.team, division: ind.division,
      rank: i + 1, score: ind.score, breakdown: { ...ind.breakdown },
      contributions: ind.contributions,
      replicationsPerformed: ind.replicationsPerformed,
      reviewsPerformed: ind.reviewsPerformed,
      received: ind.received
    };
  });
  return out;
}

export function deriveArena(content, { now = () => new Date() } = {}) {
  const model = buildScoreModel(content);
  return {
    individuals: model.individuals.map((i) => ({
      handle: i.handle, name: i.name, team: i.team, division: i.division, score: i.score,
      breakdown: { ...i.breakdown }
    })),
    teams: model.teams.map((t) => ({ team: t.team, division: t.division, score: t.score, members: t.members })),
    divisions: model.divisions.map((d) => ({ division: d.division, score: d.score, teams: d.teams })),
    generated: now().toISOString().slice(0, 10)
  };
}

// ---- Watchlist (Cycle 4, CP-D). Additive derive output. ----
const WATCH_RANK = { tested: 0, claimed: 1, watching: 2 };

export function deriveWatchlist(content) {
  const byId = new Map(content.contributions.map((c) => [c.frontmatter.id, c]));
  const person = (p) => (p ? { name: p.name, team: p.team } : null);
  const rows = content.watchlist.map((w) => {
    const d = w.data;
    const rc = d.resulting_contribution ? byId.get(d.resulting_contribution) : null;
    return {
      id: d.id,
      title: d.title,
      source_url: d.source_url,
      venue: d.venue ?? null,
      added_by: person(d.added_by),
      status: d.status,
      claimed_by: person(d.claimed_by),
      resulting_contribution: rc ? { slug: rc.dirName, title: rc.frontmatter.title } : null
    };
  });
  rows.sort((a, b) => (WATCH_RANK[a.status] - WATCH_RANK[b.status]) || a.title.localeCompare(b.title));
  return rows;
}

// ---- Benchmark registry (Cycle 4, CP-D). Additive derive output. ----
export function deriveBenchmarks(content) {
  const published = content.contributions.filter((c) => c.frontmatter.lifecycle === "published");
  return content.benchmarks.map((b) => {
    const bm = b.data;
    const contributions = published
      .filter((c) => (c.frontmatter.benchmarks ?? []).includes(bm.id))
      .map((c) => ({ slug: c.dirName, title: c.frontmatter.title }));
    const replications = []; // replication records are retired; Stage 5 rebuilds this join
    return {
      id: bm.id,
      owner: { name: bm.owner.name, team: bm.owner.team },
      description: bm.description,
      data_pointer: bm.data_pointer,
      metrics: (bm.metrics ?? []).map((m) => ({ name: m.name, definition: m.definition, higher_is_better: m.higher_is_better ?? null })),
      contributions,
      replications
    };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

// CLI: node scripts/derive.mjs [contentRoot] [outDir]
// The content root defaults to A4E_CONTENT_ROOT, else content/; the output folder to A4E_SITE_DATA, else src/data.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const contentRoot = process.argv[2] ?? defaultContentRoot();
  const outDir = process.argv[3] ?? siteDataDir();
  try {
    const { stats, cards, filters, evidence } = derive(contentRoot);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "stats.json"), JSON.stringify(stats, null, 2));
    writeFileSync(join(outDir, "cards.json"), JSON.stringify(cards, null, 2));
    writeFileSync(join(outDir, "filters.json"), JSON.stringify(filters, null, 2));
    writeFileSync(join(outDir, "evidence.json"), JSON.stringify(evidence, null, 2));
    const toolkitDir = fileURLToPath(new URL("../../toolkit", import.meta.url));
    const platform = JSON.parse(readFileSync(fileURLToPath(new URL("../../platform.config.json", import.meta.url)), "utf8"));
    const toolkit = deriveToolkit(toolkitDir, { repo: platform.repo, host: platform.host });
    writeFileSync(join(outDir, "toolkit.json"), JSON.stringify(toolkit, null, 2));
    const arenaContent = loadContent(contentRoot);
    const arena = deriveArena(arenaContent);
    writeFileSync(join(outDir, "arena.json"), JSON.stringify(arena, null, 2));
    const people = derivePeople(arenaContent);
    writeFileSync(join(outDir, "people.json"), JSON.stringify(people, null, 2));
    writeFileSync(join(outDir, "watchlist.json"), JSON.stringify(deriveWatchlist(arenaContent), null, 2));
    writeFileSync(join(outDir, "benchmarks.json"), JSON.stringify(deriveBenchmarks(arenaContent), null, 2));
    console.log(`derive: ${stats.contributions} contributions → ${outDir}`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
