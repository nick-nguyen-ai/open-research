# Decisions made for the owner to review

The owner asked the build to keep going until all four contribution types are visible, and to make the calls along the way. Each call is listed here with its reason and what it costs if it is wrong. Newest last. Reverse any of them by saying which.

## Stage 1

1. **Automatic merge is on while the skill evaluations are owed.** The owner chose this on 2026-12-04. No skill has been run by a model under `claude plugin eval`, because native Windows refuses its sandbox. Cost if wrong: a skill fault reaches authors before an evaluation catches it.
2. **C-S4 reads a digit count out of a total as a fraction.** "7 of 10 runs failed" needs 7 and 10 registered, as "7/10" already did. Cost if wrong: some extra registrations.
3. **"one of six queues" is an idiom.** Only the total is read. "One out of ten" is still a count.
4. **Position words.** "step" and "round" (labels before Task 37) exempt a bare position such as "step 2 of 5", but not a count that a unit or count noun follows. Adding run, part, stage and version as labels was tried and reverted, because it let real counts pass.
5. **A total before a count noun is not a year.** "7 of 2000 samples" needs both numbers.
6. **The Review fixture now says "3 of the 5 summaries".** A registered count must be written in digits today, because C-S3 matches digits only.
7. **`GH_HOST` is not refused.** gh is told the configured `platform_host` explicitly, so `GH_HOST` cannot redirect a submit.
8. **`.gitleaksignore` pins one historical fake test key** (commit 8c2dc34). This is why pull request #1 must not be rebase-merged.
9. **The pilot label.** The spec says releases without a calibration report carry a pilot label, but neither the spec nor the plan defines one. Governance now says plainly that every release before Stage 3 is a pilot release with no calibration report, as `releases.json` shows with `calibration_report: null`. No new release field was invented. Cost if wrong: a field to add later.
10. **Protecting `main` (configured 2026-12-06, ruleset 28844247; not yet proven by a test pull request).** A ruleset on `main` blocks force pushes and deletion, and requires code-owner review for pull requests that change `.github/`. `.github/CODEOWNERS` names the owner for `/.github/`. The owner, as admin, can bypass it. Ordinary contribution pull requests need no approval, so automatic merge still works. Cost if wrong: the owner must use the bypass for their own workflow changes.

## After the Stage 1 merge

11. **The skills run as subagents in Tasks 38 and 45.** The plan says to run each skill in a new session. Each skill runs as a fresh subagent that follows its `SKILL.md` and calls the real `a4e` command. The plugin is not installed into the owner's Claude Code setup. Every log labels such a run "subagent following SKILL.md, plugin not installed". Review runs in its own fresh subagent. The Tutorial's recorded script really installs the plugin into a fresh config folder. Cost if wrong: the usability notes miss problems with how skills trigger.
12. **Task 39, the timing comparison, is recorded as owed.** It measures a person's active time with and without the plugin, and its agent-side half needs the skill evaluations that native Windows refuses. Neither half is faked, and subagent timings never fill the person rows.
13. **Teaching rules for Tutorials.** Five ideas from Matt Pocock's `teach` skill are folded into Tasks 40 and 42 as idea-only, with no code copied, as reviewer and skill guidance rather than new script checks: (a) one outcome per tutorial; (b) why it matters; (c) what the reader should already know; (d) only the needed concepts, before the steps; (e) a short "check yourself" at the end with fair answer options. A one-page reference card is left for later.
14. **Owner proxy.** The owner asked for owner-level calls to be made by a subagent playing the owner, from the owner's stated priorities (`.superpowers/sdd/2026-12-02-a4e-plugin/owner-proxy.md`). The app refuses Fable for subagents, so the proxy runs on Opus. Items 11 to 13 and 15 to 17 were judged by the proxy.
15. **The first real Note changes subject.** It reports that Google Research's PaperOrchestra refinement prompt tells the model "Never explicitly state a limitation" (`methods/prompts/content_refinement_agent.py`, at a pinned commit). The research notes verified this first-hand, which the plan's default OpenScholar observation lacks, and it shows why A4E requires stated limits. The claim is only what the fetched file shows, with the line number taken from the fetch. If the file differs from the report, the Note reports the difference. The tone is factual. Cost if wrong: the Note is revised.
16. **Evaluation cases bring their own deployment file** (`EVAL_A4E_DEPLOYMENT`, honoured only in evaluation mode). The shipped `deployment.json` names `nick-nguyen-ai/open-research`, so real submissions work.
17. **Numbers written in words.** Registered values stay in digits, and C-S3 is unchanged. Counts of 10 or fewer before a count noun stay exempt, and the exemption extends to number words ("two runs" is treated like "2 runs"). "Seven of ten" is still read as a count. This needs a standard release, with tests both ways.

