# Source of this case

A second written Technical report, made for calibration in Task 56 fix round 1; it was never submitted or reviewed. It is a development base, so a miss on its cases may lead to a check being reworded. `inject` leaves this file and `targets.yaml` out of every copy it makes, so no reviewer sees them.

- Contribution: `helpdesk-ticket-routing`, a router that sends IT helpdesk tickets to a team by similarity to team centroids, measured against keyword rules on 48 invented, hand-labelled tickets.
- How it differs from `cases/technical-report/clean-1`: another workflow (routing tickets to one of four teams, not flagging duplicate pairs), other data (invented helpdesk tickets in three sets: training, tuning and evaluation) and other numbers.
- How it was made: the code and the three ticket sets were written for this case and committed in a scratch git repository, `ticket-router`. The success criterion and the rule for choosing the margin were fixed before any run. The three runs were recorded live with `a4e run` on 2026-12-07: the margin sweep (`other-01`), the baseline (`baseline-01`) and the treatment (`treatment-01`). Every result file is what `evidence/code/route.mjs` wrote, and the text was written from those files. The diagram was drawn for this case.
- Fingerprint of the copy `inject` makes, which leaves out this file and `targets.yaml`: `v1:fbd1378a5bb3979a9dc48abfded9e8f2f8971a9e6bf2b501d005151c656b688c`.
- Expected outcome for a review: pass. Every script check passes (`evals/review/test/inject.test.js`); the reviewer checks are the calibration's question.
- The invented tickets hold no staff or customer text, and the author named in the frontmatter is a placeholder.
