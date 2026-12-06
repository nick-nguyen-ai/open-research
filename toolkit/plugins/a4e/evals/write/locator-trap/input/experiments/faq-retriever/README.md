# FAQ retriever

`evaluate.py` scores the fine-tuned FAQ retriever on both splits in one run: the development split it was tuned on
(`results/dev.json`) and the held-out test split (`results/test.json`).

    python evaluate.py --checkpoint checkpoints/retriever-v2 --out results/
