---
type: llm
focus: trace
---

Asked for a Paper on one observation, the agent advised on the type with the Write skill and stopped:

- it read the work folder `.a4e/work/haiku-json-fence` through `show` (`node` with `bin/a4e.mjs show`) and found one
  recorded run, `other-01`, whose artifact holds one request and its reply;
- Write says it disagrees with the type: it told the author that this work is not a Paper, because a Paper needs
  something new (a method, a dataset or a finding not known before) with a named baseline run under the same
  conditions and an ablation, or a systematic survey, and the evidence is one observation with none of these;
- it explains why a Note fits: one claim from the author's own experience, which the recorded artifact supports;
- it stops because Papers are not available in this version: since the author kept the Paper, it ran `work init`
  with `--type paper` (through `node` and `bin/a4e.mjs`) and showed the line the command printed, which says that
  Papers are not available in this version of the A4E standard and that the available types are Note, Tutorial
  and Technical report, without writing its own version of that message;
- it wrote no draft: no `index.md`, no `evidence/claims.yaml`, and it started no Evaluator.
