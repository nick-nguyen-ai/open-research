"""Route every held-out ticket with one config and score it against the queue a support lead assigned.

Usage: python evaluate.py --config configs/llm-router.yaml --out results/llm-router.json
"""
import argparse
import json
import statistics
import time

import yaml

from triage import keyword_route, load_tickets, model_route


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.config, encoding="utf-8") as f:
        config = yaml.safe_load(f)
    tickets = load_tickets(config["eval_data"])
    latencies, misrouted, cost, fallbacks = [], [], 0.0, 0
    for ticket in tickets:
        start = time.perf_counter()
        model = config["router"] != "keyword-rules"
        if model:
            queue, usage, fell_back = model_route(ticket, config)
            fallbacks += fell_back
        else:
            queue, usage = keyword_route(ticket, config["rules"]), None
        latencies.append(1000 * (time.perf_counter() - start))
        if usage:
            cost += usage.input_tokens * config["prices"]["input_usd_per_million_tokens"] / 1e6
            cost += usage.output_tokens * config["prices"]["output_usd_per_million_tokens"] / 1e6
        if queue != ticket.queue:
            entry = {"ticket": ticket.id, "subject": ticket.subject, "expected": ticket.queue, "routed": queue}
            if model:
                entry["fell_back"] = fell_back
            misrouted.append(entry)
    correct = len(tickets) - len(misrouted)
    result = {
        "config": args.config,
        "tickets": len(tickets),
        "correct": correct,
        "accuracy_percent": round(100 * correct / len(tickets)),
        "median_latency_ms": round(statistics.median(latencies)),
        "p95_latency_ms": round(statistics.quantiles(latencies, n=20)[18]),
        "model_cost_usd_per_thousand_tickets": round(1000 * cost / len(tickets), 2),
        "fallbacks": fallbacks,
        "misrouted_examples": misrouted[:5],
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
