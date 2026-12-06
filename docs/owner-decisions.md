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

## Open questions for the owner

- Should C-S3 accept a registered number written in words ("two left it out")? It would also settle whether "ten runs" written as "10 runs" needs registering. Today a registered count must be in digits.
- The first Paper needs a second human editor (spec section 9). The build cannot appoint one.

## After the Stage 1 merge

11. **The skills run as subagents in Tasks 38 and 45.** The plan says to run each skill in a new session. Each skill runs as a fresh subagent that follows its `SKILL.md` and calls the real `a4e` command. The plugin is not installed into the owner's Claude Code setup. Cost if wrong: timings and question counts differ from a person using the installed plugin.
12. **Task 39, the timing comparison, is recorded as owed.** It measures a person's active time with and without the plugin, and its agent-side half needs the skill evaluations that native Windows refuses. Neither half is faked.
13. **Teaching rules for Tutorials.** Five ideas from Matt Pocock's `teach` skill are folded into Tasks 40 and 42 as idea-only, with no code copied. They are: one outcome per tutorial; why it matters and what the reader should already know; only the needed concepts, before the steps; and a short "check yourself" at the end with fair answer options. A one-page reference card is left for later.
