# Ruling

Use this template for a pull request that adds one ruling. To open the pull request with it, add `?quick_pull=1&template=ruling.md` to the compare URL.

The pull request adds one file, `content/records/rulings/<contribution>--<seq>.yaml`, and changes nothing else. `seq` is the contribution's next ruling number: 001, 002 and so on. A ruling pull request never merges automatically: an editor merges it by hand after CI passes.

## Who may rule

- You are listed in `content/governance/editors.yaml` on main, and your membership covers the ruling's date.
- You are not an author of the contribution, in this pull request or on main.
- You stand aside if you verified the contribution or filed a discrepancy on it. The owner has not decided this rule yet.

## The ruling

Fill in one of the two forms below.

### Bound form: an appeal, a split or an update

```yaml
contribution: <contribution id>
scorecard: reviews/round-03.json   # the one scorecard file the ruling binds to
fingerprint: v1:<64 hex digits>    # copied from that scorecard
role: author                       # author or independent, copied from that scorecard
round: 3                           # copied from that scorecard
item: C-R4                         # a check id from the scorecard's combined checks, or a dimension of a Technical report
trigger: appeal                    # appeal, reviewer-split or update
decision: pass                     # pass or fail
reason: >-
  <why, in 30 to 2000 characters; the reason is public>
editor: { handle: <your handle>, name: <your name>, kind: person }   # kind copied from the editors file
date: 2026-12-10                   # the day you make the ruling
```

- For an appeal, keep `trigger: appeal` and name the item the author appealed.
- For a split between two reviewers, set `trigger: reviewer-split` and name the check they split on.
- For an update, set `trigger: update` with `item: type` or `item: authors`. Bind it to the new version's latest scorecard.
- Only an update ruling with `decision: pass` authorises the change of type or author list.
- If an active ruling exists for the same contribution, scorecard and item, add `supersedes: <contribution>--<seq>` naming it.
- Discrepancy rulings are not available until Stage 5 (owner decision 25).

### Misconduct form

```yaml
contribution: <contribution id>
item: contribution
trigger: misconduct
decision: fail
reason: >-
  <what the misconduct was and the evidence for it, in 30 to 2000 characters>
editor: { handle: <your handle>, name: <your name>, kind: person }   # kind copied from the editors file
date: 2026-12-10                   # the day you make the ruling
sanction: remove-stars
```

A misconduct ruling names no scorecard, fingerprint, role or round. It never changes a scorecard's effective decision.

If an active misconduct ruling exists for the contribution, add `supersedes: <contribution>--<seq>` naming it.

## Checks the editor makes

- You are not an author of the contribution, and you are an editor on the ruling's date.
- The ruling binds to one scorecard file and its fingerprint, and its `role` and `round` equal that scorecard's.
- The item is a check in that scorecard's combined checks, a dimension of a Technical report scorecard, or `type` or `authors` for an update. A Note's or Tutorial's dimensions never block, so a ruling on one is refused.
- The reason is 30 to 2000 characters. It says why, in words a reader can check against the evidence.
- `editor` is `{ handle, name, kind }`, and `kind` is `person` or `ai-stand-in`, copied from your entry in the editors file.
- The date is the day you make the ruling, and it is not after today.
- You rule within 5 working days of the request. An overdue case goes to the owner, and it never passes by default.

## Made by the AI stand-in

If the AI stand-in made this ruling, its `kind` is `ai-stand-in`. Keep this line in the pull request and in its commit message, and delete it otherwise:

This ruling was produced by the AI stand-in (decision 22), pushed by the owner.

## The case

Link the appeal comment, the split or the update this ruling answers.
