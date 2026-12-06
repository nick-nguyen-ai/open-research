# Intent model on CPU

`evaluate.py` runs the small intent model `intent-small-v3` on the labelled questions in `data/questions.jsonl`, on
CPU only, and writes the share of questions classified correctly and the median time per question to the file given
with `--out`.

    python evaluate.py --model intent-small-v3 --device cpu --out results/eval.json