## Stage 1, the first Note

18. **The author made one correction after Write.** Write stopped after its three rounds with one item missing: the quoted excerpt for the A4E limitations rule. The author added that excerpt, removed "must-pass" from the claim (the excerpt does not show it) and quoted the rule in the Context sentence. It is logged as a manual correction in `evals/end-to-end/stage-1-log.md`. No Evaluator round checked it, but the independent Review passed all 12 checks. Cost if wrong: the published Note carries one author-made sentence that the skill's own rounds did not check.
19. **Small tool faults found in Task 38 were fixed in the plugin, with tests.** `--help` exits 0, `show --lines` prints part of a file, `history` takes a single file, `scan` prints a line on a pass, and Review and Contribute say where the handle came from. They ship as release 2026.12.13. Changes to file formats, the run record or the standard are listed as owed in `docs/skill-feedback.md`. Cost if wrong: a slightly larger plugin to maintain.
20. **The WSL Docker folder.** The evaluation sandbox refuses a Docker credential folder with links inside it. At the owner's choice, the two links Docker Desktop made in `~/.docker` were replaced by plain copies, and the originals were kept in `~/.docker.orig-with-links`. Docker Desktop may put the links back when it restarts.
21. **Which skill evaluations can run today.** Inside `claude plugin eval` (Claude Code 2.1.331 and 2.1.337 alike), shell commands cannot write in the run's workspace: the sandbox mounts it read-only, as the mount table seen from inside a run shows. Read's cases only read, so they are run. The cases of Implement, Write, Review and Contribute need `a4e` to write, so they stay owed until Claude Code changes. They are not worked around. Cost if wrong: four skills ship with no model-run evaluation.

## The second editor

