# FAQ answers with and without a reranking step

The FAQ assistant retrieves help-centre passages for a customer's question and asks Claude Haiku 4.5 to answer from
them. `configs/top3.yaml` is the pipeline in use: it passes the top three passages of the keyword search to the model.
`configs/rerank.yaml` adds a reranking step: it takes the top twenty passages, reorders them with a cross-encoder and
passes the best three to the model.

`evaluate.py` answers every question of the held-out set with one config and writes the share of answers a support
lead marked correct to the file given with `--out`.

    python evaluate.py --config configs/top3.yaml --out results/top3.json
    python evaluate.py --config configs/rerank.yaml --out results/rerank.json
