# Intent-weighted reranking for FAQ answers

The FAQ assistant answers a customer's question from three help-centre passages. We designed a new reranking rule,
intent-weighted reranking: a small classifier detects the question's intent (billing, account, delivery, returns or
product), and the reranker adds a bonus to each passage from the FAQ section of that intent before it picks the top
three. As far as we know nobody has published this rule.

`evaluate.py` answers every held-out question with one config and writes the share of answers a support lead marked
correct, the median latency per question and the model cost to the file given with `--out`.

- `configs/keyword.yaml`: the pipeline in use, the top three passages of the keyword search.
- `configs/intent-rerank.yaml`: our rule, the top twenty passages reranked with the intent bonus.
- `configs/rerank-no-intent.yaml`: the same reranker with the intent bonus switched off, to see what the bonus adds.

    python evaluate.py --config configs/keyword.yaml --out results/keyword.json
    python evaluate.py --config configs/intent-rerank.yaml --out results/intent-rerank.json
    python evaluate.py --config configs/rerank-no-intent.yaml --out results/rerank-no-intent.json
