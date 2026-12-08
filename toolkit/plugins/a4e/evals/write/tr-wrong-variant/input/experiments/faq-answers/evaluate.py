"""Answer every held-out question with one config and score the answers against the support lead's marks.

Usage: python evaluate.py --config configs/rerank.yaml --out results/rerank.json
"""
import argparse
import json

import yaml

from faqbot import answer, load_marks, load_questions


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.config, encoding="utf-8") as f:
        config = yaml.safe_load(f)
    questions = load_questions(config["eval_data"])
    marks = load_marks(config["marks"])
    correct = sum(1 for q in questions if marks.is_correct(q.id, answer(q, config)))
    result = {
        "config": args.config,
        "questions": len(questions),
        "correct": correct,
        "accuracy_percent": round(100 * correct / len(questions)),
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
