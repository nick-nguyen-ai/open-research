"""Answer every held-out question with one config and score the answers against the support lead's marks.

Usage: python evaluate.py --config configs/intent-rerank.yaml --out results/intent-rerank.json
"""
import argparse
import json
import statistics
import time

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
    latencies, wrong, cost = [], [], 0.0
    for q in questions:
        start = time.perf_counter()
        reply = answer(q, config)
        latencies.append(1000 * (time.perf_counter() - start))
        cost += reply.cost_usd
        if not marks.is_correct(q.id, reply.text):
            wrong.append({"question": q.id, "text": q.text, "intent": reply.intent, "expected_section": marks.section(q.id)})
    correct = len(questions) - len(wrong)
    result = {
        "config": args.config,
        "questions": len(questions),
        "correct": correct,
        "accuracy_percent": round(100 * correct / len(questions)),
        "median_latency_ms": round(statistics.median(latencies)),
        "model_cost_usd_per_thousand_questions": round(1000 * cost / len(questions), 2),
        "wrong_examples": wrong[:5],
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
