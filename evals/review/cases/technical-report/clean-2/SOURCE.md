# Source of this case

A second written Technical report, made for calibration in Task 56 fix round 1; it was never submitted or reviewed. It is a development base, so a miss on its cases may lead to a check being reworded. `inject` leaves this file and `targets.yaml` out of every copy it makes, so no reviewer sees them.

- Contribution: `helpdesk-ticket-routing`, a router that sends IT helpdesk tickets to a team by similarity to team centroids, measured against keyword rules on 48 invented, hand-labelled tickets.
- How it differs from `cases/technical-report/clean-1`: another workflow (routing tickets to one of four teams, not flagging duplicate pairs), other data (invented helpdesk tickets in three sets: training, tuning and evaluation) and other numbers.
- How it was made: the code and the three ticket sets were written for this case and committed in a scratch git repository, `ticket-router`. The report states its success criterion and its rule for choosing the margin as fixed before the evaluation. For this fixture they were written after trial runs of both methods on the three ticket sets, so that statement belongs to the fixture and is not a record of the order of work. The three runs were recorded live with `a4e run` on 2026-12-07: the margin sweep (`other-01`), the baseline (`baseline-01`) and the treatment (`treatment-01`). Every result file is what `evidence/code/route.mjs` wrote, and the text was written from those files. The diagram was drawn for this case.
- Fingerprint of the copy `inject` makes, which leaves out this file and `targets.yaml`: `v1:c4d3d2e381bea4adf1c3f092ab3faa72be500345ad03588147af2b4e02d0b702`.
- Expected outcome for a review: pass. Every script check passes (`evals/review/test/inject.test.js`); the reviewer checks are the calibration's question.
- The invented tickets hold no staff or customer text, and the author named in the frontmatter is a placeholder.
