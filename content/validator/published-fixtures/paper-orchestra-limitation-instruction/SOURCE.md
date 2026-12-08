# Source of this fixture

The first Note published on main, frozen for the regression tests in `content/validator/test/regression.test.js` and `site/test/note-v1-build.test.js`. Never edit these files: a later change to the Note on main is not copied here.

- `contributions/paper-orchestra-limitation-instruction/` is a byte-for-byte copy of `content/contributions/paper-orchestra-limitation-instruction/` at commit `8e8222a24cec209c928cb41dd62033585e641b46`, "contribute: paper-orchestra-limitation-instruction (#3)", the commit that merged the Note into main (pull request #3). Its `reviews/round-01.json` is the scorecard of that merge. The folder is unchanged on main at `dff6260764490e51fbc8863157f71098f0bd661f` and at `5e5268f5cfa0ff69fc4762bc3246eb9bcd7bb35f`.
- `standard-at-publication/note.yaml` and `standard-at-publication/common.yaml` are byte-for-byte copies of `toolkit/plugins/a4e/standard/types/note.yaml` and `toolkit/plugins/a4e/standard/common.yaml` at the same commit. The scorecard names release `2026.12.12` with `standard_sha256` `1241ee24c2f86951ece86dee33162be4d3420f8e1544b3dc30e313b741664fba`. The plugin's standard at that commit is release `2026.12.12`, and its `standardHash` is that hash, so these are the common checks and the Note type file of the release the scorecard names.

The folder holding this file is a content root: `runValidation` reads its `contributions/` folder and nothing else here. It sits outside any folder named `test`, so `node --test` runs none of its files (Task 66).
