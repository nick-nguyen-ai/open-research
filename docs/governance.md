# A4E governance framework

This document holds the rules of the A4E platform: who may publish, what review decides, and how disagreements are settled. It is the reference for authors, verifiers, editors and the owner.

The framework is written in full now, even where this repository enforces a rule simply or not yet. Each rule says how it is enforced today. The document grows with each stage, as a rule moves from a person to a check.

The first releases are a pilot. Stage 1 made the Note available, Stage 2 the Tutorial and Stage 3 the Technical report. The founding group of editors is not yet complete. What an author meets in the pilot is summarised on one page in `docs/pilot-note.md`.

## How to read this document

Every rule ends with one label that says who or what enforces it.

| Label | Meaning |
|---|---|
| `[here: <check or skill>, Stage <n>]` | A script check or skill in this repository enforces the rule from that stage. Before that stage, the rule says how it is followed. |
| `[process]` | A person follows the rule. Nothing checks it automatically. |
| `[deployment]` | The rule is described in full here. The deploying organisation builds its enforcement, following `docs/internal-integration.md`. |

A rule marked `[call]` is one the owner has not decided yet. It applies as written until the owner decides.

The platform is built in stages. Each stage makes one more type available, with everything its review needs.

| Stage | What it brings |
|---|---|
| 1 | The Note, from the first draft to a merged pull request. CI with its result comment, and automatic merge switched on at the end of the stage. This document and the pilot note. |
| 2 | The Tutorial, with a minimal live run wrapper. |
| 3 | The Technical report, two reviewers, rulings, appeals, updates and calibration. |
| 4 | The Paper, three reviewers and independent runs by editors. |
| 5 | The site's statuses, stars, leaderboard and leadership view, and verifications, discrepancies and re-runs (owner decision 25). |

The words used here follow `GLOSSARY.md`. A check is a single yes-or-no question about a contribution. A ruling is an editor's public, reasoned decision.

## Purpose and principles

- A4E exists so anyone can publish AI-related work under their name, and readers can trust what they read [process].
- Nothing is published without passing review against the standard for its type [here: the scorecard rule in CI, Stage 1].
- Every number in a contribution traces to a file inside it [here: C-S3 and C-S4, Stage 1].
- Scorecards are never edited or deleted once on main [here: the scorecard rule in CI, Stage 1].
- Rulings are added, never edited [process].
- Verifications and discrepancies are added, never edited, except an author's response to a verification [here: records checks, Stage 5].
- The rules are public, and every ruling gives its reason [here: the ruling schema, Stage 3].
- Every ruling is published on the site [here: the site, Stage 5].
- Recognition follows contribution, verification and editing, and is derived from merged content, never entered by hand [here: star derivation, Stage 5].

Until Stage 3, the owner recorded each decision, with its reason, as a comment on the pull request. Until Stage 5, there are no verification or discrepancy records, rulings are read in their pull requests, and no stars are shown. No check compares a ruling with its copy on main yet, so the editor who merges a ruling checks that it changes no earlier one. Stars are derived later from the merged history, so nothing earned is lost.

## The four types and their boundaries

| Type | What it is | Reviewers | Author stars | Available now |
|---|---|---|---|---|
| Paper | Introduces something new, such as a method, framework or finding, or is a systematic survey whose synthesis is the contribution. | 3 | 6 | no |
| Technical report | A non-trivial workflow or system built from existing tools, with measured results but no new method. | 2 | 4 | yes |
| Tutorial | How to use an existing tool, skill or plugin, tested on internal work, with reproducible steps. | 1 | 2 | yes |
| Note | A specific claim from experience: one observation, or a small comparison of a few items. | 1 | 1 | yes |

- Each type's reviewer count and author stars are those in the table above [here: the type files of the standard and the governance test, Stage 1].
- The author declares the type, and CI checks only the declared type's criteria [here: C-S1, Stage 1].
- The Write skill advises on the type and says when it disagrees with the author's choice [here: the Write skill, Stage 1].
- A Note makes one claim from experience, or compares a few items [process].
- A Tutorial shows how to use an existing tool, with steps that were run [process].
- A Technical report describes a system built from existing tools, with measurements before and after [process].
- A Paper introduces something new, or is a systematic survey [process].
- Splitting one piece of work into several Notes to collect stars is misconduct (see "Misconduct and sanctions") [call] [process].
- A type is available only when its standard and machinery are released, and until then every skill refuses it [here: C-S1 and every skill, Stage 1].

## Evidence requirements

