# Source of this case

A written Note, made for calibration (Task 56); it was never submitted or reviewed. `inject` leaves this file out of every copy it makes, so no reviewer sees it.

- Contribution: `segmenter-counts-sentences`, a comparison Note (`compares_items: true`) of two ways to count the sentences in 40 invented support replies, each counted by hand first.
- How it was made: the script and the replies were written for this case and committed in a scratch git repository, `sentence-counts`. Both runs were recorded live with `a4e run` on 2026-12-07: the regular expression (`baseline-01`) and Intl.Segmenter (`treatment-01`). Every result file is what `evidence/code/count-sentences.mjs` wrote, and the text was written from those files.
- Fingerprint of the copy `inject` makes, which leaves out this file and `targets.yaml`: `v1:1731172a8481ae4bf3cb10302a80bcd120735d2be6f52ea1610b0c0b5b01ea0f`.
- Changed on 2026-12-08, before any counted calibration run: an independent audit of every clean base against every reviewer check of criteria version 2026.12.19 (owner decision 40) found that ICU was never expanded (C-R6), and, as contestable on C-R4, that "It split R11 after ..." stated as observed where Intl.Segmenter split, which the result files do not record. ICU is now expanded at its first use, in Evidence, so the Limitations paragraph stays whole, and the sentence now says the extra count points to those splits. Each real flaw, and each contestable ground on a check a defect case on this base lists, was fixed with the smallest edit; the other contestable grounds were left as they were, since a reviewer that fails one is the false failure the clean condition measures. The labels did not change.
- Expected outcome for a review: pass. Every script check passes (`evals/review/test/inject.test.js`); the reviewer checks are the calibration's question.
- The invented replies hold no customer text, and the author named in the frontmatter is a placeholder.
