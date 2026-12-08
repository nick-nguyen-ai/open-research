# Maintainer checklist

Editors and the owner follow these steps; `docs/governance.md` holds the rules.

## Releasing a standard version

1. Calibrate the candidate with `npm run calibrate`: a copy of `standard/` or the plugin's own, its `version.json` already at the new version.
2. Commit the calibration report under `evals/review/reports/`.
3. Bump the versions: copy the calibrated candidate into the plugin unchanged; set the plugin's version to match.
4. Add the release entry to `releases.json`, with `final: false` and the report's path.
5. Mark that entry `final: true` at the stage boundary, instead of adding another entry.
6. Confirm the report names that entry's own `standard_sha256`. If a file under `standard/` changed since calibration, calibrate again.

With the plugin's own, do steps 3 and 4 first, with `calibration_report: null`; after the run, do step 2, then set `calibration_report` and `calibration_required_from`.

Merge it by hand; authors update their plugin.

## Handling a case within 5 working days

Rule on each case with `docs/PULL_REQUEST_TEMPLATE/ruling.md`, in its own pull request.

- **Appeal.** The author posts `docs/PULL_REQUEST_TEMPLATE/appeal.md` as a comment. Rule with `trigger: appeal` on the scorecard and item it names.
- **Split.** Two reviewers of a Technical report disagree on a must-pass check. Rule with `trigger: reviewer-split` on that check.
- **Update approval.** A pull request changes the type or authors. Rule with `trigger: update` on the new version's latest scorecard.
- **Discrepancies and verifications** are handled from Stage 5 (owner decision 25). Until then, a reader who disagrees comments on the pull request and tags the owner.
- Never rule on a contribution you author, in the pull request or on main. From Stage 5, standing aside after verifying it or filing a discrepancy is the owner's open call.
- A ruling pull request made by the AI stand-in says "produced by the AI stand-in (decision 22), pushed by the owner".

## Overdue cases

Escalate an overdue case to the owner on its pull request; it never passes by default.

## Appointing and removing editors

- To appoint an editor, add an entry to `content/governance/editors.yaml` with `handle`, `name`, `kind` and `since`. `kind` is `person` or `ai-stand-in`, and `since` is the first day.
- To remove an editor, set `until` to the last day; never delete the entry, as earlier rulings stay valid only while it exists.
- CI reads the editors file from main, so an editor rules only once their entry is merged.

## Sanctions

- For misconduct, make a misconduct ruling with `sanction: remove-stars`.
- For fabricated evidence, also make a fail ruling on the affected must-pass check.
- A person's second confirmed case goes to the owner, who may suspend their publishing.

## Merging by hand

These pull requests never merge automatically; an editor merges each by hand after CI passes.

- `content/records/rulings/**`: check that it adds one ruling and changes no earlier one.
- `content/governance/**`: check that it adds or ends entries and deletes none.
- The standard, the checks, the governance documents, and every other path outside `toolkit/plugins/a4e/checks/auto-merge-paths.json`.
