# A4E pilot note for authors

A4E is in its pilot. The rules are complete, but some machinery enforcing them arrives later.

## What you can publish

Notes, Tutorials and Technical reports are available. A Note makes one claim from your own experience; a Tutorial teaches an existing tool; a Technical report measures a workflow built from existing tools. Each holds its evidence in its folder. The skills refuse Papers. A Note is also published as a typeset PDF.

## When a check fails

1. Read the comment CI posts on your pull request. It lists each failed check and how to fix it.
2. Fix it; the Write skill can help. Run the Review skill again on the current content.
3. Push the fix. CI runs again and replaces its comment.

When every check passes, CI merges the pull request, or says it waits for an editor or the owner.

Every review round, passed or failed, stays in your contribution's record. Never delete or edit a round.

## When you think a check is wrong

1. Fill in the appeal template, `docs/PULL_REQUEST_TEMPLATE/appeal.md`, and post it as a comment on your pull request.
2. An editor who is not an author answers with a public ruling.

A ruling is due within 5 working days. If it is overdue, the case goes to the owner, and it never passes by default.

A split between a Technical report's two reviewers needs an editor's ruling.

The Review skill suggests an appeal after five failed rounds. You may appeal sooner. A safety scan finding cannot be appealed; remove what it found.

## Who the editors are

The pilot runs with one human editor (the owner) and one AI stand-in, labelled as such (owner decision 22); it is not a second human reader. A second founding editor, a person, is recruited before general launch.

For any other question, tag the owner, @nick-nguyen-ai.

## What the pilot does not do yet

- No stars, statuses or verifications are shown. Stars are derived later from the merged history, so nothing you earn now is lost.
- Reviewer checks are calibrated but not final: release 2026.12.19, candidate `1fc1db837fa1`, report `evals/review/reports/1fc1db837fa1.md`. Some answers will be wrong; you can appeal.

## Where the full rules are

The full rules are in `docs/governance.md` in the platform repository. Each rule there says whether a check, a person or the deployment enforces it.