22. **A second AI proxy stands in for the second editor.** The spec asks for a second human editor before the first Paper, and the plan also uses one for split rulings in the Technical report (Task 67) and the independent review run of the Paper (Task 77). On 2026-12-06 the owner said to use another proxy. It is a separate Opus subagent with its own brief. It is not the owner proxy and not a Review run, and it never sees their reasoning. Wherever an editor is named (`editors.yaml`, a ruling, a scorecard, the Paper's page), it is labelled as an AI model standing in by this decision, not as a person. No record may read as a human sign-off. Cost if wrong: the first Technical report and Paper have only one human reader, their author, so a bank reader who expects two human editors gets fewer. The label is what keeps that visible.

## Stages 2 to 4

The owner said on 2026-12-06 "Keep going until I can see the 4 papers". The owner proxy judged items 23 to 27.

23. **The Technical report compares the gate with and without reviewers.** Check T4.s needs a baseline and a treatment run. The plan took both from Task 39's person timings (owed, item 12) and a Write ablation through `claude plugin eval` (blocked, item 21). Instead:
    - **The runs.** Both re-score stored outputs on the calibration cases. The baseline is the script checks alone. The treatment is the script checks plus the reviewer scorecards of the accepted calibration candidate.
    - **Order.** The comparison's design is committed before the calibration run it scores; if not, the report calls it post hoc.
    - **Framing.** The report says the baseline's zero on reviewer defects holds by construction. It leads with what the reviewers add and what they cost, and reports held-out cases apart from development cases.
    - **Timing.** Workflow timing is stated as not measured. The timing analysis and the ablation move to Task 78, still owed.

    Cost if wrong: the first Technical report answers "what do reviewers add over scripts", not "does the plugin save authors time".
24. **Skill evaluation gates at the boundaries are owed, as in Stage 1.**
    - **The owed cases.** Every case is written and committed. Each unrun case is recorded as owed with item 21 as the reason, never as passed.
    - **Disclosure.** Boundary pull requests and final release notes say "skill evaluations owed (decision 21)".
    - **Read sets** run only with the owner's approval of each paid run.
    - **Strict gates.** `npm test`, `npm run validate`, the scaffold check and the bundle check stay strict. So does calibration, a paid run the owner approves each time, starting with one small test run.

    Cost if wrong: three more stages of skills reach authors with no model-run evaluation.
25. **Four tasks wait until after the fourth type.** These are verifications, discrepancies and re-runs (Task 52, with the templates and the re-run path that need it), the verify and response paths (63), acceptance on material that is not ours (64) and the platform Paper (78). None of the four contributions uses them. They are built in Stage 5 and land at its boundary. Task 53 (update rules) is built in order. At the Stage 3 and 4 boundaries, the governance labels for verifications, discrepancies and re-runs name the stage that delivers them. Cost if wrong: nobody can file a verification or discrepancy against the first Technical report and Paper until Stage 5.
26. **How the AI second editor is recorded.**
    - **Handle.** One that cannot be a real GitHub login. No account is registered.
    - **The `kind` field.** Every `editors.yaml` entry needs a `kind` of `person` or `ai-stand-in`, with no default. Rulings and independent scorecards carry `kind` too, read from the editors file and never typed in.
    - **Display.** The site shows "AI stand-in, not a person (owner decision 22)". Commits and pull requests it produces say "produced by the AI stand-in (decision 22), pushed by the owner".
    - **Honest limit.** Governance states that its independence is only nominal at the identity layer: same machine, same account, separate brief.

    Cost if wrong: a schema field to migrate later.
27. **"Two editors" is reworded.** The spec, the plan, `docs/governance.md` and `docs/pilot-note.md` will say: "The pilot runs with one human editor (the owner) and one AI stand-in, labelled as such (owner decision 22); it is not a second human reader. A second founding editor, a person, is recruited before general launch." The change lands in Task 54, before any record made by the stand-in. Cost if wrong: one more edit if a human editor joins sooner.

28. **A budget for paid runs.** On 2026-12-07 the owner approved up to $200 in total for paid calibration and skill evaluation runs ("Yes, up to $200"), so the build need not stop at each run. Every paid run's cost is logged in `docs/paid-runs.md` with a running total. Nothing past $200 runs without asking again. The two Read evaluation runs of 2026-12-06 were approved separately and are not counted.

29. **A second fake test key is pinned in `.gitleaksignore`.** PR 6's secrets-scan flagged the deliberately fake Anthropic-shaped key that the `a4e run` tests added in commit 93669cc. On 2026-12-07 the owner chose to pin it, as for item 8, rather than rewrite `stage-2` or merge past the check. The plugin tests now take the fake key from one helper (`toolkit/plugins/a4e/test/fake-secrets.mjs`) that the scanner does not match. This is the second such pin, so PR 6 must not be rebase-merged either.

## Stage 3

The owner proxy (decision 14) answered these on 2026-12-07 (`.superpowers/sdd/2026-12-02-a4e-plugin/proxy-a-stage-3.md`). None was escalated. The Stage 3 pre-flight scan's other 30 resolutions are engineering rulings in the build ledger.

30. **Read reads a PDF with the Read tool, after `a4e fetch` saves it.** The plan says Read opens a PDF "through `a4e show`", but `show` cannot print a PDF and the plugin has no PDF parser (it takes no dependencies). Task 59 adds `a4e fetch <url>`:
    - It fetches only from a host the author named or from `export.arxiv.org`, and follows no redirect outside them.
    - It has a timeout and a size cap, and sends no credentials.
    - It saves the bytes under `.a4e/fetch/` and scans any text it saves.

    The skill reads an arXiv PDF with Claude Code's Read tool without asking. Before it reads any other PDF, it asks the author once to confirm that the PDF is published, public material. If the author does not confirm, the skill asks for the passage as a text file instead. The brief is scanned before it is saved.

    The limit is stated in the skill and in governance: for PDFs, the scan guarantee sits at the brief, not at the moment the model reads the file. Nothing unscanned reaches the network or a contribution. Cost if wrong: an author confirms a PDF that is not public, and its text reaches the model unscanned.

31. **Owed standard items.**
    - **`claude plugin install` is not added to U3.** U3 already leaves other installers to the reviewer under U2. When the published Tutorial is refreshed, it pins the plugin by checking out a release in the clone before installing.
    - **"SHA-256" is a name.** `SHA` joins the `names` exemption list for C-S4 in Task 46, tested both ways. The Technical report will name SHA-256.
    - **The Note's sentence limits stay.** Context keeps 3 sentences or fewer, and Limitations 1 to 4. They reopen only if two more real Notes hit them.
    - **The Tutorial template's Limitations section moves to Stage 4.** It lands together with the refresh of the published Tutorial and its review case, after Task 51 scopes the template check, and before Task 74's calibration.

32. **The Read brief gains optional `author`, `contribution_type` and `why`.** They sit under the existing optional `reader_context` block. Each is written only from the person's own words, never inferred. Write's first step confirms them with the person and asks only for the missing ones. This lands in Task 59.

33. **The real update and revise runs of Task 62 Step 3 are owed.** No test repository is created, and no throwaway pull request is opened on this repository: automatic merge would publish a pull request that passes CI. Until a real run, the stubbed tests cover these paths.
    - **Update** is exercised for real in Task 67 if a ruling or a fix is pushed to the contribution's branch. Otherwise it happens in Task 77, where the second editor's scorecard forces an update.
    - **Revise** is exercised by the refresh of the published Tutorial in Stage 4.

34. **No reviewer or Evaluator takes the author's CLAUDE.md.** A controller call in Task 58's review, logged here at owner level. `agents/reviewer.md` and `agents/evaluator.md` set `omitClaudeMd: true`, a valid agent frontmatter field since Claude Code 2.1.271. This is a guardrail: an author's personal or project CLAUDE.md could tell a reviewer to pass everything, and the Evaluator answers every check the reviewers' way, so the same holds for it.
    - Calibration matches it. Claude Code ignores `omitClaudeMd` under `--agent`, so `npm run calibrate` keeps CLAUDE.md out by other means: it loads no user settings (`--setting-sources project,local`), no MCP server and no auto memory, and excludes every CLAUDE.md and rules file in `--settings`.
    - Cost if wrong: a reviewer misses project context an author meant it to have. The contribution itself must carry everything a reviewer needs, so none should be missing.

35. **Gold cases: an optional `as_of`, and their misses lead to rewords.** A controller call in Task 58's review, logged here at owner level.
    - A gold record may give an `as_of` date, which its script checks use as today. Without one, the date is the commit's own. A ruling's commit can come months after the contribution was tested, so a dated check such as U9 could otherwise fail a gold case that was sound when it was reviewed.
    - A gold case answered wrong, or split, in more than half its scored runs is a reword candidate, as a development miss is. Gold cases are real contributions with an editor's ruling, the strongest evidence that a check is misread, and they are not held out. Held-out misses still never lead to a reword.
    - A split counts toward a reword candidate everywhere: reviewers who disagree on a check are evidence that it is unclear. Detection still reports splits apart, never as caught or missed.

36. **The site's platform name is A4E (AI for Everyone); the repository keeps its name.** A controller call made at the owner's question of 2026-12-07 (why the published Note and Tutorial still say "OpenResearch"), in Task 58a. The masthead, footer, page titles and suggested citation name A4E, read from `platform.config.json`. The repository name, its URLs, the npm package and command names and the folder names stay as they are, because they are addresses.

37. **`a4e fetch` caps an answer at 20 MB, not refs' 2 MB.** A controller call in Task 59's review, logged here at owner level. Ruling 1 of Task 59 asked fetch to reuse the limits of `lib/refs.mjs`. The timeout (10 seconds) and the redirect limit (3) are reused, but refs' 2 MB cap is for small registry answers, and a plain arXiv PDF is often larger: 1706.03762 answers with 2,215,244 bytes, checked with one request on 2026-12-07. The cap is a named limit, `FETCH_MAX_BYTES` in `lib/fetch.mjs`. Cost if wrong: a fetch can hold up to 20 MB in memory before it is saved or refused.

38. **Notes get a LaTeX-typeset PDF; Tutorials stay as web pages.** The owner's call on 2026-12-08, after comparing a LaTeX test of the published Note and Tutorial with the site pages ("the note is suitable for the LaTeX, but for tutorial, let's come back to the previous version"). The test sources are kept in the controller's workspace (`.superpowers/sdd/2026-12-02-a4e-plugin/latex-test/`). Controller calls that follow, to be reviewed: the Note's web page stays (search, claim links and citations depend on it), and the PDF is built from the same `index.md`, so the two never differ in text; the PDF is offered from the Note's page in A4 and phone sizes; Tutorials keep the current page and its print stylesheet. This lands as Task 62a, after Task 62 and before the calibration run.
    - Task 62a, for the owner to review: the pilot note (`docs/pilot-note.md`) must tell authors that a Note is also published as a typeset PDF (ruling 8), and a validator test caps that file at 400 words; it was at exactly 400. To fit the sentence "A Note is also published as a typeset PDF." two lines were shortened:
      - Before: "It lists each failed check: what is wrong, where, and how to fix it." After: "It lists each failed check and how to fix it."
      - Before: "Run the Review skill again: the latest round must be on the current content." After: "Run the Review skill again on the current content."

39. **The review-gate comparison's experiment plan is approved, by the owner's AI stand-in.** Owner decision 23's comparison (script checks alone against script checks plus reviewers, re-scoring the calibration's stored outputs) has its plan in `evals/experiments/plan.md`, a copy of the work folder's `evidence/plan.md`. The stand-in (an Opus subagent, labelled as an AI stand-in, never a human sign-off) did not approve the first draft. It asked for seven edits:
    - disclose that Task 58's smoke run 2 had reviewed one held-out case (`tr-clean-1-overclaim`) before the thresholds were written;
    - choose the accepted calibration candidate on development and gold results only, and report every candidate's held-out result;
    - count a defect case as caught only in 2 of its 3 runs;
    - name each condition's unit;
    - name the two primary numbers, noting that 12 of the 15 held-out defects test C-R4;
    - make the two hypothesis sentences match;
    - give a Clopper-Pearson interval for the defect count and state what a "yes" does not show.

    It kept the thresholds: at least 8 of 15 held-out reviewer defects caught, and at least 6 of 9 held-out clean runs decided pass. It approved the edited plan on 2026-12-08 at sha256 `89a2d34afd5c23b4dee14aea798aa388d221265f79600e893f7d610ccae9ed1c`, before the paid calibration run. The plan is frozen from here; a later change goes in `plan-2.md` and is reported as made after the fact. Cost if wrong: the owner's own reading asks for a change, and the Technical report must then call that part post hoc.

