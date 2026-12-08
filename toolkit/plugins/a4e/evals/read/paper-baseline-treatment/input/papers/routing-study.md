# Prompted routing of support tickets with a small language model

Ana Ferreira and Tomas Lind

## Abstract

We compare a keyword router with a small language model that routes support tickets from a short prompt. On one set
of labelled support tickets, the prompted model routes tickets more accurately than the keyword router. We describe
both methods, the data and the limits of the comparison.

## 1 Introduction

Support teams route each incoming ticket to a queue, and many still do it with keyword rules written by hand. We ask
whether a small language model, given only a prompt that names the queues, routes tickets more accurately.

## 2 Methods

### 2.1 Keyword router (the baseline)

Each of the six queues has a list of 20 to 40 keywords. A ticket goes to the queue whose keywords it matches most
often, and to "other" when it matches none.

### 2.2 Prompted model (the treatment)

Each ticket is sent to a 3-billion-parameter instruction-tuned model with a prompt that lists the six queues and one
sentence about each. The model replies with a queue name. Temperature is 0.

## 3 Data

Table 1: The test set.

| Queues | Tickets | Labelled by |
|---|---|---|
| 6 | 1,200 | two annotators, who agreed on 94% of tickets |

## 4 Results

### 4.1 Keyword router

Table 2: Accuracy of the keyword router on the 1,200 test tickets.

| Router | Correct | Accuracy |
|---|---|---|
| Keyword rules | 864 | 72% |

### 4.2 Prompted model

Table 3: Accuracy of the prompted model on the same 1,200 tickets.

| Router | Correct | Accuracy |
|---|---|---|
| Prompted 3B model | 972 | 81% |

## 5 Limitations

We tested one set of tickets, in one language, and ran each method once. One of the authors wrote the keyword lists,
so a better list could narrow the gap.
