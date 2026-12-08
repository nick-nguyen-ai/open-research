# Low-rank adapters for support intent classification

## Abstract

We fine-tune small low-rank adapters on an open-weight language model to sort support emails into intents, and
compare them with prompting the same model.

## 1 Introduction

Prompting a model is quick to change, but its accuracy on a narrow task can stall. Fine-tuning a few added weights is
a cheap alternative when the model's weights are at hand.

## 2 Data

Table 1: 4,000 support emails in English, labelled with five intents: 3,200 for training and 800 for testing.

## 3 Method

### 3.1 Adapter training

We add LoRA adapters of rank 8 to the attention layers of an open-weight 8-billion-parameter model and train them on
the 3,200 training emails for three epochs. Training the adapters needs access to the model's weights and a GPU with
at least 24 GB of memory.

### 3.2 Prompting baseline

The baseline prompts the same model, without adapters, with the five intents and one example of each.

## 4 Results

Table 2: Accuracy on the 800 test emails.

| Method | Accuracy |
|---|---|
| Prompting, no adapters | 84% |
| LoRA adapters | 91% |

## 5 Limitations

One data set, in English, one model and one training run.
