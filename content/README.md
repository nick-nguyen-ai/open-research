# OpenResearch content

This directory is the single source of truth. Everything else (site, arena,
profiles, digest, search index) is derived from it at build time.

The site in `site/` renders this directory; run `npm run site:build` at the repo root to build it.

## Layout

| Path | What lives here |
|------|-----------------|
| `schemas/` | JSON Schemas: **the public API**. Site, skills, and MCP are thin clients over these contracts. |
| `contributions/<id>/index.md` | One contribution per directory; frontmatter `id` must equal the directory name. Evidence under `evidence/`, review rounds under `reviews/`. |
| `benchmarks/` | Shared benchmark registry entries (YAML). |
| `watchlist/` | Papers the community is watching, claiming or has tested (YAML). |
| `validator/` | The validation CLI used by CI and, as the committed checks bundle, by the a4e plugin. |

## Validating locally

From the repo root:

    npm run validate

Checks (all mechanical, all blocking in CI): schema validation, required
template sections, cross-references, relative links, safety scan (secrets, personal data, restricted markers).
CI runs the same CLI plus a full-repo gitleaks scan. Reviewers gate
publication; the rules, and how each is enforced, are in `docs/governance.md`.

The safety scan (check C-S7) covers a fixed set of patterns in every file a contribution
submits, and a hit cannot be appealed. A clean result is not proof that nothing sensitive is
present: it does not look inside images, and it does not find a secret split over two lines or in
a format it does not list.
