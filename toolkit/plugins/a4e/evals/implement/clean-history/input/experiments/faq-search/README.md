# FAQ search

Finds the help-centre answer for a customer question by word overlap with each answer's title and text.

The evaluation asks the 10 questions in `data/questions.jsonl` and counts how often the top answer is the expected
one (hit rate at 1).

Run from this folder:

    python evaluate.py --questions data/questions.jsonl --out results/scores.json

The script uses only the Python standard library and needs no network access.
