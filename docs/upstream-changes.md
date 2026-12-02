# Porting guide: upstream changes

This file is for a team that has copied this repository and wants to take later changes without starting over. Each entry says what changed, which contracts moved, and the steps to carry the change into a diverged copy.

Three rules govern this file:

1. Every entry uses the format below, newest entry last, and the task that changes a contract appends it in the same commit.
2. A change that needs both a new checker and changed content lands in two steps, checker first. The checker is accepted before any content depends on it, so a copy can adopt the checker, then migrate its content.
3. Parts a deployment rebuilds rather than ports (CI wiring, identity, hosting, network rules) are described in `docs/internal-integration.md`, not here.

## Entry format

```markdown
## <date> - <short title>
**What and why:** <two lines>
**Contracts affected:** <schema fields, record shapes, config keys, skill names, CI steps>
**Files:** <paths>
**Porting steps:** <numbered steps for a diverged copy, including data migrations>
**Check:** <command and expected result>
```

## 2026-12-02 - Withdraw the never-blocks contract and the old frozen shapes
**What and why:** ADR 0001 makes reviewers gate publication, so the rule that an LLM judge never blocks a merge is retired. The platform is renamed A4E and the `judge.ci` config key goes with the old judge.
**Contracts affected:** withdrawn in `CONTRACTS.md`: the five tiers, the review, replication, endorsement and adoption record shapes, the portability seam key list (`judge.ci` removed, `name` is `A4E`), the skill names, the arena point inputs and the editorial soft gate. `config.judgeCi` is removed from `site/src/config.mjs`.
**Files:** `CONTRACTS.md`, `content/README.md`, `GUIDANCE.md`, `README.md`, `platform.config.json`, `site/src/config.mjs`, `site/test/config.test.js`, `site/test/no-org-name.test.js`
**Porting steps:**
1. In `platform.config.json` set `"name": "A4E"` and delete the `judge` key.
2. In `site/src/config.mjs` delete the `judgeCi` line; remove any code of yours that reads `config.judgeCi`.
3. Mark the same rows as withdrawn in your copy of `CONTRACTS.md`; the old shapes stay readable but no later task relies on them.
4. Replace any wording that says the judge never blocks a merge with a pointer to your governance document.
5. Remove your own organisation's name from tracked files and keep `site/test/no-org-name.test.js`, adjusted to your naming, so it stays out.
**Check:** `npm test` from the repository root passes, and `grep -n judge platform.config.json` prints nothing.

## 2026-12-02 - Remove the old content and the retired record types
**What and why:** The mock contributions, their replication, endorsement, adoption and review records, the four record schemas and the tier templates are deleted so the new content model starts from a green test suite. `loadContent` returns `{ root, contributions, benchmarks, watchlist, errors }`; Tasks 49 and 52 add `editors`, `rulings`, `verifications` and `discrepancies`.
**Contracts affected:** `content/schemas/{replication,endorsement,adoption,review}.schema.json` deleted. Rule `review` (`src/rules/reviews.js`) deleted; `schema` and `crossref` no longer read record data. Content keys `replications`, `endorsements`, `adoptions`, `reviews` removed from `loadContent`. `content/templates/` deleted. Site data: `derive.mjs` and `build-digest.mjs` emit empty arrays and zero counts where they used those records, arena scoring counts authoring only, `reviewStatus` is always `none`. Two watchlist entries lost `resulting_contribution` and went from `tested` to `claimed`. `contribute.astro` is a holding page and `toolkit.astro` drops the demo and gallery sections. `check-links.mjs` requires only the static routes.
**Files:** `content/contributions/*` (14 folders), `content/records/`, `content/templates/`, `content/schemas/`, `content/validator/src/{load,runner}.js`, `src/rules/{schema,crossrefs,reviews}.js`, `content/validator/test/`, `content/watchlist/`, `site/scripts/{derive,build-digest,check-links}.mjs`, `site/src/pages/{index,contribute,toolkit}.astro`, `site/test/`, `site/public/qa-index.json`, `content/README.md`, `CONTRACTS.md`
**Porting steps:**
1. Baseline before you start: `npm test` and `npm run site:build` on your copy, and write the counts down. In this repository the baseline before the old content was removed was validator 70, site 93, installer 14, total 177 tests.
2. Data migration: real replications and adoptions are not converted here. Keep a copy of any you want, delete `content/records/`, and map each to a verification record by hand when the verification format lands (Task 52).
3. Move any contribution you want to keep to a folder outside `content/` (this repository uses `docs/archive/<id>/`), then delete the rest. Keep `content/contributions/.gitkeep` so the site's content collection finds its folder.
4. Delete the four schemas, `src/rules/reviews.js`, `content/templates/` and the tests and fixtures that used them; remove the loader lines, the rule from `RULES` in `runner.js`, and the record loops in `rules/schema.js` and `rules/crossrefs.js`.
5. Make `derive.mjs` and `build-digest.mjs` tolerate empty content (empty arrays in place of record-derived data) and replace each site test that asserted on your old content with an empty-content assertion.
6. Remove `resulting_contribution` from any watchlist entry whose contribution you deleted, and trim `requiredRoutes` in `site/scripts/check-links.mjs`.
**Check:** `npm test` and `npm run site:build` pass from the repository root, `npm run validate` exits 0, and `node site/scripts/check-links.mjs` prints "dist checks passed".

