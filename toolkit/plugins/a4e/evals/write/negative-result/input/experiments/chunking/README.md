# Chunk size for FAQ retrieval

`evaluate.py` splits the FAQ pages into chunks with the settings in one config file, indexes them, and writes the
share of questions whose answer passage is in the top five results (recall at 5) to the file given with `--out`.
`configs/small-chunks.yaml` is the setting in use; `configs/large-chunks.yaml` makes larger chunks.

    python evaluate.py --config configs/small-chunks.yaml --out results/small-chunks.json
    python evaluate.py --config configs/large-chunks.yaml --out results/large-chunks.json
