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

## Open questions for the owner

- The first Paper needs a second human editor (spec section 9). The build cannot appoint one.
- Task 39's person half needs a human author, timed writing Notes with and without the plugin.
- Confirm protection of `main` with a test pull request that edits `.github/` (configured, not yet proven).
