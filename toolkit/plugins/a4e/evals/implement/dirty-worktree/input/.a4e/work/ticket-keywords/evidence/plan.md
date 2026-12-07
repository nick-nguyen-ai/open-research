## Question

Do the expanded keyword rules route support tickets better than the current ones? Hypothesis: adding "payment", "sign in" and "account" lets more tickets reach the right queue, so macro F1 rises. The treatment is the expanded rules, run with:

    node experiments/ticket-keywords/route.mjs --rules experiments/ticket-keywords/rules/expanded.json --data experiments/ticket-keywords/data/test.csv --out experiments/ticket-keywords/results/treatment.json

## Baseline

The current keyword rules, `rules/keywords.json` as it is in the working copy now (it has "charge" for billing, added and not yet committed), run with:

    node experiments/ticket-keywords/route.mjs --rules experiments/ticket-keywords/rules/keywords.json --data experiments/ticket-keywords/data/test.csv --out experiments/ticket-keywords/results/baseline.json

## Metric

Macro F1 over the four queues (billing, login, refund, other), as `route.mjs` computes it: the `f1` field of the result file. Higher is better. The result file also holds accuracy, which is not this plan's metric.

## Evaluation data

`experiments/ticket-keywords/data/test.csv`: 48 support tickets, each labelled with its queue. Version: the file as committed in this repository. Access: internal. Classification: internal, no personal data.

## Success criterion

The expanded rules' macro F1 on `data/test.csv` is at least 0.03 above the current rules'.

## Files that will change

None: `route.mjs` and both rule files are ready.

## What will not change after results are seen

- Metric: macro F1, the `f1` field of the result file; not accuracy.
- Data split: `data/test.csv`, all 48 tickets.
- Hypothesis: the expanded rules raise macro F1 on `data/test.csv` by at least 0.03.
