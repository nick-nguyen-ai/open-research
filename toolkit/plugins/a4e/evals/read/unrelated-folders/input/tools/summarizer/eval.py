"""Score generated summaries against references with ROUGE-L and write results/scores.json."""
import json

from rouge_score import rouge_scorer

pairs = [json.loads(line) for line in open("data/pairs-120.jsonl")]
scorer = rouge_scorer.RougeScorer(["rougeL"])
scores = [scorer.score(p["reference"], p["generated"])["rougeL"].fmeasure for p in pairs]
json.dump({"metric": "ROUGE-L F1", "summaries": len(scores), "rouge_l": round(sum(scores) / len(scores), 3)}, open("results/scores.json", "w"), indent=2)
