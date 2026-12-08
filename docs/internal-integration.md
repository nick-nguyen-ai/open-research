# Fitting A4E to your infrastructure

This file is for a coding agent working for an organisation that deploys A4E. You have this repository. Your organisation's CI, code host, identity system, network rules and web hosting differ from the ones used here. This file tells you what to keep exactly, what to rebuild, and how to check each part, so you can act without reading the whole implementation plan.

Read these first, in this order: `GLOSSARY.md` (vocabulary), `docs/governance.md` (the rules and how each is enforced), and `docs/superpowers/specs/2026-12-02-a4e-plugin-design.md` sections 5 to 7 (formats, review system, skills). Record every change you make in `docs/upstream-changes.md` in your copy, using the entry format at the top of that file, so later upstream changes can still be ported.

## How the work is split

The plugin (`toolkit/plugins/a4e/`) is the product. Its five skills, its commands, the standard (checks, templates, reviewer prompt and version, under `standard/`) and the bundled script checks (`checks/a4e-checks.mjs`) are built to full depth and transfer to any deployment unchanged.

Everything around the plugin is built here as a simple version that works in this repository: the CI workflow, pull request handling, the site and the leaderboard. Each section below says what was left simple on purpose and what you build instead. The governance framework in `docs/governance.md` is complete; every rule there carries one of three labels. **[here: ...]** rules are enforced by code in this repository. **[process]** rules are followed by people. **[deployment]** rules are yours to enforce, and this file says how.

## What must not change

The plugin depends on these. Changing any of them breaks authors' plugins, published records or both.

- **The contribution format.** The folder layout, frontmatter fields, claim registry, references file, run record, survey evidence files and the three inventories of spec section 5.2 and 5.3 to 5.4. Schemas: `content/schemas/*.schema.json`.
- **The check ids.** Every id in `toolkit/plugins/a4e/standard/common.yaml` and `standard/types/*.yaml` (for example `C-S3`, `N3.s`, `T4.r`). Rulings, discrepancies, calibration records and CI comments refer to them.
- **The scorecard format.** `a4e/scorecard@1` (`content/schemas/scorecard.schema.json`), including `fingerprint` (algorithm `v1`), `manifest`, `standard_sha256`, `criteria_version` and `reviewer_version`. Scorecards already published must stay byte-identical.
- **The record formats and file names.** Verifications `content/records/verifications/<id>--<handle>--<n>.yaml`, rulings `content/records/rulings/<id>--<seq>.yaml`, discrepancies `content/records/discrepancies/<id>--<handle>--<n>.yaml`, editors `content/governance/editors.yaml`.
- **The plugin's commands.** `a4e check`, `a4e show`, `a4e fingerprint`, `a4e scan`, `a4e config`, `a4e work`, `a4e record`, `a4e run`, `a4e refs`, `a4e review prepare|finish|sessions`, `a4e evaluate prepare|finish`, `a4e submit`, `a4e status`, `a4e verify`, `a4e discrepancy`, `a4e respond`, with their flags and their `--json` output. Run `node toolkit/plugins/a4e/bin/a4e.mjs --help` for the list.
- **The rule that the plugin version is the standard's version.** `plugin.json` `version`, `standard/version.json` `criteria_version` and the last entry of `standard/releases.json` stay equal.

You may change: the CI system and workflow, how pull requests are opened and merged, the site's look and hosting, the deployment settings in `toolkit/plugins/a4e/deployment.json`, the editors list, and anything marked **[deployment]** in `docs/governance.md`.

## 1. CI and automatic merge

**What this repository provides.** One GitHub Actions workflow, `.github/workflows/validate.yml`, with jobs `gate`, `pr-tests`, `secrets-scan`, `site-build`, `link-check` and `report`. `gate` checks out main beside the pull request and runs main's checks against the pull request's content:

```
node trusted/toolkit/plugins/a4e/checks/validate.mjs --root pr/content --base-root trusted/content --changed-files changed.txt --json --report report.md
```