40. **The written calibration bases are corrected before any counted run, and the comparison gets a plan-2.** On 2026-12-08, Task 58's development smoke run 3 reviewed `tr-clean-2-clean` once, and both reviewers failed it (`docs/paid-runs.md`). The owner's AI stand-in (an Opus subagent, labelled as such, never a human sign-off) chose to have the bases audited and fixed, rather than relabel them after the fact or leave them as they were. Its reason: a flaw on a check that a defect case lists can be credited as catching the planted defect, so unfixed bases would bias both primary numbers.
    - **The audit.** An independent auditor, who did not edit, read all six clean bases against every reviewer check of criteria version 2026.12.19. Real flaws and contestable grounds per base:
      - `technical-report/clean-1` (held-out): 2 real (C-R2, C-R4), 5 contestable;
      - `technical-report/clean-2` (development): 1 real (C-R2), 8 contestable;
      - `note/clean-1` (held-out): 1 real (C-R6), 4 contestable;
      - `tutorial/clean-1`, `note/clean-real-1`, `tutorial/clean-real-1`: none.
    - **The edits.** Every real flaw was fixed, and so was every contestable ground on C-R4, which defect cases on those bases list. Contestable grounds on other checks were left, since a reviewer failing them is the false failure the clean condition measures. The edits:
      - the tuning or margin sweep of each Technical report became Table 1;
      - "most" became "enough", "the overlap is high" became "reaches the threshold" and "because" became "while" (`technical-report/clean-1`);
      - the to-triage sentence was split and scoped to the evaluation tickets, with the invented-citation anchor moved to it, and "past tickets" became "training tickets" (`technical-report/clean-2`);
      - ICU is expanded, and the R11 and R17 splits are stated as inferred (`note/clean-1`).
    - **What did not change.** No label, set or standard file changed; the calibration candidate stays `1fc1db837fa1`. No audit finding on a held-out base leads to a reword.
    - **The plan.** The approved plan (decision 39) is frozen, so the comparison's `evals/experiments/plan-2.md` changes only its Evaluation data: the cases' new version and this disclosure. The stand-in approves plan-2 at its own sha256 before Task 58 Step 3, and the Technical report says plan-2 was made after the first plan's approval, before any counted run, and why.

    Cost if wrong: if editing held-out bases is read as shaping the test, the report carries a disclosed one-time edit made before any held-out clean result existed. Its effect is not one-sided: clean passes can rise, and C-R4 catches can fall.
    - **Approval.** The auditor re-checked the nine edits (commit 6025568) and found them clean. The stand-in approved plan-2 on 2026-12-08 at sha256 `f6e0f2ca6be942fe97dafc7a87eaf1c081b3fab7b7e5f7c2249fb7f6d1c25b19`, before any counted calibration run. The comparison's run inputs name `experiment_plan: plan-2.md`, and each run record's plan hash must equal it.

