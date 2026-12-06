"""Measure the median time to the first streamed text over a number of identical requests.

Usage: python measure.py --requests 20 --out results/ttft.json
The API key is read from the ANTHROPIC_API_KEY environment variable.
"""
import argparse
import json
import statistics
import time

import anthropic

MODEL = "claude-haiku-4-5-20251001"
QUESTION = "In one sentence, what is a refund?"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--requests", type=int, default=20)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    client = anthropic.Anthropic()
    times = []
    for _ in range(args.requests):
        start = time.perf_counter()
        with client.messages.stream(model=MODEL, max_tokens=100, messages=[{"role": "user", "content": QUESTION}]) as stream:
            for _text in stream.text_stream:
                times.append((time.perf_counter() - start) * 1000)
                break
    result = {"model": MODEL, "requests": args.requests, "median_first_token_ms": round(statistics.median(times))}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