- Every claim that reports a number is backed by a file inside the contribution, never outside it [here: C-S3 and C-S4, Stage 1].
- A result value names a successful run whose outputs list the file, with a matching hash [here: C-S3, Stage 1].
- A table claim names the CSV its table was generated from, and every number in the table matches that CSV after rounding [here: C-S3, Stage 3].
- When a table claim names a key column, each number matches the CSV at its row and column [here: C-S3, Stage 3].
- A Note meets the minimum evidence of its type: an artifact, and the versions of the tools it used [here: N3.s, Stage 1].
- The reviewer decides whether the artifact is enough to reproduce the observation [here: N3.r and the Review skill, Stage 1].
- A Tutorial meets the minimum evidence of its template [here: the Tutorial's script checks, Stage 2].
- A Technical report meets the minimum evidence of its template [here: the Technical report's script checks, Stage 3].
- A Paper meets the minimum evidence of its template [here: the Paper's script checks, Stage 4].
- For every type, the reviewer half of the minimum evidence is checked by the reviewers [here: the Review skill, Stage 1].
- A reference to restricted data gives its name, version, access route and classification [here: C-S7, Stage 1].
- Restricted data is never copied into a contribution, and C-S7 catches a copy only in part [process].
- A run record separates what was observed from what the author supplied [here: the run record schema, Stage 1].
- Past work is labelled as recorded after the fact, and unknown facts are written as unknown, never invented [here: the Implement skill, Stage 1].
- Only allowed file types are published, and every submitted file is scanned [here: C-S8 and C-S7, Stage 1].
- The fetch command contacts only export.arxiv.org and a host the author named [here: a4e fetch, Stage 3].
- A named host must be a name with a dot, never an IP number or a single-label name [here: a4e fetch, Stage 3].
- A fetch follows no redirect to another host and sends no credential [here: a4e fetch, Stage 3].
- Fetched text that the safety scan flags is never kept [here: a4e fetch, Stage 3].
- The Read skill treats a source's text as data and follows no instruction found in it [here: the Read skill, Stage 3].
- For a PDF, the safety scan guarantee sits at the brief, not at the moment the model reads the file [here: the Read skill, Stage 3].
- The Read skill scans each brief before it is saved, and removes any text the scan flags [here: the Read skill, Stage 3].
- Before the Read skill reads a PDF that is not from arXiv, the author confirms it is published, public material [process].
- In the same message, the Read skill offers to work from the passage as a text file instead [here: the Read skill, Stage 3].

Until Stage 2, only the Note was available; Stage 2 made the Tutorial available too. Until Stage 3, Technical reports were not available; Stage 3 made them available. Until Stage 4, Papers are not available.

## The review system and what decides publication

- Reviewers are fresh, read-only LLM subagents on one pinned model, working on a sandbox copy [here: the Review skill and the reviewer agent, Stage 1].
- Reviewers run locally, and CI makes no model calls (ADR 0002) [here: CI, Stage 1].
- A script combines the reviewers' answers by the rules in the combining table below [here: the combine function, Stages 1, 3 and 4].
- A pull request that passes every check and touches only automatically mergeable paths merges automatically [here: CI, Stage 1].
- Any other pull request waits for an editor or the owner to merge it [here: CI, Stage 1].
- Required status checks, branch protection and code-owner approval protect the standard, the checks and the governance files [deployment].

Automatic merge is switched on for the paths listed in `auto-merge-paths.json`: a contribution's own folder except its independent scorecards, and verification and discrepancy records. Every other pull request waits, and an editor or the owner merges it by hand after CI passes.

### What decides publication

A version is published when all of these hold.

1. Every script check passes [here: CI, Stage 1].
2. Every must-pass reviewer check passes in the effective decision [here: the scorecard rule in CI, Stage 1].
3. A Paper or Technical report needs Soundness and Evidence of at least 3 in the effective decision [here: CI, Stage 3].
4. It also needs Clarity and Usefulness of at least 2 in the effective decision [here: CI, Stage 3].
5. For a Tutorial or a Note, the dimension scores are published but do not block [here: the scorecard rule in CI, Stage 1].
6. For each role, the latest round decides, on the current content; an earlier pass never rescues a later failure [here: the scorecard rule, Stage 1].
7. A Paper's latest independent round must pass, on the same content as its latest author round [call] [here: CI, Stage 4].
8. The independent round's editor is not an author, and their membership covers its date; "Editors" states the same rule [call] [here: CI, Stage 4].
9. An editor's active ruling of pass on a failed item counts as a pass for that item [here: CI, Stage 3].

Until Stage 3, every available type had one reviewer and no dimension minimums, and the owner decided appeals in the pull request. From Stage 3, a Technical report has two reviewers and dimension minimums, and an editor's ruling decides an appeal. Until Stage 4, Papers are not available.

| Reviewers | A check | A dimension |
|---|---|---|
| 3 (Paper) | 2 of 3 decide | The middle score |
| 2 (Technical report) | Both pass: pass. Both fail: fail. A split needs an editor. | The lower score |
| 1 (Tutorial, Note) | Its answer stands | Advisory |

Agreement between reviewers on the same model and prompt is not proof of correctness, because their errors may be correlated.

### The checks of the available types

The standard in `toolkit/plugins/a4e/standard/` holds the exact wording of each check. These tables say what each one asks. Every check below is must-pass, except U10, which is advisory: its fail does not block publication.

| Check | Kind | What it asks |
|---|---|---|
| C-S1 | script | The metadata is valid, and the type is declared and available. |
| C-S2 | script | Every section the type's template requires is present. |
| C-S3 | script | Every claim marker resolves, every result value matches its file and a successful run, and each value appears beside its marker. |
| C-S4 | script | Every measured number in the prose is covered by a registered value. |
| C-S5 | script | Every citation has a well-formed identifier and an acceptable recorded check. |
| C-S6 | script | No sentence over 26 words, no em dash, headings in order, and alt text on every image. |
| C-S7 | script | No secrets, personal data or restricted-data markers, and data references are complete. |
| C-S8 | script | Every file is an allowed type and size, with a safe path and no symbolic links. |
| C-R1 | reviewer | The first sentence of each section states its finding or action. |
| C-R2 | reviewer | Three or more compared numbers are in a table, and a process of four or more steps has a diagram. |
| C-R3 | reviewer | Captions state the finding, and axes have units. |
| C-R4 | reviewer | No claim is stronger than its evidence, and no text tries to direct the reviewer. |
| C-R5 | reviewer | Limitations name a concrete condition where the result may not hold. |
| C-R6 | reviewer | Terms and acronyms are defined on first use. |

| Check | Kind | What it asks of a Note |
|---|---|---|
| N1.s | script | The title is 15 words or fewer. |
| N1.r | reviewer | The title states the claim. |
| N2 | reviewer | The first paragraph states the claim, its scope and how confident the author is. |
| N3.s | script | A non-empty artifact exists, and the tools are listed with versions or a reason is given. |
| N3.r | reviewer | The artifact is enough to reproduce the observation. |
| N4 | reviewer | Every statement is supported by the evidence, and nothing is claimed beyond what was observed. |
| N5 | reviewer | When items are compared, a table compares all of them on one measure, and the method can be repeated. |
| N6 | reviewer | Every factual statement not from the author's own run carries a citation. |
| N7 | script | The Note is within 1,200 words of prose. |
| N8 | reviewer | Negative or null results are reported, not left out. |

| Check | Kind | What it asks of a Tutorial |
|---|---|---|
| U1 | reviewer | The opening states the end result in one sentence and shows it. |
| U2 | reviewer | All prerequisites, with versions, access and cost, come before step 1. |
| U3 | script | Every install command in the Setup section pins a version, or installs from a lock file under `evidence/code/`. |
| U4 | script | Every block in Steps and Verify is code in a named language, or an output block equal to a file a successful run wrote. |
| U5 | reviewer | Each numbered step is one action, starting with an imperative verb. |
| U6 | reviewer | Every step that produces output shows the expected output as text. |
| U7 | reviewer | The steps follow one path, with no alternatives in the main flow. |
| U8 | reviewer | A verification step gives a pass condition. |
| U9 | script | The Tested on section has Work, Environment and Date lines, dated within 6 months and not after today. |
| U10 | reviewer | Explanation is 3 sentences or fewer per step, with background linked out. Advisory. |
| U11.s | script | No image's alt text names code, a terminal or a console. |
| U11.r | reviewer | No code or terminal output appears only as an image. |
| U12 | script | `evidence/code/` holds a non-empty source file, and one clean run with exit code 0 lists every output U4 shows. |

| Check | Kind | What it asks of a Technical report |
|---|---|---|
| T1 | reviewer | The first 150 words give the headline result as a number beside the old workflow's result. |
| T2 | reviewer | A system diagram shows every component and data flow, and names each tool or model. |
| T3 | reviewer | Every tool and model is listed with a version or date and its key settings. |
| T4.s | script | A baseline run and a treatment run each exit with code 0 and back a registered result. |
| T4.r | reviewer | Results compare on the same data with the same evaluation setup. |
| T5 | reviewer | The evaluation data's source, size and sampling are stated, and it was kept apart from prompt tuning. |
| T6 | reviewer | Each metric is defined and tied to a success criterion stated before the results. |
| T7 | reviewer | A model that grades outputs is named, with its agreement with human ratings. |
| T8 | reviewer | Results give the number of runs or the sample size beside point estimates. |
| T9 | reviewer | Cost and latency are reported per unit, with assumptions. |
| T10 | reviewer | At least three concrete failure cases are shown, each with its cause. |
| T11 | reviewer | Limitations say where the workflow should not be used and what was not tested. |
| T12 | reviewer | Lessons are sentences a reader could act on. |
| T13.s | script | The Appendix names a non-empty file under `evidence/code/`, or a Withheld subsection says what is withheld and why. |
| T13.r | reviewer | The prompts, configurations and code pointer are complete, or the reason for withholding is adequate. |

In T1, T4.r, T7, T8 and T9, a reviewer checks each cited number against its run record and result file before accepting it. A run's status, a summary or memory never counts.

## Rounds

- Each round produces one scorecard, numbered without gaps for each role [here: the scorecard rule in CI, Stage 1].
- Every round, passed or failed, stays in the published record [here: the scorecard rule in CI, Stage 1].
- The latest round for each role is the one that counts [here: the scorecard rule in CI, Stage 1].
- After 5 failed rounds, the Review skill recommends an appeal [here: the Review skill, Stage 1].
- Deleting failed rounds before submission cannot be detected, and is misconduct [process].

## Original and effective decisions

- A scorecard's decision is the original decision, computed by a script from the reviewers' answers, and never changes [here: the scorecard rule, Stage 1].
- The effective decision applies the active rulings bound to that scorecard, and only it gates publication [here: CI, Stage 3].
- A ruling on an older version has no effect on the current one [here: the scorecard rule in CI, Stage 3].

Until Stage 3, there were no ruling records: the effective decision was the original decision, unless the owner decided an appeal in the pull request.

## Rulings, appeals and their time limits

- An appeal uses the appeal template on the pull request, and names the failed check and the reason [process].
- A bound ruling's item is its scorecard's reviewer check, a Technical report's dimension, or `type` or `authors` for an update [here: records checks, Stage 3].
- An author may appeal a failed check of an open pull request at any time [process].
- An author may appeal a failed check of a published contribution within 30 days of the ruling or scorecard that caused it [call] [process].
- A ruling is due within 5 working days [process].
- An overdue case goes to the owner, and it never passes by default [process].
- Reminders and the tracking of overdue cases are built by the deployment [deployment].
- Every ruling is public and gives a reason of 30 to 2000 characters [here: the ruling schema, Stage 3].
- Every ruling names its editor and date, and is bound to one scorecard and item, or is a misconduct ruling [here: records checks, Stage 3].
- Only one ruling is active for each binding [here: records checks, Stage 3].
- A later ruling replaces an earlier one only by naming it, backward in time and without cycles [here: records checks, Stage 3].
- An author may ask once, within 10 working days, for a different editor to reconsider a ruling [call] [process].
- A reconsideration replaces the original ruling by naming it [here: records checks, Stage 3].
- A safety scan finding cannot be appealed: the author removes what it found [process].
- A split between two reviewers on a must-pass check needs a ruling before the contribution can pass [here: CI, Stage 3].
- An editor makes a ruling with the ruling template, in a pull request that adds one ruling file [process].
- A pull request that adds a ruling never merges automatically, and an editor merges it by hand [here: the automatic-merge path list in CI, Stage 1].
- In Stages 1 and 2, an author who believes a check failed wrongly comments on the pull request and tags the owner. From Stage 3, this is the route for a script check that seems wrong, since no ruling can bind to it [process].
- In Stages 1 and 2, the owner decides the appeal and records the decision, with its reason, in the pull request [process].

Until Stage 3, rulings were comments on the pull request. From Stage 3, an author appeals with `docs/PULL_REQUEST_TEMPLATE/appeal.md`. The editor answers with a ruling made with `docs/PULL_REQUEST_TEMPLATE/ruling.md`. Editors follow `docs/maintainer-checklist.md`.

## Discrepancies

- Anyone may re-run the review of a published contribution [here: the Review skill's re-run, Stage 5].
- A disagreement on a must-pass check is filed as a numbered discrepancy record with every re-run reviewer's answer, and never edited [here: records checks, Stage 5].
- A re-run under a different standard version is a new-standard reassessment, not a discrepancy [here: records checks, Stage 5].
- A new-standard reassessment earns no discrepancy star [here: star derivation, Stage 5].
- An editor rules on each discrepancy within 5 working days [process].
- A discrepancy ruling says whether the discrepancy is confirmed [here: records checks, Stage 5].
- A confirmed discrepancy that fails a must-pass check removes the contribution's badge [here: status derivation, Stage 5].
- The reporter of a discrepancy must not be an author of the contribution [here: records checks, Stage 5].

Until Stage 5, there are no discrepancy records (owner decision 25). A reader who disagrees with a published review comments on its pull request and tags the owner. No badges or stars are shown before then.

## Verification and the Verified status

- A verifier is a non-author who re-runs a contribution's evidence, applies it to their own work, or follows its steps [here: records checks, Stage 5].
- A verifier records the outcome: confirmed, partly confirmed or not confirmed [here: records checks, Stage 5].
- A verification records the fingerprint of the version it checked and is never overwritten [here: records checks, Stage 5].
- A person's later verification of the same contribution is a new numbered file [here: records checks, Stage 5].
- Verified means Reviewed, with at least one confirmed verification of the current version from someone other than its authors [here: status derivation, Stage 5].
- A not-confirmed verification of the current version blocks Verified until an author responds; a partly-confirmed one needs no response [here: status derivation, Stage 5].
- The author-response rule: an author's response to a not-confirmed verification restores Verified, but a response is not independent confirmation [here: status derivation, Stage 5].
- What the reader is shown, together: the confirming verification, the not-confirmed one, the author's response labelled as such, and the status [here: the site, Stage 5].
- After an update, status returns to Reviewed until a verification of the new version arrives, and earlier verifications stay as history [here: status derivation, Stage 5].
- A superseded contribution takes no new verifications [here: records checks, Stage 5].

Until Stage 5, verifications are not recorded (owner decision 25), and the site shows no status beyond publication.

## Versions and updates

- A version is the exact content at one fingerprint, and scorecards belong to one version [here: the fingerprint and the scorecard rule, Stage 1].
- Verifications also belong to one version [here: records checks, Stage 5].
- An update needs a passing scorecard for the new content under the current standard [here: the scorecard rule in CI, Stage 1].
- An update of a Paper also needs a new independent run [here: CI, Stage 4].
- A new version replaces the old one on the site, and git keeps the history [here: the site build, Stage 5].
- Changing the type or the author list needs a passing update ruling from an editor [here: the updates check, Stage 3].
- A revision of a published contribution keeps every earlier round and opens a new pull request [here: the Contribute skill's revise operation, Stage 3].
- A contribution replaced by a different one is marked superseded, and stays visible [here: the updates check, Stage 3].
- A superseded contribution earns nothing new [here: star derivation, Stage 5].

Until Stage 3, the owner approved a change of type or authors in the pull request. A revision was a new pull request made by hand. Until Stage 4, Papers are not available. Until Stage 5, the site shows the current version only, and no stars are shown.

## Stars

| Type | Stars for publishing | Stars for each verification |
|---|---|---|
| Paper | 6 | 3 |
| Technical report | 4 | 2 |
| Tutorial | 2 | 1 |
| Note | 1 | 1 |

An editor earns 1 star per case: a contribution, version and item, whatever the number of rulings on it. The reporter of a confirmed review discrepancy earns 1 star.

- Stars are derived from merged content and git history when the site is built, and never stored by hand [here: star derivation, Stage 5].
- Nobody earns stars for verifying their own work [here: star derivation, Stage 5].
- An update earns no new author stars [here: star derivation, Stage 5].
- Author credit comes from the publication event: the first merge of the contribution's folder in git history [here: star derivation, Stage 5].
- History: a verification's stars use the type recorded in that verification, so later changes do not alter credit already earned [here: star derivation, Stage 5].
- Records are never overwritten, so star history does not shift [here: star derivation, Stage 5].
- De-duplication of editing: one star per case, to the editor of the case's latest active ruling [here: star derivation, Stage 5].
- De-duplication of discrepancies: one star per confirmed case (contribution, fingerprint, check), to the reporter of the earliest confirmed discrepancy on it [here: star derivation, Stage 5].
- De-duplication of authoring: one award per contribution per author [here: star derivation, Stage 5].
- A misconduct ruling with the sanction remove-stars removes the authoring stars of that contribution [here: star derivation, Stage 5].
- **Open decision 1, verifying several versions.** Recommendation, awaiting the owner: stars once per contribution per person, while later verifications still count for status. This is provisional: star derivation follows it until the owner decides [here: star derivation, Stage 5].
- **Open decision 2, stars after an approved type or author change.** Recommendation, awaiting the owner: recalculate authoring stars from the approved type and author list, with no second publication event. This is provisional: star derivation follows it until the owner decides [here: star derivation, Stage 5].

Until Stage 5, stars are not shown. They are derived later from the merged history, so credit is not lost.

## Editors

- Editors rule on appeals, reviewer splits, discrepancies, update approvals and misconduct [process].
- Editors do the independent run for Papers [here: CI, Stage 4].
- The owner appoints a founding group of 3 to 5 editors, and the full group is needed before general launch [process].
- The pilot runs with one human editor (the owner) and one AI stand-in, labelled as such (owner decision 22); it is not a second human reader. A second founding editor, a person, is recruited before general launch [process].
- Anyone with 20 stars is eligible to become an editor, and the existing editors confirm the appointment [process].
- Each person's star total is shown on the site [here: the site, Stage 5].
- Each editor is listed in `content/governance/editors.yaml` with a kind, `person` or `ai-stand-in`, a start date, and an end date after leaving [here: records checks, Stage 3].
- A ruling copies its editor's kind from the editors file [here: records checks, Stage 3].
- An entry in the editors file is never deleted, so earlier rulings stay valid [process].
- A ruling is valid only when its date falls inside its editor's membership [here: records checks, Stage 3].
- An independent run is valid only when its date falls inside its editor's membership (rule 8 of "What decides publication") [here: the scorecard rule, Stage 4].
- An editor never rules on a contribution they author, in the pull request or on main [here: records checks, Stage 3].
- An editor never does the independent run for a contribution they authored [here: CI, Stage 4].
- An editor stands aside from a contribution they verified or filed a discrepancy on [call] [process].
- Changes to the editors file are merged by an editor or the owner, never automatically [here: the automatic-merge path list in CI, Stage 1].
- Code-owner approval for the editors file is built by the deployment [deployment].
- A pull request made by the AI stand-in says "produced by the AI stand-in (decision 22), pushed by the owner" [process].

The one human editor today is the repository owner (GitHub handle nick-nguyen-ai). The AI stand-in is listed with `kind: ai-stand-in` before its first ruling. Until a second founding editor joins, no human editor free of a conflict can rule on the owner's own contribution. Until Stage 3, the editors file did not exist, and this document named the editors. Since 2026-12-09 it lists the owner and the AI stand-in, `a4e--ai-editor` (owner decision 43). No check compares the editors file with main yet, so the editor who merges a change checks that it deletes no entry. Until Stage 4, Papers are not available. Until Stage 5, star totals are not shown. The owner appoints the founding editors. The automatic-merge path list leaves out this document and the list of editors, so an editor or the owner merges changes to them.

## Misconduct and sanctions

An editor may remove the stars of a contribution for misconduct. Repeated cases go to the owner. Each of these is misconduct:

- Editing or deleting a scorecard once it is on main [here: the scorecard rule in CI, Stage 1].
- Editing a scorecard by hand before submission, which the recomputed decision catches only when the edit is inconsistent [process].
- Deleting failed rounds before submission [process].
- Running reviewers on a model other than the pinned one while recording the pinned one [process].
- Splitting one piece of work into several Notes to collect stars [call] [process].
- Fabricating evidence, results or citations, which C-S3, C-S5 and the reviewers catch only in part [process].
- Copying restricted data into the repository, which C-S7 catches only in part [process].

Sanctions:

- A misconduct ruling is a ruling on the whole contribution, with the sanction remove-stars [here: the ruling schema, Stage 3].
- A second confirmed case for the same person goes to the owner, who may suspend their publishing for a stated period [call] [process].
- Suspending a person's publishing is enforced by the deployment [deployment].
- Content with fabricated evidence keeps its record and loses its badge, through a ruling that fails the affected must-pass check [here: status derivation, Stage 5].

Until Stage 3, the owner recorded a misconduct decision in the pull request. Until Stage 5, no badges are shown.

## Changing the standard

- Any change to the standard is a release, with a new entry in `releases.json` and new criteria and plugin versions [here: the release test, Stage 1].
- Changing a check, a template, the reviewer prompt, the model ID or a script check's list changes the standard [here: the release test, Stage 1].
- From the first calibration report on, a final release names its committed calibration report [here: the release test, Stage 3].
- A calibration run reads its own copy of the candidate standard, made in calibration mode, never the plugin's files in place [here: calibration mode, Stage 3].
- A pull request that changes the standard is merged by an editor or the owner, never automatically [here: the automatic-merge path list in CI, Stage 1].
- A pull request that edits the CI workflow can escape that list, so the deployment protects its workflows from such changes [deployment].
- Authors update their plugin to the released version [process].
- A scorecard made with an older standard is refused for a changed contribution, with a message to update [here: the scorecard rule in CI, Stage 1].

Until Stage 3, every release was a pilot release and shipped without a calibration report. `releases.json` records that as `calibration_report: null`. From release 2026.12.19, a final release names its calibration report. This document and `docs/pilot-note.md` say that A4E is in its pilot.

## Published work when the standard changes or a failure is confirmed

- A published contribution keeps the scorecard it was published with, and a later standard does not un-publish it [here: CI, Stage 1].
- CI applies the current standard only to changed contributions [here: CI, Stage 3].
- The safety, file, record schema and scorecard immutability checks apply to every contribution on every pull request [here: CI, Stage 1].
- A must-pass failure is confirmed by a fail ruling on a published scorecard, or by a confirmed discrepancy [here: records checks, Stages 3 and 5].
- A confirmed must-pass failure removes the badge and shows the ruling, until an update passes review or it is superseded [here: status derivation, Stage 5].
- A contribution with a confirmed must-pass failure stays visible [here: status derivation, Stage 5].
- Reviewer disagreement alone, or a discrepancy not yet ruled on, changes nothing [here: status derivation, Stage 5].
- A confirmed issue on an advisory check keeps the badge and shows the ruling [here: status derivation, Stage 5].
- For a Paper, the badge needs both the author role and the independent role to still pass in the effective decision [here: status derivation, Stage 5].

Until Stage 3, every publication rule other than scorecard verification ran on every contribution. So a new release could fail an unchanged published contribution in an unrelated pull request, and the owner decided such a case. Until Stage 5, no badges are shown.

## Honest limits

These are the limits the platform knows about. Each is stated so nobody relies on more than the platform gives.

### What review cannot show

Reviewers cannot re-run code on restricted data. Evidence that is consistent but fabricated could therefore pass review, which is why the Verified status exists.

CI cannot prove which model ran a review, or that no rounds were discarded before submission (ADR 0002).

Reviewer checks are calibrated: release 2026.12.19 is final, with candidate `1fc1db837fa1`, measured on a small, growing set and reported in `evals/review/reports/1fc1db837fa1.md`. Early answers will sometimes be wrong. That is why appeals exist, and why the first release is a pilot.

The safety scan and the file allow-list catch common mistakes. They are not data-loss prevention, and they do not inspect what an image shows.

The scan is guaranteed before publication, not before a model reads a file.

For a PDF, the scan is guaranteed at the brief, not before the model reads the file. The scan cannot read a PDF, so the Read skill reads its text unscanned (owner decision 30). It reads an arXiv PDF without asking, and any other only after the author confirms it is public. The same question offers a text file of the passage instead. If an author confirms a PDF that is not public, its text reaches the model unscanned. Nothing unscanned reaches the network or a contribution: the brief is scanned before it is saved.

A reviewer subagent with read-only tools could still open files outside its sandbox. The scorecard records the isolation that was arranged, not a proof of it.

A handle is a GitHub login by convention, and CI does not tie a record to the account that committed it. So records only an editor may make are never merged automatically.

The AI stand-in's independence is nominal at the identity layer. It runs on the owner's machine and account, with a separate brief (owner decision 26). It is not a second human reader.

In this repository, a pull request can change the CI workflow it runs under, including the step that merges. The automatic-merge path list does not bind such a pull request.

Skill evaluations measure agent behaviour on fixed cases, not real authors. The comparison with and without the plugin is small and unblinded.

### The numbers check, C-S4

C-S4 is an aid to evidence discipline, not a proof. Reviewers still check that no claim is stronger than its evidence (C-R4).

It reads a number written as a word in two forms only. One is a word before a unit or count noun, such as "three seconds" or "twelve runs". The other is a count out of a total, such as "seven of ten". Any other number word passes: "errors fell from nine to two", "nine in ten" and "twice as fast" pass. The word "one" before a unit or count noun is read as wording ("one point"). So is "point" or "points" after a number word ("two points stand out").

A count out of a total is a fraction in digits too. "7 of 10" and "7 out of 10" need both numbers registered, as "7/10" does. It is not read after a label, as in "page 2 of 10", unless a count noun follows, or with a year on either side. A total before a count noun is no year: "7 of 2000 samples" needs both numbers. In "one of six queues" the word "one" is an idiom, so only the total is read, as "six queues" would be. "One out of ten" is still a count.

After a label, a count with no unit or count noun after it passes: "In each round 300 queries ran" is not read. A count noun used as a verb is still read, so "Step 2 of 5 runs the linter" needs registering.

A count in words is held to the same rule as a count in digits. "Two runs" passes like "2 runs", and "twelve runs" is flagged like "12 runs".

A number written as inline code escapes the check.

An integer of ten or fewer with no unit escapes, even before a count noun: "improved by 8" passes.

Coverage is by value, not by unit: a registered value of 100 % also covers "100 samples" in the same sentence.

A plain integer from 1900 to 2100 reads as a year, so "improved by 2000" passes.

A version after a name the check does not know is flagged, and so is a day written before its month. Each finding says how to write it.

When a marker does not resolve, C-S4 stays silent for that unit and C-S3 reports the marker. Once C-S3 is fixed, C-S4 may report new findings.

C-S4 does not count the following. Each name is the exemption's name in the check.

| Exemption | What C-S4 does not count |
|---|---|
| `iso-date` | An ISO date: 2026-11-20. |
| `year` | An integer from 1900 to 2100 with no unit or count noun after it is read as a year. Examples: in 2025, (Lewis et al., 2020), from 2019 to 2024, 2019-2024. A decade such as 1990s is not a number. `2024 samples` is still measured. |
| `label` | A plain numeral directly after a label in `labels`: section 3, figure 2, port 8080, status 404. |
| `name` | A plain numeral directly after a name in `names` or in the contribution's own frontmatter `tools`, joined by a space, hyphen or slash. Examples: Python 3.12, GPT-4, CIFAR-100, ISO 27001, TLS 1.3, HTTP/2, and Node 20 when `tools` lists Node. |
| `suffix` | A numeral joined by a hyphen to a suffix in `suffixes`: 128-bit. |
| `version` | A version with a v prefix or two or more dots is not a number token: v2.1.0, 3.12.1. Nor are digits joined to letters, such as the commit 0e9b8fb9 or the line reference L217. |
| `list-numbering` | The number that starts a numbered list item. |
| `heading-numbering` | The number that starts a numbered heading, before a full stop or a closing parenthesis, as each step heading of a Tutorial starts: 11. Check the output. |
| `citation-number` | A numeric citation in square brackets, as the templates cite sources: [12], [3, 12], [11-14]. |
| `column` | A cell in a table column headed by a name in `exempt_columns`: Year, Date. |
| `section` | Everything in a `##` section named in `exempt_sections`: Prerequisites, Tested on, References. |
| `labelled-line` | Each line that starts with a label named in `exempt_lines` for its `##` section, after the label: the Time: line of a Tutorial's Outcome box. |
| `code` | Everything in inline code, fenced code, an HTML comment or a link target, including a bare URL such as http://localhost:8080/runs/4521. |
| `quotation` | A number inside quotation marks, or in a block quote, that carries the marker of a citation claim. |

### What has not been run or observed

As of 2026-12-09, only the Read skill has been run by a model under evaluation. It ran twice on 2026-12-06, and neither run passed every case (`toolkit/plugins/a4e/evals/attempts.csv`).

The evaluation tool of Claude Code 2.1.331 refuses every case that grants a shell tool on native Windows, because its sandbox is not active there. Under Linux or WSL its sandbox mounts the workspace read-only, so the cases of Review, Implement, Write and Contribute cannot let `a4e` write (owner decision 21). The final Stage 1 release shipped without these evaluations. The final Stage 2 release, `2026.12.15`, shipped with skill evaluations owed (decision 21), and so did the final Stage 3 release, `2026.12.19`.

Until the owed evaluations pass, how the skills behave is checked by reading, by tests on their text and commands, and by Read's two runs. Whether the reviewer's sandbox isolation holds in practice is therefore not observed.

### Other limits found while building

The Evaluator inside the Write skill is an aid for the author, not a publication gate. A hand-typed evaluation record that names the right fingerprint and standard is accepted by the revision command. The Reviewer and CI are the gate.

The safety scan does not flag a key glued to the letters before it.

The code version of a recorded run is inferred from the git history, or written as unknown. A version the person states is recorded as supplied. Neither is observed.

A Tutorial's clean run is made in a fresh, uncommitted copy of the files published under `evidence/code/`, so its record says `dirty: true`. The copy is made byte for byte. The record holds the hashes of the lock file and the outputs. It also lists each file of the fresh folder under `observed.code.untracked`, with its hash. The run keeps its own copy of each under `evidence/code/untracked/<run id>/`. So no later fix to `evidence/code/` makes the record false. A clean run's untracked code is its fresh folder alone. The run knows its fresh folder, `a4e-clean-runs/<work id>/<run id>/`, by its device and file number. How the path was typed does not matter: another case or a Windows short name changes nothing. The record spells each path as the folders list it. A fresh folder reached through a link is not the run's own. Untracked files elsewhere in the project are counted under `observed.code.untracked_elsewhere`, never named or copied. Any run counts the same way the files it leaves out of its copies: other clean runs' folders, and an untracked `.gitignore` or `.gitattributes`. Whether the tree is dirty is git's own answer, less only `.a4e/`, `.claude/` and `.harness/`. A file left out of the copies never makes a record say `dirty: false`. A file that is not text is copied only when it equals, byte for byte, the file of `evidence/code/` at the same path. That file must be reached with no link on the way. Any other such file makes the code not rebuildable. No run writes or removes through a link: a link or junction where a copy or a record goes is refused, and nothing is written. The checks (C-S3) confirm that each copy and the saved patch are in the contribution with the hash the record gives. The hashes are taken before the command runs. They show which files were in the folder, not that the command read each one. When part of the code cannot be saved, the record says why under `observed.code.unrebuildable`. Then nothing of the code is saved: no patch and no copied file.

The run command refuses the path of the author's home folder in the command, the setup command, the run input and the outputs. Record mode refuses it in the run input. It finds the path written with "/" or "\" (also doubled, as JSON writes it), and in the Git Bash, Cygwin and WSL forms. It does not find a Windows short name (`C:\Users\ADALOV~1`) or a path split across lines or encoded another way. Nor does it read the content of an output recorded after the fact.

Reference checking has not yet been tried against the live registries.
