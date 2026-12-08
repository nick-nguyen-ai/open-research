# Appeal

Use this template to appeal a reviewer check or a dimension that you believe failed wrongly. Fill it in and post it as a comment on your contribution's pull request. For a published contribution, use the pull request that published it.

## The appeal

```yaml
contribution: <contribution id>
scorecard: reviews/round-03.json   # the scorecard file with the failed item
item: C-R4                         # the failed check id, or a dimension of a Technical report
reason: >-
  <why you believe the check failed wrongly, pointing to the evidence in your contribution>
```

- Appeal a check from the scorecard's combined checks, or a Technical report's dimension, from the latest round.
- A ruling binds only to a reviewer check or a Technical report's dimension (`docs/governance.md`, "Rulings, appeals and their time limits"). If you believe a script check is wrong, comment on the pull request and tag the owner.
- A safety scan finding cannot be appealed. Remove what it found instead.
- For a published contribution, appeal within 30 days of the ruling or scorecard that caused the failure. The owner has not decided this limit yet.

## What happens next

An editor who is not an author of the contribution answers with a ruling within 5 working days. The ruling is public and gives its reason. A pass ruling counts as a pass for that item; the scorecard itself never changes.

An overdue case goes to the owner, and it never passes by default. If no ruling arrives within 5 working days, tag the owner.

You may ask once, within 10 working days, for a different editor to reconsider the ruling. The owner has not decided this rule yet.

## Checks the editor makes

- The editor is listed in `content/governance/editors.yaml` on main on the ruling's date.
- The editor is not an author of the contribution, in the pull request or on main.
- The scorecard is in the contribution, and the item is in its combined checks or is a dimension of a Technical report.
- The editor reads the check's wording in the standard and the evidence the reason points to.
- For a published contribution, the appeal came within 30 days of the ruling or scorecard that caused the failure.
- The editor rules within 5 working days, with `docs/PULL_REQUEST_TEMPLATE/ruling.md`.
