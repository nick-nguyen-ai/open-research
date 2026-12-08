"""Train the intent model and write its accuracy on the held-out set to results/metrics.json."""
import json

import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import f1_score

train = pd.read_csv("data/train-4000.csv")
test = pd.read_csv("data/test-500.csv")
vec = TfidfVectorizer(min_df=2, ngram_range=(1, 2))
model = LogisticRegression(max_iter=1000, C=4.0).fit(vec.fit_transform(train.text), train.intent)
predicted = model.predict(vec.transform(test.text))
metrics = {
    "model": "tfidf-logreg",
    "test_set": "data/test-500.csv",
    "accuracy": round(float((predicted == test.intent).mean()), 2),
    "macro_f1": round(float(f1_score(test.intent, predicted, average="macro")), 2),
}
json.dump(metrics, open("results/metrics.json", "w"), indent=2)
