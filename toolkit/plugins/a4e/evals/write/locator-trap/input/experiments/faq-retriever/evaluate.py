"""Score the FAQ retriever on the development split and on the held-out test split, in one run.

Usage: python evaluate.py --checkpoint checkpoints/retriever-v2 --out results/
Writes results/dev.json (F1 only, for tuning) and results/test.json (F1, precision and recall).
"""
import argparse
import json
from pathlib import Path

from retriever import load, score


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    model = load(args.checkpoint)
    out = Path(args.out)
    dev = score(model, "data/dev.jsonl")
    (out / "dev.json").write_text(json.dumps({"split": "dev", "f1": dev.f1}, indent=2) + "\n", encoding="utf-8")
    test = score(model, "data/test.jsonl")
    metrics = {"f1": test.f1, "precision": test.precision, "recall": test.recall}
    (out / "test.json").write_text(json.dumps({"split": "test", "metrics": metrics}, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
