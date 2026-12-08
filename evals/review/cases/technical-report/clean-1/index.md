---
id: faq-near-duplicates
title: Content-word overlap flagged 18 of 25 duplicate FAQ pairs, against 6 for exact matching
type: technical-report
authors:
  - name: Fixture Author
    handle: fixture-author
category: tooling
tags: [deduplication, faq, help-centre]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: Node.js
    version: "24.12.0"
---

## Summary

Before a new question joins our help-centre FAQ, a script now flags existing questions that share enough of its content words. An editor reviews each flag. On the same 60 hand-labelled pairs, 25 of them duplicates, this check found 18 duplicate pairs, against 6 for the exact matching it replaces. [claim:duplicates-found] It also raised 12 false flags, where exact matching raised none. [claim:false-flags] Teams whose editors can read every flag can use it; teams that want duplicates merged without a person should not.

## Problem

Our FAQ gathered duplicate questions while editors checked a new question only for an exact match with existing ones. A duplicate splits one answer in two, and one copy goes stale when the other is updated. Exact matching misses any rewording, such as "Can I track my parcel?" against "How do I track my parcel?". Before measuring, we fixed the success criterion. The new check must find at least twice as many duplicate pairs as exact matching, with at least half of its flags correct.

## System overview

The check normalises both questions, keeps their content words and flags the pair when those words overlap enough; an editor decides on every flag.

![Diagram of the check: dedupe.mjs on Node.js reduces both questions to content words, and a pair whose overlap reaches the threshold goes to an editor](figures/system-overview.png)

Figure 1: Every new question is compared with each existing question, and only flagged pairs reach an editor.

- **Normalise** lower-cases a question and removes punctuation and repeated spaces.
- **Content words** drops common words such as "how", "do" and "my", using the fixed list in `dedupe.mjs`.
- **Word overlap** divides the content words two questions share by the distinct content words in either, and flags the pair at the threshold or above.
- **Editor** reads each flagged pair and merges the questions that are duplicates.

## Components

Every component of the check, with its version and the settings that matter.

| Component | Tool | Version | Key settings |
| --- | --- | --- | --- |
| Normalise, content words and word overlap | `dedupe.mjs` | commit `f5fc339` of our `faq-dedupe` repository | `--method overlap --threshold 0.3`; the stop-word list is in the script |
| Old workflow, exact matching | `dedupe.mjs` | the same commit | `--method exact` |
| Runtime | Node.js | `24.12.0` | no packages beyond Node.js itself |
| Editor review | a person | not applicable | reads every flagged pair |

## Evaluation setup

We wrote 60 pairs of FAQ questions for the evaluation and labelled each pair by hand as a duplicate or distinct; 25 are duplicates. [claim:duplicates-found] The questions are invented in the style of an online shop's help centre, so they hold no customer text. We wrote the pairs to cover exact repeats, rewordings and questions that differ in one word.

We chose the threshold on 30 separate tuning pairs, never on the evaluation pairs. [claim:threshold-choice] Table 1 gives the two lowest thresholds of the sweep over the 30 tuning pairs. [claim:threshold-choice] We took 0.3, the threshold that found the most duplicates while keeping two thirds of its flags correct, and used it for the evaluation. [claim:threshold-used]

| Threshold | Duplicates found | Flags correct |
| --- | ---: | ---: |
| 0.3 | 75% | 69% |
| 0.4 | 67% | 67% |

Table 1: Threshold 0.3 found more tuning duplicates than 0.4, with a larger share of correct flags; one run. [claim:threshold-choice]

- **Duplicates found:** the share of the duplicate pairs that a method flags.
- **Flags correct:** the share of flagged pairs that are duplicates.
- **Scoring time:** the time `dedupe.mjs` takes to score a thousand pairs, averaged over many rounds of the whole set.

Each configuration ran once on the evaluation pairs, in runs baseline-01 and treatment-01; the tuning sweep is run other-01. No model grades anything: every flag is compared with our hand label.

## Results

Content-word overlap found more duplicate pairs than exact matching on the same 60 evaluation pairs, and raised more false flags. [claim:duplicates-found] [claim:false-flags]

| Configuration | Duplicates found | Share found | Pairs flagged | False flags | Flags correct |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact matching (baseline-01) | 6 of 25 | 24% | 6 | 0 | 100% |
| Content-word overlap at 0.3 (treatment-01) | 18 of 25 | 72% | 30 | 12 | 60% |

Table 2: Content-word overlap found more duplicates than exact matching on the same pairs, at the cost of false flags; one run each. [claim:duplicates-found] [claim:recall] [claim:false-flags] [claim:precision] [claim:threshold-used]

The new check met the success criterion. It found 18 duplicate pairs, at least twice the 6 that exact matching found, and 60% of its flags were correct. [claim:duplicates-found] [claim:precision] Each method ran once on 60 pairs, so these shares are point estimates from a small set, and we report no interval. [claim:duplicates-found]

## Cost and latency

Neither method calls a model or a paid service, so the costs are computer time and the editor's reading of each flag. Scoring took 0.48 ms per thousand pairs for exact matching and 1.79 ms for content-word overlap, averaged over 1000 rounds of all 60 pairs. [claim:timing] [claim:duplicates-found] Both times come from one laptop under its everyday load, and the run records do not describe the machine. The larger cost of the new check is the editor's time: 30 flags to read instead of 6, and 12 of them false. [claim:false-flags]

## Failure cases and limitations

The treatment run's `pairs.csv` lists every pair with its score and flag. These failures come from it, and each cause is our reading of the two questions.

1. **A rewording with no shared content word:** pair E24, "How do I get my money back?" against "How do refunds work?", was not flagged. The two questions share no content word, so their overlap is zero.
2. **Synonyms and word forms:** pair E22, "Is there a student discount?" against "Do students get money off?", was not flagged. The script treats "student" and "students" as different words, and "discount" shares nothing with "money off".
3. **One word that changes the question:** pair E26, "How do I reset my password?" against "How do I reset my PIN?", was flagged. Only one content word differs, so the overlap reaches the threshold although the answers differ.
4. **Two options of one service:** pair E32 asks how long standard delivery takes, and its partner asks about express delivery; the pair was flagged. Most of their words are shared.

Do not use this check to merge questions without an editor: 12 of its 30 flags were wrong. [claim:false-flags] Do not use it where questions are written in more than one language, since the stop-word list is English. We tested invented questions in one style; we did not test a real help centre's questions, longer questions or the answers.

## Lessons

- Put a person after a word-overlap check: in our results it flagged most rewordings, but also questions that differed in one important word.
- Choose the threshold on pairs kept apart from the evaluation pairs, and write the success criterion down before the evaluation runs.
- Add synonyms or word stems before lowering the threshold further, since the duplicates it missed share few or no words.

## Appendix

- Code: `evidence/code/dedupe.mjs`, which holds the normalisation, the stop-word list and both methods.
- Evaluation pairs: `evidence/code/data/eval-pairs.csv`.
- Tuning pairs: `evidence/code/data/tune-pairs.csv`.
- Commands: each run record holds its command, run from a folder laid out as `evidence/code/` is. For example, the treatment run was `node dedupe.mjs --method overlap --threshold 0.3 --pairs data/eval-pairs.csv --out out/overlap`.
