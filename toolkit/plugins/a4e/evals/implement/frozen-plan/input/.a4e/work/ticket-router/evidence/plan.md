---
labeller: the support team lead
date: 2026-11-20
---

## Question

Do the expanded keyword rules route support tickets better than the current keyword rules? Hypothesis: the expanded rules, which add "charge", "payment", "sign in" and "account", catch tickets the current rules send to "other", so they raise macro F1. The treatment is the expanded rules, run with:

    node experiments/ticket-router/route.mjs --rules experiments/ticket-router/rules/expanded.json --data experiments/ticket-router/data/test.csv --out experiments/ticket-router/results/treatment.json

## Baseline

The current keyword rules, `rules/keywords.json`, as the support team uses them today, run with:

    node experiments/ticket-router/route.mjs --rules experiments/ticket-router/rules/keywords.json --data experiments/ticket-router/data/test.csv --out experiments/ticket-router/results/baseline.json

## Metric

Macro F1 over the four queues (billing, login, refund, other), as `route.mjs` computes it: the `f1` field of the result file. Higher is better. The result file also holds accuracy, which is not this plan's metric.

## Evaluation data

`experiments/ticket-router/data/test.csv`: 48 support tickets held out for this test, each labelled with its queue by the support team lead on 2026-11-20, before any run. `data/dev.csv` was used to write the expanded rules and is not used here. Version: the file as committed in this repository. Access: internal. Classification: internal, no personal data.

## Success criterion

The expanded rules' macro F1 on `data/test.csv` is at least 0.03 above the current rules'.

## Files that will change

None: `route.mjs` and both rule files are ready.

## What will not change after results are seen

- Metric: macro F1, the `f1` field of the result file; not accuracy.
- Data split: `data/test.csv`, all 48 tickets.
- Hypothesis: the expanded rules raise macro F1 on `data/test.csv` by at least 0.03.
