import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { checkDeployment } from "../lib/config.mjs";

const plugin = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const read = (rel) => readFileSync(plugin(rel), "utf8");
const repoFile = (rel) => fileURLToPath(new URL(`../../../../${rel}`, import.meta.url));

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  assert.ok(m, "file must start with a frontmatter block");
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].replace(/^"(.*)"$/, "$1").trim();
  }
  return out;
}

test("the plugin ships exactly the five skills, each with a name and description in its frontmatter", () => {
  const dirs = readdirSync(plugin("skills"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  assert.deepEqual(dirs, ["contribute", "implement", "read", "review", "write"]);
  for (const name of dirs) {
    const fm = frontmatter(read(`skills/${name}/SKILL.md`));
    assert.equal(fm.name, name);
    assert.ok(fm.description && fm.description.length > 0, `${name} needs a description`);
  }
});

for (const [file, name] of [["agents/reviewer.md", "reviewer"], ["agents/evaluator.md", "evaluator"]]) {
  test(`${file} has name, description, model, read-only tools and no CLAUDE.md`, () => {
    const fm = frontmatter(read(file));
    assert.equal(fm.name, name);
    for (const key of ["name", "description", "model", "tools"]) {
      assert.ok(fm[key] && fm[key].length > 0, `${file} needs a non-empty ${key}`);
    }
    assert.equal(fm.model, "claude-opus-5-5");
    const tools = fm.tools.split(",").map((t) => t.trim());
    for (const banned of ["Bash", "Write", "Edit"]) assert.ok(!tools.includes(banned), `${file} must not grant ${banned}`);
    assert.deepEqual(tools, ["Read", "Glob", "Grep"]);
    // Owner decision 34: no author's CLAUDE.md, personal or project, reaches a reviewer or the Evaluator.
    assert.equal(fm.omitClaudeMd, "true");
  });
}

test("lib/bm25.mjs is byte-identical to site/src/lib/bm25.mjs", () => {
  assert.ok(readFileSync(plugin("lib/bm25.mjs")).equals(readFileSync(repoFile("site/src/lib/bm25.mjs"))));
});

test("mcp/server.mjs imports only from inside the plugin folder", () => {
  const src = read("mcp/server.mjs");
  const specs = [...src.matchAll(/(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g)].map((m) => m[1]);
  assert.ok(specs.length > 0);
  for (const s of specs) {
    assert.doesNotMatch(s, /site\//, `import path must not reach into site/: ${s}`);
    if (s.startsWith(".")) assert.ok(!s.startsWith("../.."), `import must stay inside the plugin: ${s}`);
  }
  assert.doesNotMatch(src, /build-index/);
});

test("deployment.json names platform_repo, platform_host, ci_login and a non-empty reference_hosts list", () => {
  const d = JSON.parse(read("deployment.json"));
  assert.ok("platform_repo" in d);
  // Owner action 7: this repository is the platform. Tests and evaluation cases bring their own deployment.
  assert.equal(d.platform_repo, "nick-nguyen-ai/open-research");
  assert.deepEqual(checkDeployment(d, "deployment.json"), d);
  assert.equal(d.platform_host, "github.com");
  // Fix wave F2: the login .github/workflows/validate.yml's report job posts as (GITHUB_TOKEN, the Actions bot), as
  // gh pr view --json comments names it (observed on this repository's pull requests 6 to 8).
  assert.equal(d.ci_login, "github-actions");
  assert.ok(Array.isArray(d.reference_hosts) && d.reference_hosts.length > 0);
  assert.deepEqual(d.reference_hosts, ["api.crossref.org", "api.datacite.org", "doi.org", "export.arxiv.org", "arxiv.org", "github.com"]);
});

test("compat.json records the supported Claude Code version", () => {
  const c = JSON.parse(read("compat.json"));
  assert.match(c.claude_code, /^\d+\.\d+\.\d+$/);
});

test("plugin package.json runs node --test", () => {
  const p = JSON.parse(read("package.json"));
  assert.equal(p.scripts.test, "node --test");
});

test("THIRD_PARTY.md has the required columns and both sections", () => {
  const t = read("THIRD_PARTY.md");
  assert.match(t, /^## Pinned, not yet used$/m);
  assert.match(t, /^## Used$/m);
  assert.match(t, /\| repository \| full commit \| path \| file licence \| form \| destination file \| what changed \| notices \|/);
  assert.match(t, /withastro\/astro/);
  assert.match(t, /pattern only, nothing copied/);
});

test("every pinned commit in THIRD_PARTY.md is a full 40-character SHA", () => {
  const rows = read("THIRD_PARTY.md").split("\n").filter((l) => /^\| [\w.-]+\/[\w.-]+ \|/.test(l));
  assert.ok(rows.length > 5);
  for (const r of rows) assert.match(r.split("|")[2].trim(), /^[0-9a-f]{40}$/, r);
});

test("registration-check.md records the commands and the Claude Code version", () => {
  const t = read("docs/registration-check.md");
  assert.match(t, /claude plugin validate/);
  assert.match(t, /claude --version/);
  assert.ok(existsSync(plugin("docs/registration-check.md")));
});

test("no file in the plugin folder uses an em dash", () => {
  // evals/results/ holds the eval tool's own reports (git-ignored, written by `claude plugin eval`), not plugin text.
  const generated = new Set([plugin("node_modules"), plugin(join("evals", "results"))].map((p) => join(p)));
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (generated.has(join(d, e.name)) || e.name === "node_modules" ? [] : walk(join(d, e.name))) : [join(d, e.name)]);
  for (const f of walk(plugin("."))) {
    if (/\.(png|jpg|woff2?)$/.test(f)) continue;
    assert.ok(!readFileSync(f, "utf8").includes(String.fromCharCode(0x2014)), `${f} contains an em dash`);
  }
});

test("THIRD_PARTY.md: the claims-grounding and run-directory rows are idea only, with no task promise left", () => {
  const rows = read("THIRD_PARTY.md").split("\n").filter((l) => /^\| SakanaAI\/AI-Scientist-v3 \|/.test(l));
  for (const path of ["claims_grounding.schema.json", "docs/usage.md (run directory contract)"]) {
    const row = rows.find((r) => r.includes(path));
    assert.ok(row, path);
    assert.match(row, /\| idea only \|/);
    assert.match(row, /nothing copied/);
    assert.doesNotMatch(row, /TBD in task 1[12]|not yet used/);
  }
});

test("THIRD_PARTY.md: the JOSS checklist rows say task 36 did not use them and task 13 copied nothing; submitting.md is used as an idea", () => {
  const rows = read("THIRD_PARTY.md").split("\n").filter((l) => /^\| openjournals\/joss \|/.test(l));
  for (const path of ["docs/review_checklist.md", "docs/review_criteria.md"]) {
    const row = rows.find((r) => r.includes(`| ${path} |`));
    assert.ok(row, path);
    assert.doesNotMatch(row, /TBD in task 13/);
    assert.doesNotMatch(row, /TBD/);
    assert.match(row, /task 36 did not use it/);
    assert.match(row, /task 13 copied nothing/);
  }
  const used = read("THIRD_PARTY.md").split("## Used")[1];
  assert.match(used, /\| openjournals\/joss \| 8ea688bd05cd7ef39f2014d4d27ded0af8f9f042 \| docs\/submitting\.md \| MIT \| idea only/);
  assert.doesNotMatch(read("THIRD_PARTY.md"), /TBD in task 36/);
});


test("THIRD_PARTY.md: the claim-check rows are idea only (task 15 wrote the rule from spec 5.3), with no task promise left", () => {
  const rows = read("THIRD_PARTY.md").split("\n");
  for (const path of ["validate_claims.py", "check_consistency.py", "audit_claims.py"]) {
    const row = rows.find((r) => r.includes(`/${path} |`));
    assert.ok(row, path);
    assert.match(row, /\| idea only \|/);
    assert.match(row, /nothing copied/);
    assert.match(row, /written from spec 5\.3/);
    assert.doesNotMatch(row, /TBD in task 15|not yet used/);
  }
});

test("the review and contribute skills point to platform repository documents by their path in the platform repository (Task 34; Tasks 36 and 55 keep it)", () => {
  // The plugin is self-contained (D1): a skill cannot read a repository file from an installed plugin, so it names
  // the path in words and never reads it. From Stage 3 Review (Task 55) and Contribute (Task 62, ruling 3) name the
  // appeal template and the governance document instead of the pilot note.
  const named = {
    review: ["docs/PULL_REQUEST_TEMPLATE/appeal.md", "docs/governance.md"],
    contribute: ["docs/PULL_REQUEST_TEMPLATE/appeal.md", "docs/governance.md"]
  };
  for (const [name, paths] of Object.entries(named)) {
    const text = read(`skills/${name}/SKILL.md`);
    for (const path of paths) {
      assert.ok(existsSync(repoFile(path)), `${path} exists`);
      const mentions = text.split(`\`${path}\``).slice(1);
      assert.ok(mentions.length > 0, `${name} names ${path}`);
      for (const m of mentions) assert.match(m, /^ in the platform repository/, `${name}: ${path}${m.slice(0, 60)}`);
    }
    for (const m of text.matchAll(/`(docs\/[^`]+)`/g)) assert.ok(paths.includes(m[1]), `${name} names ${m[1]}, which this test does not check`);
  }
});
