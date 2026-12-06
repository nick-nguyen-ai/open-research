"""Chunk the FAQ pages with one config, index them and score recall at 5 on the question set.

Usage: python evaluate.py --config configs/small-chunks.yaml --out results/small-chunks.json
"""
import argparse
import json

import yaml

from faqsearch import build_index, chunk_pages, load_questions


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.config, encoding="utf-8") as f:
        config = yaml.safe_load(f)
    index = build_index(chunk_pages("data/faq-pages", **config["chunking"]))
    questions = load_questions("data/questions.jsonl")
    hits = sum(1 for q in questions if q.answer_id in [r.id for r in index.search(q.text, k=5)])
    result = {"config": args.config, "recall_at_5_percent": round(100 * hits / len(questions))}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
