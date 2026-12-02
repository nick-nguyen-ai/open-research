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
