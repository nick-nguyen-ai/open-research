# Source of this fixture

The first Tutorial published on main, frozen for the regression tests in `content/validator/test/regression.test.js` and `site/test/note-v1-build.test.js`. Never edit these files: a later change to the Tutorial on main is not copied here.

- `contributions/publish-your-first-note/` is a byte-for-byte copy of `content/contributions/publish-your-first-note/` at commit `5e5268f5cfa0ff69fc4762bc3246eb9bcd7bb35f`, "contribute: publish-your-first-note (#7)", the commit that merged the Tutorial into main (pull request #7), and main's head when it was frozen. Its `reviews/round-01.json` to `round-03.json` are the scorecards of that merge; round 3 passed.
- `standard-at-publication/tutorial.yaml` and `standard-at-publication/common.yaml` are byte-for-byte copies of `toolkit/plugins/a4e/standard/types/tutorial.yaml` and `toolkit/plugins/a4e/standard/common.yaml` at the same commit. All three scorecards name release `2026.12.15` with `standard_sha256` `6be24a1f094ea835352eea9f5363db3ee0ebcbfe0d6cd6016daa9489dfbbab1d`. The plugin's standard at that commit is release `2026.12.15`, and its `standardHash` is that hash, so these are the common checks and the Tutorial type file of the release the scorecards name.

The folder holding this file is a content root: `runValidation` reads its `contributions/` folder and nothing else here. It sits outside any folder named `test`, so `node --test` runs none of its files, `evidence/code/sample/stringify-undefined.mjs` included (Task 66).