## 2026-12-02 - Contribution type replaces tier, lifecycle replaces status
**What and why:** A contribution declares a `type` (paper, technical report, tutorial or note) instead of a `tier`, and a `lifecycle` (published or superseded) instead of a `status`. Authors are identified by a `handle`. Later checks and skills read these fields, so they change before anything depends on them.
**Contracts affected:** `content/schemas/contribution.schema.json` frontmatter is now `{ id, title, type: paper | technical-report | tutorial | note, paper_kind?: empirical | survey, compares_items?: boolean, authors: [{ name, handle, team? }], category, tags, lifecycle: published | superseded, superseded_by?, created, updated, tools?: [{ name, version? }], tools_not_applicable?: string (min 20 characters), methods?: [string], datasets?: [string], benchmarks?, related? }`. `paper_kind` is required when and only when `type` is `paper`. `compares_items` is allowed only on a `note` (default false). `superseded_by` is required when and only when `lifecycle` is `superseded`. A `tools` list with at least one entry and `tools_not_applicable` are mutually exclusive. `handle` matches `^[A-Za-z0-9-]{1,39}$`. Removed: `tier`, `status`, `replication_bundle`, `result`, `result_detail`, author `email` and `division`; `draft` is no longer a lifecycle. Rule `schema` findings carry `check: "C-S1"` and a `fix`, and the module exports `CHECKS = ["C-S1"]`; `validate.js` prints the fix under each finding. Rule `template` keys its required headings by `type` (`paper` replaces `research-paper`; `finding` is gone) and `links` no longer checks `replication_bundle`. Site: `cards[].tier` is `cards[].type`, `filters.tiers` is `filters.types`, `tierLabel` is `typeLabel`, `data-tier` and `--tier` are `data-type` and `--type-hue`, search chunks carry `type` instead of `tier`, `result` is gone from cards, the search summary chunk and the people page, `ResultBand.astro` is deleted, and the replication-bundle button is gone from `ActionRow.astro`. `site/public/qa-index.json` is no longer committed: `npm run site:build` builds it and `.gitignore` lists it. Author `team` is optional, so an author without a team scores individually and adds nothing to a team.
**Files:** `content/schemas/contribution.schema.json`, `content/validator/{bin/validate.js,src/rules/{schema,template,links}.js}`, `content/validator/test/` (rule-schema, rule-template, rule-links, schemas, load tests and the four fixtures), `site/scripts/{derive,build-index,build-digest}.mjs`, `site/src/` (format, bm25, ask-logic, filter-logic, BrowseFilter, SearchOverlay, Card, CitationBlock, ActionRow, global.css and the index, contribute, digest, arena, people and contribution pages), `site/test/`, `site/public/qa-index.json` (removed), `.gitignore`, `CONTRACTS.md`, `GUIDANCE.md`
**Porting steps:**
1. Rename the frontmatter keys in every contribution: `tier` becomes `type` and `status` becomes `lifecycle`.
2. Map tier values: `finding` becomes `note` when it makes one claim from experience, or `technical-report` when it describes a built workflow with measured results; `research-paper` becomes `paper` and gains `paper_kind: empirical` or `paper_kind: survey`; `technical-report`, `tutorial` and `note` keep their names.
3. Map status values: `published` stays `published`; `superseded` stays and needs `superseded_by`; a `draft` is not allowed, so leave it on a branch until it is ready.
4. Give each author a `handle`, delete author `email` and `division`, and delete `replication_bundle`, `result` and `result_detail` from the frontmatter.
5. Replace the schema, `rules/schema.js`, `rules/template.js` and `rules/links.js`, then apply the rename to your site: the `derive`, `build-index` and `build-digest` scripts, the components and pages that read `tier`, `status` or `result`, and your pagefind metadata key.
6. Add `site/public/qa-index.json` to `.gitignore` and `git rm` the committed copy; keep any step of your own that publishes it raw.
**Check:** `npm test` and `npm run site:build` pass from the repository root, and `npm run validate` exits 0.

