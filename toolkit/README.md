# A4E toolkit

A standard Claude Code plugin marketplace plus a zero-dependency installer.

## Install

```
npx openresearch init
```

or add the marketplace by hand:

```
claude plugin marketplace add ./toolkit
claude plugin install a4e@a4e
```

`npx openresearch doctor` checks node >=20, the `claude`/`gh` CLIs, and the validator.
`npx openresearch update [--version <semver>]` re-resolves and reinstalls the pinned
plugin version. Every command accepts `--dry-run` to print the exact commands it would run.

## Plugin: `a4e` (v2026.12.19)

Five skills, invoked as `a4e:<name>`.

| skill | what it does | status |
|---|---|---|
| `read` | Read a paper or a contribution into a context brief with located evidence. | available |
| `implement` | Reproduce or apply a method in your project and record the runs. | available |
| `write` | Draft a contribution with a claim registry. | available |
| `review` | Independent review against the standard, ending in scorecards. | available |
| `contribute` | Take a reviewed draft to a pull request. | available |

Two agents ship with the plugin: `reviewer` (independent review) and `evaluator` (the Write
skill's advisory checker). Both are read-only (`Read`, `Glob`, `Grep`).

The Q&A MCP server exposes `a4e_search` and `a4e_answer`. It reads `site/public/qa-index.json`
when `npm run site:build` has built one.

## Layout

```
toolkit/
├─ .claude-plugin/marketplace.json  # marketplace manifest (the skill roster is the plugin skills folder)
├─ plugins/a4e/
│  ├─ .claude-plugin/plugin.json    # name, version (pinning anchor), description
│  ├─ agents/{reviewer,evaluator}.md
│  ├─ skills/{read,implement,write,review,contribute}/SKILL.md
│  ├─ lib/bm25.mjs                  # byte-identical copy of site/src/lib/bm25.mjs
│  ├─ mcp/server.mjs                # Q&A MCP server (stdio JSON-RPC 2.0)
│  ├─ compat.json  deployment.json  THIRD_PARTY.md
│  └─ docs/registration-check.md
└─ installer/                       # npm package `openresearch` (bin: openresearch)
```

Portability is governed by `platform.config.json` at the repo root and by the plugin's
`deployment.json` (`platform_repo`, `platform_host`, `ci_login`, `reference_hosts`), which a deploying organisation sets in its copy. `ci_login` is the login CI posts its report comment as (default `github-actions`); `a4e status` reads that comment from no one else.
