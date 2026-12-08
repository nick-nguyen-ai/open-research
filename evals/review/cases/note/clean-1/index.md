---
id: segmenter-counts-sentences
title: Intl.Segmenter counted sentences correctly in 38 of 40 support replies, against 30 for a regex
type: note
authors:
  - name: Fixture Author
    handle: fixture-author
category: tooling
tags: [sentences, text-processing, support-replies]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: Node.js
    version: "24.12.0"
compares_items: true
---

## Summary

On 40 support replies we wrote, Intl.Segmenter in Node.js 24.12.0 counted the sentences as a person did in 38 replies, against 30 for our regular expression. [claim:matched] Every miscount was too high: the regular expression counted too many sentences in 10 replies, mostly after abbreviations, and Intl.Segmenter in 2. [claim:too-many] We are confident of these counts, which the evidence lists per reply, but 40 short English replies cannot show how either method does on other text. [claim:matched]

## Context

Our support tools cut replies at a sentence boundary to fit message previews, and they found the boundaries with a regular expression. A cut inside "9 a.m." leaves a preview that reads wrongly. Colleagues who split text into sentences with a regular expression may want to compare it with Intl.Segmenter on their own text.

## Method

We compared two ways of finding the sentences in a reply on one measure: the number of replies whose sentence count equals a person's count.

- **Regular expression (baseline-01):** a new sentence starts after ".", "!" or "?" followed by white space.
- **Intl.Segmenter (treatment-01):** the sentences that `Intl.Segmenter` finds with the `en` locale and sentence granularity, in Node.js 24.12.0.

We wrote 40 short replies in the style of an online shop's support team, with abbreviations, decimals, a web address and quoted questions among them. [claim:matched] One of us counted the sentences in each reply by hand before either method ran. Both methods then ran once over the same file, `evidence/code/data/replies.csv`, with `evidence/code/count-sentences.mjs`. Run these commands from a folder laid out as `evidence/code/` is:

```bash
node count-sentences.mjs --method split --replies data/replies.csv --out out/split
node count-sentences.mjs --method segmenter --replies data/replies.csv --out out/segmenter
```

## Results

Intl.Segmenter matched the hand count in 38 of 40 replies, and the regular expression in 30 of 40. [claim:matched]

| Method | Replies counted correctly | Share counted correctly | Replies counted too high |
| --- | ---: | ---: | ---: |
| Regular expression (baseline-01) | 30 of 40 | 75% | 10 |
| Intl.Segmenter (treatment-01) | 38 of 40 | 95% | 2 |

Table 1: Intl.Segmenter matched the hand count in more replies than the regular expression, on the same replies; one run each. [claim:matched] [claim:too-many]

## Evidence

Each run wrote `summary.json` and `replies.csv` under `evidence/results/`; `replies.csv` lists every reply's hand count beside the method's count. The regular expression counted too many sentences in 10 replies. [claim:too-many] In R07 it split after "a.m." and "p.m.", and in R21 after "Jan.", although each sentence went on. Intl.Segmenter counted too many in 2 replies, so its errors are reported here too. [claim:too-many] Its extra count points to a split in R11 after "approx.", and in R17 after a question quoted inside a longer sentence. Each `summary.json` also records the Node.js and ICU (International Components for Unicode) versions the run used.

## Limitations

The replies are short, English and written by us, so real tickets, longer messages and other languages may give different counts. One person counted the sentences, so a second counter might disagree on a reply such as R15, which holds an ellipsis. Another Node.js version, with another ICU library, may count differently; we tested only one.

## References

None.
