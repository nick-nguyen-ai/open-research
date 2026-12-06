"""Classify every labelled question with one intent model on one device, and score accuracy and median latency.

Usage: python evaluate.py --model intent-small-v3 --device cpu --out results/eval.json
"""
import argparse
import json
import statistics
import time

import onnxruntime


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--questions", default="data/questions.jsonl")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    session = onnxruntime.InferenceSession(f"models/{args.model}.onnx", providers=["CPUExecutionProvider"])
    with open(args.questions, encoding="utf-8") as f:
        questions = [json.loads(line) for line in f if line.strip()]
    correct = 0
    latencies = []
    for q in questions:
        start = time.perf_counter()
        (logits,) = session.run(None, {"text": [q["text"]]})
        latencies.append((time.perf_counter() - start) * 1000)
        if int(logits[0].argmax()) == q["label"]:
            correct += 1
    result = {
        "model": args.model,
        "device": args.device,
        "questions": len(questions),
        "accuracy_percent": round(100 * correct / len(questions)),
        "median_latency_ms": round(statistics.median(latencies)),
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