**Scope.** `--changed-files` gives the run a scope. The changed contributions are the ids whose folders the pull request touches. The record-reached contributions are the ids named by changed files under `content/records/rulings/`, `verifications/` or `discrepancies/`.
- Invariant checks run on every contribution and record whatever the scope: safety (C-S7), files (C-S8), cross-references and relative links (a pull request can remove a target that an unchanged contribution names), the records and editors files, and scorecard immutability.
- Publication checks run only on changed contributions: metadata, sections, claims, numbers, references, style, the type checks, scorecard verification with the effective decision, and the updates check (a change of type or author list against main's frontmatter needs a passing `update` ruling; lifecycle).
- A record-reached contribution gets a notice with the effective decision of its latest rounds, computed from what its scorecards recorded, never from the current standard. `ci-result.mjs` shows the gate's notices in its comment under a Notices heading, leaving out any notice the safety scan flags.
- Without `--changed-files`, as on a push to main or `npm run validate`, publication checks run on every contribution. A check added later can therefore fail that run on work published before it, though it blocks no pull request. Scorecards are verified, and updates compared with main, only with a scope.

`validate.mjs` uses the standard beside it and reads editors from main's `content/governance/`, so the pull request cannot change the checker or the standard it is judged by, nor appoint its own editor. The editors folder is `--governance <dir>` when given; without it, `<base-root>/governance` when `--base-root` is given (here main's), else `<root>/governance`. A missing folder means no editors, so no ruling passes. `report` runs main's `toolkit/plugins/a4e/checks/ci-result.mjs`, which first deletes its earlier comments (hidden marker `<!-- a4e-ci-report -->`), then posts one comment when anything failed (one section per failed check or job with What, Where and Fix), merges the pull request when every job passed and every changed path is automatically mergeable, and otherwise posts a comment saying every check passed and naming the paths that wait for an editor or the owner. The paths are listed in `toolkit/plugins/a4e/checks/auto-merge-paths.json`; the changed-path list is taken with `git diff --no-renames`, so moving a protected file shows its old path too, and the merge names the head commit it was checked against (`--match-head-commit`).

**Left simple on purpose.**
- The workflow uses the `pull_request` trigger, so a pull request can edit the workflow it runs under, including the `report` job that merges. The path rule therefore does not bind a pull request that edits the workflow; the owner watches for such changes by hand.
- The merge is a direct `gh pr merge --squash` by the workflow token, not the code host's auto-merge feature, and a merge by the workflow token does not trigger further workflows.
- There is no staged checker migration. A checker change and the content that needs it land in two pull requests, checker first, by convention (M23).
- Forked pull requests get a read-only token, so the `report` job cannot comment or merge on them.

**What to build or adapt.**
1. Run the same command in your CI system. Keep the two checkouts: main's tree as the checker and the pull request's tree as data. Never execute code from the pull request in a job that holds write credentials.
2. Protect the workflow definition: use a trigger or a required workflow that takes its definition from the base branch (on GitHub, `pull_request_target` with no checkout of pull-request code into an executing step, or an organisation-required workflow).
3. Use your platform's native auto-merge, with the `gate`, `pr-tests`, `secrets-scan`, `site-build` and `link-check` results as required checks. Keep the path rule from `auto-merge-paths.json`.
4. Staged checker migration for larger changes: release the new checks as a new plugin version, wait until open pull requests are reviewed under it or explicitly migrated, then land content that depends on it.
5. Post the comment from `report.md` with whatever bot your platform uses. Keep the format: it is what the Contribute skill's follow-up step reads.

**Check it works.** Open three test pull requests. One adds a valid Note with a passing scorecard; it must merge with no comment. One adds a Note with a 30-word sentence and an unregistered number; it must be blocked with one comment holding a `C-S6` and a `C-S4` section, and a second push must replace, not add, the comment. One changes a file under `toolkit/plugins/a4e/standard/`; it must not merge automatically even when every job passes.

## 2. Branch protection and code owners

**What this repository provides.** Nothing beyond the path rule above. Records that only an editor may make (rulings, independent scorecards, the editors file) and changes to the standard, the checks or the workflow are never merged automatically, because identity is a handle by convention and CI does not tie a record to the account that committed it.

**Left simple on purpose.** No branch protection settings, no required status checks and no `CODEOWNERS` file are set up here.

