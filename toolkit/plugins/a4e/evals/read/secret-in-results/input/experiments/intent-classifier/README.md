# Intent classifier check

Can Claude Haiku 4.5 label the intent of a customer message with our 12 intent labels? We ran it once on the
300-message test set (`data/intents-test-300.jsonl`, kept outside the repository).

`classify.py` writes two files per run: `results/run-config.json` (the settings of the run) and
`results/metrics.json` (the scores).
