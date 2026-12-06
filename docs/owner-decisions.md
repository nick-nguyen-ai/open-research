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

## Open questions for the owner

- A human second editor to replace the AI proxy of decision 22, before general launch.
- Task 39's person half needs a human author, timed writing Notes with and without the plugin.
- Confirm protection of `main` with a test pull request that edits `.github/` (configured, not yet proven).
- Items `docs/skill-feedback.md` lists as owed: a slot in the Read brief for the author, the type and why the work was done; a search in `show`; a tool-version field in the run record; C-S4 reading digits inside names such as SHA-256; the Note template's Limitations and Context sentence limits; a citable identifier for each standard release; a short output form for the review commands.
- Whether to report the read-only evaluation workspace to the Claude Code team, with the mount-table evidence.
