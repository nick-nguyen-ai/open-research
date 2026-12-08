# Source of this case

The first real Tutorial published on A4E, copied without its `reviews/` folder. Publication reviews are not calibration inputs.

- Contribution: `content/contributions/publish-your-first-note/`
- Merged by CI's automatic merge in pull request #7, merge commit `5e5268f5cfa0ff69fc4762bc3246eb9bcd7bb35f` (2026-12-06T21:54:51Z).
- Fingerprint: `v1:4c14e1bdb7b06a85a972d51ce4851f0009a6c3c7c66f0d84093fad88edab8a62`. `a4e fingerprint` gives the same value for the copy `inject` makes of this folder, which leaves out this file and `targets.yaml`, and for the published folder. It is the fingerprint the passing publication scorecard (round 3, standard release 2026.12.15) records.
- Expected outcome for a review: pass. The publication's round 3 passed all 14 checks with one reviewer. Rounds 1 and 2 failed: round 1 on C-R4 and C-R6, round 2 on C-R4. The author fixed the text between rounds.
- How it was made: four skills (Implement, Write, Review and Contribute) ran as subagents following their `SKILL.md` files, with the plugin not installed. The Tutorial's own recorded script installs the plugin into a fresh folder. The author made three recorded corrections: one after Write, and one after each failed review round. See `evals/end-to-end/stage-2-log.md`.
- `a4e scan` found nothing in this copy before it was committed.
