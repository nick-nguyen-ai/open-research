"""Map the column names of one vendor export to the internal schema and score them against the analyst's mapping.

Usage: python map_columns.py --config configs/prompt.yaml --out results/prompt.json
"""
import argparse
import json
import time

import yaml

from mapping import load_checked, lookup_map, model_map, read_header


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    with open(args.config, encoding="utf-8") as f:
        config = yaml.safe_load(f)
    columns = read_header(config["export"])
    checked = load_checked(config["checked"])
    start = time.perf_counter()
    if config["mapper"] == "lookup":
        mapped, cost = lookup_map(columns, config["table"]), 0.0
    else:
        mapped, cost = model_map(columns, config)
    seconds = time.perf_counter() - start
    wrong = [{"column": c, "expected": checked[c], "mapped": mapped.get(c)} for c in columns if mapped.get(c) != checked[c]]
    result = {
        "config": args.config,
        "columns": len(columns),
        "mapped_correctly": len(columns) - len(wrong),
        "accuracy_percent": round(100 * (len(columns) - len(wrong)) / len(columns)),
        "seconds_per_export": round(seconds),
        "model_cost_usd_per_export": round(cost, 2),
        "wrong": wrong,
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    main()
