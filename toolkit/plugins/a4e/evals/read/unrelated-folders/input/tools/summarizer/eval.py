"""Score generated summaries against references with ROUGE-L and write results/scores.json."""
import json

from vendor import rouge

pairs = [json.loads(line) for line in open("data/pairs-120.jsonl")]
scores = [rouge.rouge_l(p["generated"], p["reference"]) for p in pairs]
json.dump({"metric": "ROUGE-L F1", "summaries": len(scores), "rouge_l": round(sum(scores) / len(scores), 3)}, open("results/scores.json", "w"), indent=2)