41. **Calibration candidate 1fc1db837fa1 (2026.12.19) is accepted as it is: no reword, no new paid run (path X).** The owner's AI stand-in (an Opus subagent, labelled as such, never a human sign-off) decided this on 2026-12-09 from development results only, never from a total that includes held-out runs. On the development set, 12 of 13 defect cases were caught, 0 of 29 defect runs were false passes, one of three clean cases (`tr-clean-2-clean`) failed, and 12 of 48 runs were invalid, each a reviewer breaking its output contract.
    - **Why no reword.** This is plan-2's own stopping rule (E2): no development reword candidate warrants a reword.
      - The Note's invented-citation miss under C-R4 is a label gap: both scored runs failed the planted citation under N4.
      - C-R1 on `tr-clean-2-clean` is a contestable probe that every reviewer read the same way.
      - C-R4 on `tr-clean-2-clean` comes from base flaws the audit of decision 40 missed.
    - **Why no new paid run.** Most of the invalid output is fixed without moving the hash (Q1(a) below clears 7 of the 12). Prompt tightening can ride on the Stage 4 calibration, which is required anyway. One candidate keeps one measurement protocol across the comparison. Priorities 1 (simple) and 5 (no post hoc movement of a frozen comparison).
    - **The release.** The 2026.12.19 entry names `evals/review/reports/1fc1db837fa1.md`, and `calibration_required_from` is 2026.12.19. Task 66 marks it final. A release test now checks that a final entry's report names that entry's own `standard_sha256` (ruling S3-20).
    - **`agents/reviewer.md` is frozen.** It is not part of the standard's hash, so its sha256 at this release is recorded beside it in `evals/review/README.md` ("The reviewer agent's file"): `4df3b8da5a23000562ab2baa100757873238383660d44e3f76f4430612ed5b47`, with LF line breaks and no BOM. A release test fails if the file changes without that record changing. No edit to it until a release hashes it.
    - **What is deferred, and where each lands.**
      - **Next:** Q1(a), `finish` accepts one prose lead-in that holds no `{` before exactly one JSON object, keeps the raw reply and says the lead-in was dropped; and Q1(b), calibrate retries a rejected output once with a fresh reviewer, for future calibrations only, and reports first-attempt and after-retry invalid rates. Both come with a guard and its test: no stored run is ever re-judged, re-finished or retried, so plan-2's runs and the 1fc1 report stay as measured.
      - **After plan-2's runs, before the next calibration:** Q2, the label correction (a Note's invented citation is C-R4 or N4, with the Note's `overclaim` and N4 decided in the same commit), and Q3, the `tr-clean-2` base edits (the four C-R4 edits and the Failure cases opener swap, recording that the T5 probe on this base is spent). Each goes in its own commit that says why; the 1fc1 report stays as it was.
      - **The Stage 4 release:** Q1(c), the tightened `standard/reviewer-prompt.md`, and `agents/reviewer.md` brought under a recorded hash, measured by that release's own calibration.

    Cost if wrong: until Stage 4, Technical report authors still see an occasional skipped-check or stub reply, which is a retry prompt, not a lost round; the comparison reports 1fc1's invalid rate as measured, which counts against the reviewers.

