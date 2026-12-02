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
1. Baseline before you start: `npm test` and `npm run site:build` on your copy, and write the counts down.
2. Data migration: real replications and adoptions are not converted here. Keep a copy of any you want, delete `content/records/`, and map each to a verification record by hand when the verification format lands (Task 52).
3. Move any contribution you want to keep to a folder outside `content/` (this repository uses `docs/archive/<id>/`), then delete the rest. Keep `content/contributions/.gitkeep` so the site's content collection finds its folder.
4. Delete the four schemas, `src/rules/reviews.js`, `content/templates/` and the tests and fixtures that used them; remove the loader lines, the rule from `RULES` in `runner.js`, and the record loops in `rules/schema.js` and `rules/crossrefs.js`.
5. Make `derive.mjs` and `build-digest.mjs` tolerate empty content (empty arrays in place of record-derived data) and replace each site test that asserted on your old content with an empty-content assertion.
6. Remove `resulting_contribution` from any watchlist entry whose contribution you deleted, and trim `requiredRoutes` in `site/scripts/check-links.mjs`.
**Check:** `npm test` and `npm run site:build` pass from the repository root, `npm run validate` exits 0, and `node site/scripts/check-links.mjs` prints "dist checks passed".
