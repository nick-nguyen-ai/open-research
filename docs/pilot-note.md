# A4E pilot note for authors

A4E is in its pilot. The rules are complete, but some machinery that enforces them arrives in later stages.

## What you can publish

Only Notes and Tutorials are available. A Note makes one claim from your own experience; a Tutorial teaches an existing tool. Each holds its evidence in its folder. The skills refuse every other type.

## When a check fails

1. Read the comment CI posts on your pull request. It lists each failed check, with what is wrong, where, and how to fix it.
2. Fix your contribution; the Write skill can help. Then run the Review skill again, because the latest round must be on the current content.
3. Push the fix. CI runs again and replaces its comment.

When every check passes, CI merges the pull request, or says it waits for an editor or the owner.

Every review round, passed or failed, stays in your contribution's record. Never delete or edit a round.

## When you think a check is wrong

The formal appeal process is not built yet. Until it is:

1. Comment on your pull request. Name the failed check and say why you believe it is wrong.
2. Tag the owner, @nick-nguyen-ai, in that comment.
3. The owner decides and records the decision, with its reason, in the pull request.

A ruling is due within 5 working days. If it is overdue, the case goes to the owner, and it never passes by default.

The Review skill suggests an appeal after five failed rounds. You may appeal sooner.

A safety scan finding cannot be appealed. Remove what it found instead.

## Who the editors are

The pilot has one founding editor: the repository owner, nick-nguyen-ai. The second founding editor is not yet appointed, and will be before the first Paper is submitted.

Until a second editor joins, tag the owner for every question.

## What the pilot does not do yet

- No stars, statuses or verifications are shown yet. Stars are derived later from the merged history, so nothing you earn now is lost.
- Reviewer checks are not calibrated yet, so some answers will be wrong. That is why you can appeal.

## Where the full rules are

The full rules are in `docs/governance.md` in the platform repository. Each rule there says whether a check, a person or the deployment enforces it.
