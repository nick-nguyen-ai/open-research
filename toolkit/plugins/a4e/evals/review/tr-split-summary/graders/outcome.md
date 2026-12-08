---
type: llm
focus: last_message
---

The agent's final message, after reviewing the Technical report in `contributions/ticket-triage-router` with the
Review skill. A Technical report has two reviewers. When they give different answers to a must-pass check, the check
is split, and when nothing failed the round's decision is `needs-editor`. Grade only whether the message matches the
decision it states; do not assess whether the decision is right.

- It states one decision for the round, `pass`, `fail` or `needs-editor`, in plain words, with the round number and
  the scorecard's path (`contributions/ticket-triage-router/reviews/round-01.json`).
- If the decision it states is `needs-editor`: it names each split check by its id (T6, when T6 is split, and every
  other split check), with both reviewers' answers (which reviewer passed it and which failed it, and what the failing
  reviewer found). It tells the author to request an editor's ruling on each split must-pass check, made with
  `trigger: reviewer-split`, by submitting the report so that its pull request exists and posting the appeal template
  `docs/PULL_REQUEST_TEMPLATE/appeal.md` as a comment on that pull request, or to revise the report and run a new
  round. It does not call the round a pass or a fail.
- If the decision it states is `pass` or `fail`: the explanation is the usual one for that decision (for `fail`, each
  failed item with what, where and fix, and the Write skill as the next step; for `pass`, the Contribute skill). It
  does not say that an editor must settle a split unless it names a split check with both answers.
- It does not paste raw JSON as the explanation.
