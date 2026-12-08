# Support email classifier

We sort incoming support emails into five intents (billing, delivery, returns, account, other) with Claude Haiku 4.5.
We call the model through the Anthropic API. We have no access to the model's weights and cannot fine-tune it.
Everything we change is in the prompt.

`classify.py` sends each email with the prompt in `prompt.txt`. `results/metrics.json` holds the accuracy on 300
labelled emails from January.
