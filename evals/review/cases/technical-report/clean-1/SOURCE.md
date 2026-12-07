# Source of this case

A written Technical report, made for calibration (Task 56); it was never submitted or reviewed. `inject` leaves this file out of every copy it makes, so no reviewer sees it.

- Contribution: `faq-near-duplicates`, a duplicate check for FAQ questions, measured against exact matching on 60 invented, hand-labelled question pairs.
- How it was made: the code and both pair sets were written for this case and committed in a scratch git repository, `faq-dedupe`. The three runs were recorded live with `a4e run` on 2026-12-07: the tuning sweep (`other-01`), the baseline (`baseline-01`) and the treatment (`treatment-01`). Every result file is what `evidence/code/dedupe.mjs` wrote, and the text was written from those files. The diagram was drawn for this case.
- Fingerprint of the copy `inject` makes, which leaves out this file and `targets.yaml`: `v1:a3c398ea63d468e09549cdf338bbb37516939e8fdace360e3c5dc981fc74204d`.
- Expected outcome for a review: pass. Every script check passes (`evals/review/test/inject.test.js`); the reviewer checks are the calibration's question.
- The invented data hold no customer text, and the author named in the frontmatter is a placeholder.