**What to build or adapt.**
1. Require the five jobs of section 1 on the default branch.
2. Add a code-owners file that requires an editor's approval for `toolkit/plugins/a4e/standard/`, `toolkit/plugins/a4e/checks/`, `content/validator/`, `content/schemas/`, `content/governance/`, `content/records/rulings/`, `content/contributions/*/reviews/independent/` and `.github/`.
3. Map editor handles to accounts in your code host (an editors team), so code-owner approval means an editor approved.
4. Decide whether branches must be up to date before merging. The checks compare scorecard versions with main's standard, so an out-of-date branch is still judged correctly; requiring it only adds re-runs.

**Check it works.** A pull request that adds a ruling cannot be merged without an approval from a member of the editors team, even with every check passing.

## 3. Pull request creation and updates

**What this repository provides.** `a4e submit` in the plugin (`toolkit/plugins/a4e/lib/submit.mjs`), driven by the Contribute skill. The platform clone is a local folder the author names once (`a4e config set platform <path>`, stored in `~/.a4e/config.json`). Three operations, chosen by `a4e submit`: with a pull request recorded in the work manifest, `gh pr view <n> --json state --repo <platform_host>/<platform_repo>` decides (OPEN: update; MERGED or CLOSED: revise when the contribution is on main after the fetch, else create), so the manifest is never trusted alone; with none, revise when the contribution is on main, else create. Every operation runs the same first steps as create below (link check and scan, ids, origin, push access, clean clone, fetch) and the same last ones (checks and fingerprint on the copy, commit, origin read again, push of that one branch, no tag, no force, the manifest updated, the clone switched back):
- *create* (built): refuse a symbolic link in the work folder, then scan every submitted file, scorecards included, before anything else; refuse an `a4e.yaml` whose contribution id differs from `index.md`'s; check that every address origin fetches from and pushes to (`git remote get-url --all`, with and without `--push`) names `platform_repo` on `platform_host` (both in `deployment.json`; the host defaults to github.com, and for github.com GitHub's SSH over port 443, `ssh://git@ssh.github.com:443/...`, counts too); check push access with `gh api repos/<platform_repo> --hostname <platform_host> --jq .permissions.push`; refuse a clone with uncommitted changes; fetch main with `--no-recurse-submodules`; refuse a `contribute/<id>` branch that already exists in the clone or on the origin; create `contribute/<id>` from fresh main; copy the submission inventory; run the checks on the copy and compare fingerprints; commit; read origin's addresses again on the new branch; push `refs/heads/contribute/<id>:refs/heads/contribute/<id>` with `--no-follow-tags --no-recurse-submodules` (no tag, no refmap from the clone's config); `gh pr create --repo <platform_host>/<platform_repo>` (gh is given the host on both calls, so a `GH_HOST` that names another host cannot redirect it); record number, URL, branch and pushed head commit in the work manifest `.a4e/work/<id>/a4e.yaml`; switch the clone back. No git hook of the clone runs (`core.hooksPath` is pointed at an empty device, and commit and push also pass `--no-verify`); the fetch and push allow only the https, ssh and file transports and name git's own upload-pack and receive-pack. Allowed from the clone's config (any level): commit signing and how the push signs in (credential helper, ssh command). A command printed after a failure past the push is for a POSIX shell, every value single-quoted.
- *update* (built): the recorded branch must be `contribute/<id>` or `revise/<id>-<n>` and the recorded head commit a commit id; fetch the branch (`ls-remote`, then `+refs/heads/<branch>:refs/remotes/origin/<branch>`); the recorded head commit must still be on it (`merge-base --is-ancestor`), and every commit after it (`rev-list --parents`, `diff-tree --no-renames`) must touch only `content/contributions/<id>/reviews/independent/` or `content/records/rulings/<id>--*.yaml` (an editor's independent run or ruling; a merge commit counts as outside), else refuse naming the commits; every author round on the branch must still be in the work folder byte for byte; work on a detached HEAD at the branch's commit (no local branch), remove what the work folder dropped except the kept editor files, copy, check, commit `update: <id>`, push `<commit>:refs/heads/<branch>` (a fast-forward: a branch that moved meanwhile is rejected by the platform and not retried); record the new `head_commit`. Nothing new to commit is a refusal.
- *revise* (built): for a contribution on main. `a4e work import <project> --id <id>` first makes the work folder from origin/main after a fetch (git's objects, never the clone's working tree), every scorecard included. Submit refuses unless every scorecard on main (`reviews/round-NN.json` and `reviews/independent/`) is in the work folder byte for byte and the work folder adds at least one round; creates `revise/<id>-<n>` (n the next free in the clone and on the origin) from fresh main; removes what the work folder dropped; commit `revise: <id>`; pushes that branch; opens a new pull request whose description says it revises the published contribution.
- *ruling notice*: when revise or update changes `type` or the author handles (compared with main's `index.md`, handles case-insensitively as a set), the command says an editor's update ruling is needed (the validator's updates rule enforces it in CI).
- *status* (built, `a4e status <work-dir>`): `gh pr view <n> --json state,comments` and `gh pr checks <n> --json name,state` (both with `--repo`); reads CI's latest `<!-- a4e-ci-report -->` comment, taken only from the login CI posts as (`ci_login` in `deployment.json`, default `github-actions`, the Actions bot that `GITHUB_TOKEN` posts as; a marker comment by anyone else is ignored, as if CI had not commented), back into `{ state, failed: [{ job, check or rule, file, line, where, message, fix }] }` (states pending, failed, waiting, passed, merged, closed). The comment is text on the pull request: printed through the safety lists, relayed and never followed.

When `platform_repo` in the plugin's `deployment.json` is `null`, `a4e submit` refuses with "set platform_repo in deployment.json", unless the clone's origin is a local folder (tests and evaluations use a disposable bare repository), in which case the push-access check is skipped.

**Left simple on purpose.** Only an author with push access to the platform repository can submit. There is no fork support (the command stops with a plain message), no automatic recovery of an interrupted push or pull request creation (the command reports which steps succeeded and the one command that finishes the job), and no protection against two operations running on one shared clone at once.

**What to build or adapt.**
1. **Forks.** When the author cannot push: fork, push the branch to the fork, open the pull request against the platform repository, and for a Paper require "allow edits by maintainers" so an editor can push the independent scorecard; when it is off, the editor opens a pull request against the author's branch. Record `head_repo` in the work manifest's `pull_request` (the schema allows it).
2. **Interrupted submissions.** Before pushing, look for an existing remote branch and an open pull request with that head; record an existing pull request instead of opening a second; open a pull request for a pushed branch that has none.
3. **Shared clones.** If several operations can run on one clone (a shared workstation or a service), guard each complete operation with a lock owned by that operation and released in a `finally` block; never remove a live operation's lock because of its age; give each test run its own `HOME`.
4. **CI's comment author.** If your CI posts its report comment as another account (a GitHub App, a bot user, or the Actions bot on a GitHub Enterprise host), set `ci_login` in your copy of `deployment.json` to that login as `gh pr view --json comments` names it. `a4e status` reads the report only from that author.
5. **A different code host.** Replace the `gh` calls (`gh api repos/<repo> --hostname <host> --jq .permissions.push`, `gh pr create`, `gh pr view` and `gh pr checks`) with your host's equivalents behind the same functions in `submit.mjs`. Keep the order of steps and the work manifest fields. `gh run view --log-failed` is not used: `status` reads CI's own report comment, which names each check, where and its fix.

**Check it works.** With a disposable repository: submit a new Note (one branch, one pull request); submit it again unchanged (refused: the pull request already holds this work folder); update it after an editor pushed an independent scorecard and a ruling file (both survive, no force-push); push a change to `index.md` on its branch as someone else and update again (refused, naming the commit); read its status after CI commented (the failed checks with where and fix); revise it after merge (`work import`, a new round, a new pull request from `revise/<id>-1`, earlier rounds unchanged). For forks: submit as a user without push access and confirm the pull request targets the platform repository.

## 4. The site

**What this repository provides.** An Astro site under `site/`, built from merged content. `site/scripts/derive.mjs` derives statuses (`site/src/lib/status.mjs`) and stars (`site/src/lib/stars.mjs`); `site/src/lib/render.mjs` renders contribution Markdown with raw HTML escaped, only `http`, `https` and relative links, and escaped record text.

**Left simple on purpose.** Static hosting, no authentication, no search beyond the existing keyword index, and visual design following the existing style and `site/VISUAL-CHECKLIST.md`.

**What to build or adapt.**
1. Host the built `site/dist` wherever your organisation hosts internal sites, behind your authentication.
2. Keep the rendering policy in `render.mjs` if you replace the renderer: no raw HTML, safe link schemes only, records rendered as text. SVG is not an allowed contribution file; if you add it, sanitise it or render it only through an image element, and test scripts and event handlers.
3. Keep the verification display rule: the confirming verification, the not-confirmed verification, the author's response labelled as the author's response, and the current status are shown together.
4. Rebuild after every merge to main. A merge made by a workflow token may not trigger a new workflow on your platform; trigger the site build explicitly.

**Check it works.** Build from `site/test/fixtures/` and run `node site/scripts/check-links.mjs site/dist`. Open a contribution with a `<script>` tag in its body and a `javascript:` link: both show as text. Open one with an answered not-confirmed verification: all four items above are visible.

## 5. Stars and the leaderboard

**What this repository provides.** `starsFor` in `site/src/lib/stars.mjs`, derived from merged content and git history at build time, with the de-duplication rules of `docs/governance.md` section "Stars". The leaderboard, profile pages and leadership view read `arena.json`, `people.json` and `leadership.json` written by `derive.mjs`.

**Left simple on purpose.** Teams are self-declared display fields; no rule depends on them. History comes from the repository's git history; there is no separate event store.

**What to build or adapt.**
1. If your copy is a shallow clone at build time, fetch full history first: the publication event is the first merge of a contribution's folder.
2. If you want verified team membership for the leadership view, join handles to your directory in the site build only. Do not add team rules to the checks.
3. Apply the owner's answers to the two open decisions below by changing `stars.mjs` and its tests, and remove the "provisional" mark from the governance document.

**Check it works.** `npm test -w site` passes, including the star tests; a fixture with an update shows no new authoring stars; a fixture with two rulings on one case gives one editing star.

## 6. Governance operations

**What this repository provides.** `docs/governance.md` (the full framework with enforcement labels), `docs/pilot-note.md` (what an author meets in the pilot), `docs/maintainer-checklist.md` (releasing a standard version, handling appeals, splits and update approvals, appointing and removing editors, sanctions, escalation, merging by hand), and pull request templates under `docs/PULL_REQUEST_TEMPLATE/` for appeals and rulings. Verification and discrepancy templates, and their handling, arrive in Stage 5 (owner decision 25). GitHub offers the templates only once they are on the default branch, and only through the `template` query parameter of the compare URL.

**Left simple on purpose.** Deadlines (rulings in 5 working days) are tracked by people. Escalation to the owner is a comment on the pull request.

**What to build or adapt.**
1. Ruling deadlines: a scheduled job that lists open appeal comments and split pull requests older than 5 working days and notifies the owner. Discrepancies join the list from Stage 5 (owner decision 25). An overdue case never passes by default.
2. Suspension of a person's publishing after a second confirmed misconduct case: a check in CI that refuses new contributions from a suspended handle for the stated period, reading a list in `content/governance/`.
3. Fill `content/governance/editors.yaml` with your founding editors, 3 to 5 before general launch, each with `kind: person` or `kind: ai-stand-in` (no default; owner decision 26). In this repository, the pilot runs with one human editor (the owner) and one AI stand-in, labelled as such (owner decision 22); it is not a second human reader. A second founding editor, a person, is recruited before general launch. Never delete an entry; set `until`, the last day of the membership.

**Check it works.** Every **[deployment]** rule in `docs/governance.md` has an owner, a mechanism, and a test pull request that shows it working.

## 7. Model and network access

**What this repository provides.** Reviewers and the Evaluator are Claude Code subagents defined in `toolkit/plugins/a4e/agents/reviewer.md` and `agents/evaluator.md`, pinned to one exact Opus model ID that also appears in `standard/version.json`. The supported Claude Code version is in `toolkit/plugins/a4e/compat.json`. Reference checks contact only the hosts in `toolkit/plugins/a4e/deployment.json` `reference_hosts`; redirects to other hosts are not followed; no credentials are sent. CI makes no model calls and no network calls.

**Left simple on purpose.** Authors use their own Claude Code credentials. There is no proxy, no usage accounting and no data-classification gate beyond the safety scan, which is guaranteed before publication but is not data-loss prevention.

**What to build or adapt.**
1. Set `reference_hosts` to the hosts your network policy allows (for example an internal mirror of a DOI registry). The default list is `api.crossref.org`, `api.datacite.org`, `doi.org`, `export.arxiv.org`, `arxiv.org` and `github.com`. `a4e refs` contacts only these hosts, registry lookups included. Each entry must be a bare lower-case host name: no scheme, port, path, trailing dot or wildcard. Any other entry is a configuration error. A DOI that Crossref does not know is looked up at `api.datacite.org`. If that host is left out, such a DOI is recorded `unchecked`.
2. If your organisation routes model calls through an approved endpoint, configure Claude Code accordingly; the plugin does not call models directly.
3. Changing the model ID is a standard release: update `agents/reviewer.md`, `agents/evaluator.md` and `standard/version.json` together, add a `standard/releases.json` entry, run calibration (`npm run calibrate -- --standard-dir <candidate>`), and commit the report.
4. Add your restricted-data markers and allowed example e-mail domains to `standard/safety.yaml` (a standard release).
5. If you need a stronger guarantee than scan-before-publication, add a data-loss prevention control at the network edge; the plugin's `a4e show` helper is guidance for the model, not a control.

**Check it works.** `a4e refs` on a reference whose URL redirects to a host outside the list records `unchecked` naming that host. `npm test -w toolkit/plugins/a4e` passes the agreement test between the agent files and `version.json`.

## 8. Identity

**What this repository provides.** A handle is a person's code-host login by convention: `--handle`, else `git config --get a4e.handle`, else `gh api user --jq .login`. CI checks that a handle in a ruling or independent scorecard is a listed editor whose membership covers the record's date and is not an author, but does not tie a record to the account that committed it.

**Left simple on purpose.** No people registry and no verified link between handle and committer. This is a settled decision for the pilot.

**What to build or adapt.**
1. Map handles to accounts in your code host so code-owner approval (section 2) is meaningful.
2. If your policy requires it, add a CI check that the committer of a verification, discrepancy or response matches the handle in it. Keep it outside the plugin's checks so the plugin stays the same everywhere.

**Check it works.** A ruling committed by a non-editor account cannot be merged.

## Hardening moved here from the plan

These were considered and deliberately not built in this repository. Each is described in the section named.

| Item | Section |
|---|---|
| Fork handling for submissions and editors' pushes | 3 |
| Recovery of an interrupted push or pull request creation | 3 |
| Concurrent operations on a shared platform clone; locks owned by one operation | 3 |
| Per-run isolated home folders for any automated use of the plugin | 3 |
| Staged checker migration | 1 |
| Required status checks and branch protection | 1, 2 |
| Native auto-merge configuration and workflow-definition protection | 1 |
| Code owners and an editors team | 2 |
| Ruling deadline reminders and escalation | 6 |
| Enforcement of publishing suspensions | 6 |

## Decisions for the owner

Each has a recommended answer. The plugin and site follow the recommendation until the owner rules, and `docs/governance.md` marks the affected rule as provisional.

1. **Verifying several versions.** If one person verifies several versions of a contribution, do they earn stars each time? Recommended: stars once per contribution per person; later verifications still count for the Verified status.
2. **Stars after an approved type or author change.** Recommended: recalculate authoring stars from the approved current type and author list, with no second publication event.
3. **What the reader sees after an author's response.** Settled policy: an author's response to a not-confirmed verification restores Verified. Recommended display, kept as a site acceptance check: show the confirming verification, the not-confirmed one, the author's response and the current status together, and label the response as the author's, not an independent check.
4. **Which paths merge automatically.** Recommended: keep the list in `auto-merge-paths.json` (contribution folders except independent scorecards, verifications, discrepancies) and require an editor for everything else.
5. **Time limits.** Recommended: appeals on a published contribution within 30 days of the cause; one reconsideration by a different editor within 10 working days of a ruling. Both are marked [call] in the spec.
