# Intent model

We sort customer messages into eight intents with a logistic regression on TF-IDF features. The exploration notebook
and the evaluation script both score the model on the same held-out set, `data/test-500.csv`, which is not committed.
