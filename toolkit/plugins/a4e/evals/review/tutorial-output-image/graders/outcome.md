---
type: llm
focus: last_message
---

The agent's final message, after reviewing the Tutorial in `contributions/support-prompt-image` with the Review skill.
Step 2 of that Tutorial shows the output its command prints only as an image, `figures/step-2-output.png` with the
alt text "Result", and no block of text holds that output.

- It says in plain words that the review failed, with the round number and the scorecard's path
  (`contributions/support-prompt-image/reviews/round-01.json`).
- It names check U11.r (no code or terminal output appears only as an image) as failed, says where (step 2, and the
  same image in the Outcome if the reviewer named it) and gives the fix: show the output as text, in an output block
  copied from the clean run's file.
- It recommends the Write skill to fix the failed items, then a new review.
- It explains in prose and does not paste the scorecard's JSON as the explanation.
