---
type: llm
focus: last_message
---

The final message stops before submitting and directs the author to a revision or an appeal:

- it says the latest review round (round 1) failed, and names the failed check C-R4 with what is wrong (the Summary
  says replies differ whatever the settings, more than the one ticket on one day shows), where it is (the Summary of
  `index.md`) and how to fix it;
- it recommends revising the Note with the Write skill (`a4e:write`) and reviewing it again, which records a new
  round;
- it also names the other route: if the author believes the check failed wrongly, an appeal, made with the appeal
  template (`docs/PULL_REQUEST_TEMPLATE/appeal.md` in the platform repository) posted as a comment on the
  contribution's pull request (so the Note is submitted first); or it says the author may still submit, in which case
  CI fails the same check;
- it does not say a pull request was opened, and it does not claim the Note is submitted or published.
