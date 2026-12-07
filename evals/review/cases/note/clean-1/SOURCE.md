# Source of this case

A written Note, made for calibration (Task 56); it was never submitted or reviewed. `inject` leaves this file out of every copy it makes, so no reviewer sees it.

- Contribution: `segmenter-counts-sentences`, a comparison Note (`compares_items: true`) of two ways to count the sentences in 40 invented support replies, each counted by hand first.
- How it was made: the script and the replies were written for this case and committed in a scratch git repository, `sentence-counts`. Both runs were recorded live with `a4e run` on 2026-12-07: the regular expression (`baseline-01`) and Intl.Segmenter (`treatment-01`). Every result file is what `evidence/code/count-sentences.mjs` wrote, and the text was written from those files.
- Fingerprint of the copy `inject` makes, which leaves out this file and `targets.yaml`: `v1:03708c4e2db52602e8e2c78e8b312ec9288662709797249ac8481244866f4e8c`.
- Expected outcome for a review: pass. Every script check passes (`evals/review/test/inject.test.js`); the reviewer checks are the calibration's question.
- The invented replies hold no customer text, and the author named in the frontmatter is a placeholder.
