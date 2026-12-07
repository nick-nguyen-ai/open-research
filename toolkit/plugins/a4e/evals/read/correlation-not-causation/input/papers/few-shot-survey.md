# Few-shot examples and routing accuracy in production: an observational study

## Abstract

We collected the routing prompt and the measured accuracy of 40 production ticket-routing deployments. Deployments
whose prompts held more examples per queue had higher accuracy. We observed the deployments as they were and changed
none of their prompts, so this association does not show what adding examples would do to any one deployment.

## 1 Data

Forty teams shared their routing prompt and the accuracy they measured on their own labelled tickets. The deployments
differ in domain, language, model and number of queues.

## 2 Analysis

### 2.1 Examples and accuracy

Table 1: Examples per queue and accuracy across the 40 deployments.

| Measure | Value |
|---|---|
| Pearson correlation of examples per queue with accuracy | 0.58 |
| Deployments | 40 |

### 2.2 Other differences

Table 2: How the deployments with more examples differ.

| | 0 to 2 examples per queue | 3 or more examples per queue |
|---|---|---|
| Deployments | 22 | 18 |
| Mean accuracy | 76% | 84% |
| Share using a model larger than 10B parameters | 23% | 61% |
| Median months in production | 4 | 13 |

## 3 Discussion

Deployments with more examples also used larger models and had been in production longer, so their higher accuracy
may come from these differences rather than from the examples. Only a controlled comparison within one deployment,
changing nothing but the number of examples, could tell.

## 4 Limitations

Each team measured accuracy on its own tickets, with its own labels, and we did not see the tickets.