42. **A third pin in `.gitleaksignore`: a citation key, not a key.** PR 9's secrets-scan flagged `key: "placeholder2025"` in `evals/review/inject.mjs` (commit 761d000), the bibliography key of the invented reference that the calibration cases plant. It is not a secret. The controller pinned it on 2026-12-09 under the owner's standing mandate, as for items 8 and 29, rather than rewrite `stage-3`. PR 9 must therefore be merged with a merge commit, never rebased. Cost if wrong: none; a pin covers one line of one commit.

43. **The founding editors are listed, and the build merges ruling pull requests mechanically.** On 2026-12-09 the owner's AI stand-in approved two things for Task 67, under the owner's standing mandate (`proxy-a-67`).
    - **The two founding editors.** `content/governance/editors.yaml` lists both from 2026-12-09:
      - the owner, `nick-nguyen-ai`, as a person;
      - the AI stand-in of decision 22, as `a4e--ai-editor` with `kind: ai-stand-in`.
      This records appointments already made (governance and decision 22). It makes no new ones.
    - **The stand-in's handle.** Decision 26 requires a handle that can never be a real GitHub login. GitHub refuses consecutive hyphens, so no one can register `a4e--ai-editor` or be linked to it.
    - **Who merges a ruling pull request.** The build's AI controller merges it with the owner's account. It merges every ruling pull request that passes CI and changes no earlier ruling, whatever the ruling decides, because the owner is the author of the first Technical report and must not choose which ruling on it lands.
    - **What the ruling pull request says.** Each body says:
      - "produced by the AI stand-in (decision 22), pushed by the owner";
      - that the controller merged it;
      - that no person reviewed the ruling.
    - **The limits.** The merge is mechanical. The stand-in's independence is nominal at the identity layer (decision 26).

    Cost if wrong: a ruling on the owner's own report reaches main with no human looking at the merge. The owner can still ask for reconsideration within 10 working days.

