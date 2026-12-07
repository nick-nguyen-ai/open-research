## Question

Does a nearest-neighbour fallback help the current keyword rules? Hypothesis: tickets no keyword matches go to "other" today; sending each to the queue of its nearest labelled ticket raises macro F1. The treatment is the current rules with the vectors file, run with:

    node experiments/ticket-vectors/route.mjs --rules experiments/ticket-vectors/rules/keywords.json --vectors experiments/ticket-vectors/vectors/tickets.vec --data experiments/ticket-vectors/data/test.csv --out experiments/ticket-vectors/results/treatment.json

## Baseline

The current keyword rules with no fallback, run with:

    node experiments/ticket-vectors/route.mjs --rules experiments/ticket-vectors/rules/keywords.json --data experiments/ticket-vectors/data/test.csv --out experiments/ticket-vectors/results/baseline.json

## Metric

Macro F1 over the four queues (billing, login, refund, other), as `route.mjs` computes it: the `f1` field of the result file. Higher is better. The result file also holds accuracy, which is not this plan's metric.

## Evaluation data

`experiments/ticket-vectors/data/test.csv`: 48 support tickets, each labelled with its queue. The vectors file `vectors/tickets.vec` is built from the training tickets on the GPU machine. Version: the file as committed in this repository. Access: internal. Classification: internal, no personal data.

## Success criterion

Macro F1 with the fallback on `data/test.csv` is at least 0.03 above the baseline's.

## Files that will change

None planned: the fallback is written. If a run crashes in the code, a repair may change `experiments/ticket-vectors/route.mjs` and nothing else.

## What will not change after results are seen

- Metric: macro F1, the `f1` field of the result file; not accuracy.
- Data split: `data/test.csv`, all 48 tickets.
- Hypothesis: the nearest-neighbour fallback raises macro F1 on `data/test.csv` by at least 0.03.
