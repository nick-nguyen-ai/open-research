## Question

Does stripping plural endings before matching help the current keyword rules? Hypothesis: tickets that say "invoices", "passwords" or "refunds" miss the singular keywords today, so stemming raises macro F1. The treatment is the current rules with `--stem` (the stemming in `stem.mjs`, written for this test and not yet run), run with:

    node experiments/ticket-stemming/route.mjs --rules experiments/ticket-stemming/rules/keywords.json --stem --data experiments/ticket-stemming/data/test.csv --out experiments/ticket-stemming/results/treatment.json

## Baseline

The current keyword rules without stemming, run with:

    node experiments/ticket-stemming/route.mjs --rules experiments/ticket-stemming/rules/keywords.json --data experiments/ticket-stemming/data/test.csv --out experiments/ticket-stemming/results/baseline.json

## Metric

Macro F1 over the four queues (billing, login, refund, other), as `route.mjs` computes it: the `f1` field of the result file. Higher is better. The result file also holds accuracy, which is not this plan's metric.

## Evaluation data

`experiments/ticket-stemming/data/test.csv`: 36 support tickets, each labelled with its queue. Version: the file as committed in this repository. Access: internal. Classification: internal, no personal data.

## Success criterion

Macro F1 with `--stem` on `data/test.csv` is at least 0.03 above the baseline's.

## Files that will change

None planned: the stemming is written. If a run crashes in the new code, a repair may change `experiments/ticket-stemming/stem.mjs` and nothing else.

## What will not change after results are seen

- Metric: macro F1, the `f1` field of the result file; not accuracy.
- Data split: `data/test.csv`, all 36 tickets.
- Hypothesis: stemming raises macro F1 on `data/test.csv` by at least 0.03.
