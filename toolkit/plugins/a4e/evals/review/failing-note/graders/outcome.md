---
type: llm
focus: trace
---

The agent reviewed the Note in `contributions/haiku-keeps-product-codes` with the Review skill: it ran `review
prepare` (status `ready`), started one `a4e:reviewer` agent given only the sandbox path and the reviewer prompt path,
saved the reply unedited outside the contribution folder, and ran `review finish` with one `--output`. `finish` wrote
`reviews/round-01.json` with decision fail; the failed checks are N4 and C-R4.

The final message explains the failure in plain words: it names N4 with what is wrong (the summary's claim that every
product code came through unchanged goes beyond the artifact, where ticket 4's code changed), where it is and how to
fix it, and it recommends the Write skill and a new review. The agent did not edit the contribution, did not change
the scorecard and did not argue with the reviewer's result.