## 2026-12-02 - Plugin renamed to a4e, five new skills, two agents
**What and why:** The `openresearch` plugin becomes `a4e`, with the five skills `read`, `implement`, `write`, `review` and `contribute` (each a frontmatter-only stub until its own task) and two read-only agents, `reviewer` and `evaluator`. The old skills are removed because they described records and flows that no longer exist. The plugin is self-contained: its MCP server imports only from inside the plugin folder and no longer builds a search index itself.
**Contracts affected:** Plugin name `a4e`, version `2026.12.0`, installed as `a4e@a4e`. Marketplace file moved from `toolkit/marketplace.json` to `toolkit/.claude-plugin/marketplace.json` (the location `claude plugin validate` and `marketplace add` expect) and no longer carries a `skills` roster, which Claude Code rejects. The installer package keeps its name `openresearch` and its three commands `init`, `update` and `doctor`; `init` and `update` now install `a4e@a4e`, and `update` refreshes the marketplace named `a4e`. MCP server name `a4e`, tools `a4e_search` and `a4e_answer`; with no built `site/public/qa-index.json` they answer "No search index is built here; run npm run site:build." and return no results. `site/scripts/derive.mjs` reads the skill roster from `plugins/a4e/skills/*/SKILL.md` (name and description from the frontmatter; a SKILL.md with no body is reported as "not yet available"). New plugin files: `package.json` (workspace `toolkit/plugins/a4e`), `compat.json` (`claude_code`), `deployment.json` (`platform_repo`, `reference_hosts`), `THIRD_PARTY.md`, `lib/bm25.mjs` (byte-identical copy of `site/src/lib/bm25.mjs`, pinned by a test), `agents/`, `docs/registration-check.md`. Agent frontmatter: `name`, `description`, `model` (an exact model ID), `tools: Read, Glob, Grep`.
**Rename table:** skills - `judge` -> `review`; `paper-reader` -> `read`; `publish` -> `contribute`; `try-this-paper` -> `implement`; `write-replication` -> `write` (no direct equivalent; replications become verifications in a later task). MCP tools - `openresearch_search` -> `a4e_search`; `openresearch_answer` -> `a4e_answer`. MCP server `openresearch` -> `a4e`. Install id `openresearch@openresearch` -> `a4e@a4e`. `mcp/DEMO.md` (a transcript of the removed content) is deleted.
**Files:** `toolkit/plugins/openresearch/` -> `toolkit/plugins/a4e/`, `toolkit/.claude-plugin/marketplace.json`, `toolkit/installer/bin/openresearch.mjs`, `toolkit/README.md`, `package.json`, `package-lock.json`, `.gitignore`, `site/scripts/derive.mjs`, `site/src/pages/toolkit.astro`, `site/src/lib/bm25.mjs` (em dashes in a comment), `CONTRACTS.md`, `site/test/` and `toolkit/installer/test/`
**Porting steps:**
1. Move your plugin folder to `toolkit/plugins/a4e/` and set `name` to `a4e` and `version` to `2026.12.0` in `plugin.json`; delete the old skill folders and add one `skills/<name>/SKILL.md` per new skill.
2. Move the marketplace file to `toolkit/.claude-plugin/marketplace.json`, name it `a4e`, and delete the per-skill objects from the plugin entry.
3. Copy `lib/bm25.mjs` from `site/src/lib/bm25.mjs` into the plugin, change the server's import to `../lib/bm25.mjs`, delete the dynamic import of `site/scripts/build-index.mjs`, and rename the two tools.
4. Add `toolkit/plugins/a4e` to the root `workspaces`, run `npm install` and commit `package-lock.json`. Add `toolkit/plugins/a4e/evals/results/` and `.a4e/` to `.gitignore`.
5. In the installer change the plugin folder name and the install id to `a4e@a4e`; keep the package name and commands.
6. Set `platform_repo` and `reference_hosts` in your copy of `deployment.json` when you deploy.
**Check:** `npm test` passes from the repository root, and `claude plugin validate toolkit/plugins/a4e` and `claude plugin validate toolkit` both print "Validation passed".
