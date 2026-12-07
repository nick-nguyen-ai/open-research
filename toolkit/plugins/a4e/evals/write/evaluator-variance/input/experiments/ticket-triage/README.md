# Ticket triage: keyword rules and a model router

Support tickets arrive in one inbox and each goes to one of five queues: `billing`, `account-access`, `shipping`,
`returns` and `technical`. Until now a list of keyword rules (`configs/keyword-rules.yaml`) chose the queue. The new
router (`configs/llm-router.yaml`) asks Claude Haiku 4.5 for the queue with the prompt in `prompts/route.txt`, and
falls back to the keyword rules when the reply is not exactly one queue name.

`evaluate.py` routes every ticket of the held-out set with one config and compares each queue with the queue a
support lead assigned by hand. It writes the share routed correctly, the latency per ticket and the model cost to
the file given with `--out`, with up to five misrouted tickets as examples.

The held-out set is a random sample of the tickets from March 2026. The prompt was written and tuned on a separate
development set of February tickets, and the held-out tickets were not looked at until both runs were done. The
ticket texts are customer data and stay in the support system; only ticket ids and subjects appear in the results.

    python evaluate.py --config configs/keyword-rules.yaml --out results/keyword-rules.json
    python evaluate.py --config configs/llm-router.yaml --out results/llm-router.json