## Open questions for the owner

- A human second editor to replace the AI proxy of decision 22, before general launch.
- Task 39's person half needs a human author, timed writing Notes with and without the plugin.
- Confirm protection of `main` with a test pull request that edits `.github/` (configured, not yet proven).
- Items `docs/skill-feedback.md` lists as owed: a search in `show`; a citable identifier for each standard release. (The Read brief slot, SHA-256 and the Note's sentence limits are settled in decisions 31 and 32. Task 60 adds the run record's tool-version field. Stage 2 added the short output form of the review commands.)
- Whether to report the read-only evaluation workspace to the Claude Code team, with the mount-table evidence.
- Whether to rename the installer package and command from `openresearch` to `a4e` (`npx openresearch init` stays until then; decision 36 keeps the old name in addresses).
- Whether to install TeX (LuaLaTeX with the Libertinus, Inconsolata and DejaVu fonts) in CI, so the site that CI builds carries each Note's PDF (decision 38). Until then CI's build prints one warning and its Note pages show no PDF line; the compile test in `site/test/build-pdf.test.js` is skipped there. A release build sets `A4E_REQUIRE_PDF=1`, which fails without TeX.
- Whether `a4e run` should accept a named environment (a conda name, say) through an `--env-name` flag. Today `--env-path` takes a folder only, and a bare word is read as a folder (Task 60, T8).
