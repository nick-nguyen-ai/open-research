# Disposition of the second independent review

Review: `2026-12-02-chatgpt-review-2.md` (findings N01 to N81, plus status of B and M findings). Plan: `../2026-12-02-a4e-plugin.md`. Spec: `../../specs/2026-12-02-a4e-plugin-design.md`. First disposition: `2026-12-02-disposition.md` (still in force except where this file changes it).

## Owner decisions made after the second review

| # | Decision |
|---|---|
| O6 | **Effort split.** Everything is still built. The plugin (Read, Implement, Write, Review, the verify path, Contribute, and the checks and formats they use) gets full depth, because it transfers completely to any deployment. Everything around it (CI, pull request handling, the site, the leaderboard) is built to an acceptable level: a simple version that works in this repository, with no hardening for rare cases, because a deploying organisation's infrastructure will differ. |
| O7 | **Minimum CI behaviour.** If every check passes, the pull request merges automatically. If any check fails, the merge is blocked and CI posts one detailed comment listing, for each failed check, what is wrong, where, and how to fix it. The comment is replaced on each push. |
| O8 | **Submission.** Contribute opens a real pull request in the simple case where the author can push to the platform repository. Forks, interrupted-push recovery and other rare cases are not built here. |
| O9 | **An instruction file for the deploying organisation's coding agent** (`docs/internal-integration.md`) covers the gap between the simple versions here and a real deployment: for each surrounding part, what exists, what was deliberately left simple, what to adapt, and how to check it. Open decisions that belong to those parts go there with a recommendation. |
| O10 | **No further document review rounds.** After this revision, Stage 1 is built. |
| O11 | **The governance framework is written in full now, even where the implementation here is simple.** The plan and `docs/governance.md` state the complete framework: every rule on types, evidence, review, rounds, rulings, appeals, discrepancies, verification, versions and updates, stars and their history, editors, misconduct and sanctions, calibration and release of a new standard, and the honest limits. Nothing a reviewer raised about governance is dropped for being hard to implement. Each rule is marked as **enforced here** (by a script check or a skill), **enforced by process** (a person follows it), or **for the deployment to enforce** (described fully, implemented by the deploying organisation's coding agent from the instruction file). The governance document is written in Stage 1, not Stage 3, and grows with each stage. |

## Designer's calls that follow from O6 [call]

| # | Call |
|---|---|
| D1 | **The plugin is self-contained.** The review configuration (checks, dimensions, reviewer prompt, version), the templates and the script checks ship inside the plugin, under `toolkit/plugins/a4e/standard/` and `toolkit/plugins/a4e/checks/`. The plugin no longer clones the platform repository or reads anything from its main branch to review a contribution. This removes the platform-clone machinery from the review path (and resolves N04). The plugin's version is the version of the standard; a scorecard records it. |
| D2 | **One implementation of the script checks, used in both places.** The checks live in the plugin as dependency-free Node modules, or are bundled into one committed file by a build script with a test that the bundle is current. The repository's `npm run validate` and CI call the same code. |
| D3 | **CI protects itself simply.** CI checks out main beside the pull request and runs main's copy of the plugin's checks against the pull request's content, so a pull request cannot edit the checker or the standard it is judged by. Nothing more elaborate. |
| D4 | **Skill behaviour is tested with Claude Code's built-in `claude plugin eval`** (confirmed present in version 2.1.331, with a with-and-without-plugin mode). The custom evaluation harness is dropped. Kept as our own code: unit tests (`node --test`), the reviewer calibration scripts, and a small manual protocol for author-time measurement. Multi-turn cases that the built-in command cannot express are run by hand from a written script and recorded. |
| D5 | **The Contribute skill needs only a local clone of the platform repository** whose path is given once (`a4e config set platform <path>` or asked on first use). No lock files, worktrees or freshness rules. |

## Stage 1 blockers (N01 to N10): all accepted, fix now

| ID | Resolution |
|---|---|
| N01 | The session file stores everything `finish` needs: the file manifest, the fingerprint, the standard's version, prompt hash and model id, the applicable checks, role and handle. `finish` uses those frozen values. A test finishes a session from a separate process. |
| N02 | Every task that creates a rule also registers it in the runner and has one test through `runValidation`. The safety rule replaces the secrets rule's registration. |
| N03 | From the task that introduces the standard onward, validating a contribution requires it; a missing standard is a clear configuration error with exit code 2. Earlier fixtures are updated in that task. |
| N04 | Resolved by D1: there is no platform clone on the review path. |
| N05 | The numbers rule covers a table claim by reading the numeric cells of its validated table file. A test validates a contribution whose only claim is a table. |
| N06 | The Stage 1 evaluation case becomes: the author asks for a Technical report; Write explains the disagreement and stops because that type is not yet available. The original case moves to Stage 3. |
| N07 | The seeded problem becomes a `not-found` reference. |
| N08 | Submission order: create the branch from fresh main, then copy, check, stage, commit, push, open the pull request. |
| N09 | A text artifact must have a non-blank line; an image artifact must be a non-empty file whose header matches its type. Whether it is meaningful is the reviewer's check. |
| N10 | Stage 1 includes a site fixture with one real-format Note and the minimum site changes to render its title, authors, body and links safely (no raw HTML, safe link schemes). The full site work stays in Stage 5. |

## Stage 1 scope reduction (review section 4.2): accepted

Stage 1 keeps the publication standard for a Note and drops operational breadth:

- Provenance audit only for upstream files Stage 1 actually uses; each later file is audited just before its first use (N80).
- Run records: after-the-fact recording only. Live run capture, dirty-tree patches and environment capture move to Stage 3.
- Claims: observation, citation and simple numeric claims. CSV pointers and table claims stay only if the first Note needs them; otherwise they are rejected with a clear "not supported yet" message and built in Stage 3.
- Numbers rule: a bounded first version with documented exemptions.
- References: DOI and arXiv resolution with resolved, not-found, inaccessible and unchecked. Title and year matching uses three outcomes (N39): equivalent, definite mismatch (fails), uncertain (a notice for the reviewer).
- Review sessions: durable prepare and finish with a frozen snapshot. No cross-machine diffs.
- Skill evaluation: three or four representative cases per skill before the first real Note; the fuller sets follow it.
- No platform clone management (D1, D5).

## Later-stage blockers (N11 to N25): all accepted, applied to their tasks now as targeted edits

| ID | Resolution |
|---|---|
| N11, N15 | The Evaluator has its own aggregation: the type's applicable checks and dimension minimums with exactly one reviewer. It never calls the publication combining function with a reviewer count. Built before any Technical report writing is evaluated. |
| N12 | `a4e run` and `a4e record` require `--work-dir`. |
| N13 | A run-input schema with an explicit mapping to the run record; `experiment_plan` (path and hash) is a top-level run-record field. |
| N14 | A tutorial is run top to bottom through one recorded script, giving one run record whose outputs cover every shown output. |
| N16 | Calibration defects are assigned to the layer that should catch them: an absent baseline is a script defect; a baseline measured on different data is a reviewer defect. |
| N17 | The calibration runner calls library functions with explicit arguments; any command it exposes takes them as flags. |
| N18 | A calibration run copies the candidate standard into its run folder and records its hash. |
| N19 | Contribute has three operations: new contribution, update an open pull request, and revise a published contribution (branch from main, keep the review history, new round, new pull request). |
| N20 | The ruling schema has two forms: bound to a scorecard, and contribution-level for misconduct. |
| N21 | The Technical report's work folder is initialised once and resumed. |
| N22 | Survey evidence checks (schemas, count arithmetic, source identities) run before drafting; the Flow and Evidence-table checks run on the draft. |
| N23 | The count check includes `duplicates_removed`. |
| N24 | The fallback path for the platform Paper is written out in full, or the piece stops. |
| N25 | Verification files are named `<id>--<handle>--<n>.yaml` and are never overwritten. |

## Major and minor findings

Accepted and applied where they concern the plugin: N27, N28, N29, N30, N32 (every task that changes the standard bumps its version), N33 (table cells matched by row and column identity where the table is generated; otherwise assigned to the reviewer), N34, N35, N36 (one hashing function everywhere), N37 (named lock files allowed), N38 (a Note may state why no tool version applies), N39, N40 (an important external claim carries a short attributable excerpt or locator; otherwise the reviewer reports insufficient evidence), N41 (no redirects outside the allowed hosts), N42 (the scan runs through a local helper before a file's content is quoted or sent on; documented as scan-before-publication, not a guarantee about what the model has read), N43 (every submitted file is scanned, including scorecards; the work manifest is never submitted), N46 to N55, N56 to N62, N63 to N65, N67 to N70, N76 to N81.

Accepted at the acceptable level only (a simple version here, the rest in the instruction file): N26 (CI rejects changes to scorecards already on main), N31, N66 (an update refuses when the remote branch has changes the local folder lacks), N71, N72 and N73 (see open decisions), N74 (SVG is removed from the allowed file types for now), N75 (a one-page pilot governance note ships in Stage 1).

Moved to the instruction file as hardening for a real deployment, not built here: fork handling, interrupted-push recovery, concurrent operations on shared clones (N44, N45), staged checker migration, required-status and branch-protection setup, auto-merge configuration details beyond O7.

## Open decisions recorded in the instruction file, with a recommendation

- **Verifying several versions:** recommend stars once per contribution per person; later verifications still count for status.
- **Stars after an approved type or author change:** recommend recalculating from the approved current type and author list, with no second publication event.
- **Review's section 12 concern:** the site shows the confirming verification, the not-confirmed one, the author's response and the current status together. Kept as a site acceptance check.
