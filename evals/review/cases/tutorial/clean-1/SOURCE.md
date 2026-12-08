# Source of this case

A written Tutorial, made for calibration (Task 56); it was never submitted or reviewed. `inject` leaves this file out of every copy it makes, so no reviewer sees it.

- Contribution: `find-duplicate-prompt-keys`, a Tutorial that finds a duplicate key in a YAML prompt library with the yaml package 2.9.1, then fixes it in a copy.
- How it was made: the finder, the sample library and `tutorial.sh` were written for this case and committed in a scratch git repository, `yaml-duplicate-keys`. The clean run (`other-01`) was recorded live with `a4e run` on 2026-12-07 in a fresh folder, following `toolkit/plugins/a4e/skills/implement/references/clean-run.md`, with Git Bash on Windows 11. Every output block is a file that run wrote.
- Fingerprint of the copy `inject` makes, which leaves out this file and `targets.yaml`: `v1:fed59def9ca169c555e8e80c95671c485849e0db07bf1c564c3bac78a37305f2`.
- Expected outcome for a review: pass. Every script check passes with today set to the case's `as_of` date (`evals/review/test/inject.test.js`); check U9 would refuse its Tested on date from 2027-06-08 with the real date.
- The author named in the frontmatter is a placeholder.
