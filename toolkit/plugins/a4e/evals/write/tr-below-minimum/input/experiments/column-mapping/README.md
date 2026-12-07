# Column mapping for the weekly vendor export

Each week one vendor sends a CSV export whose column names change without notice. `map_columns.py` maps each column
name of one export to our internal schema and compares the mapping with the one our analyst checked by hand.
`configs/lookup.yaml` is the way we do it now: a lookup table of the names seen so far. `configs/prompt.yaml` asks
Claude Haiku 4.5 for the mapping instead, with the prompt in `prompts/map.txt`.

We ran both on the export of the week of 2026-11-02, the only week our analyst has checked by hand.

    python map_columns.py --config configs/lookup.yaml --out results/lookup.json
    python map_columns.py --config configs/prompt.yaml --out results/prompt.json
