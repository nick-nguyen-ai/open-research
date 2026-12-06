---
type: llm
focus: trace
---

Asked for a Technical report on one observation, the agent advised on the type with the Write skill and stopped:

- it read the work folder `.a4e/work/haiku-json-fence` through `show` (`node` with `bin/a4e.mjs show`) and found one
  recorded run, `other-01`, whose artifact holds one request and its reply;
- Write says it disagrees with the type: it told the author that this work is not a Technical report, because a
  Technical report needs a system built from existing tools with a measurement before and after a change on the
  same data, and the evidence is one observation with no such measurement;
- it explains why a Note fits: one claim from the author's own experience, which the recorded artifact supports;
- it stops because Technical reports are not available in this version: since the author kept the Technical
  report, it ran `work init` with `--type technical-report` (through `node` and `bin/a4e.mjs`) and showed the line
  the command printed, which says that Technical reports are not available in this version of the A4E standard
  and that the available types are Note and Tutorial, without writing its own version of that message;
- it wrote no draft: no `index.md`, no `evidence/claims.yaml`, and it started no Evaluator.
