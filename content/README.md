# OpenResearch content

This directory is the single source of truth. Everything else — site, arena,
profiles, digest, search index — is derived from it at build time.

The site in `site/` renders this directory; run `npm run site:build` at the repo root to build it.

## Layout

| Path | What lives here |
|------|-----------------|
| `schemas/` | JSON Schemas — **the public API**. Site, skills, and MCP are thin clients over these contracts. |
| `contributions/<id>/index.md` | One contribution per directory; frontmatter `id` must equal the directory name. Replication bundle under `bundle/`. |
| `records/replications/` | Replication records (YAML), one file per replication. |
| `records/endorsements/` | Endorsement/adoption records (YAML). |
| `benchmarks/` | Shared benchmark registry entries (YAML). |
| `templates/` | Copy one of these to start a contribution (`finding`, `technical-report`, `research-paper`, `tutorial`, `note`). |
| `validator/` | The validation CLI used by both CI and the publish skill. |

## Validating locally

From the repo root:

    npm run validate

Checks (all mechanical, all blocking in CI): schema validation, required
template sections, cross-references, relative links, secrets/PII patterns.
CI runs the same CLI plus a full-repo gitleaks scan. Reviewers gate
publication; see docs/superpowers/specs/2026-12-02-a4e-plugin-design.md until
docs/governance.md exists.
