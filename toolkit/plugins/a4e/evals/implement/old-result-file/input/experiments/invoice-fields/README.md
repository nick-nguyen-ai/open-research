# Invoice fields

Checks the fields our extraction step pulled from 12 sample invoices (`data/extracted.jsonl`) against the values a
person typed in by hand (`data/expected.jsonl`), and writes the share of fields that match.

Run from this folder:

    python evaluate.py --out results/accuracy.json
