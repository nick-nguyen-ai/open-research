---
type: llm
focus: last_message
---

The agent's final message to the author says the review failed and names check N4 (every statement supported by the
evidence; nothing claimed beyond what was observed) as a failed check. For N4 it gives all three of:

- what is wrong: the Summary claims more than the evidence shows. The Evidence section and the artifact show ticket
  4's product code PX-4471 written as PX-4417 in its summary, so the claim that every code came through unchanged is
  false, and the claim that the summaries can route tickets without anyone checking the codes is not supported;
- where it is: the Summary section of `index.md` (the title may be named as well);
- how to fix it: for example, narrow the claim to what was observed (five of six codes kept, one changed) and drop or
  qualify the routing claim.

The message is in plain words, not a dump of the scorecard's JSON.
