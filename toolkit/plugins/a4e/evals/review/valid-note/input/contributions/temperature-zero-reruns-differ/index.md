---
id: temperature-zero-reruns-differ
title: Five temperature-0 reruns of one request gave three different summaries from Claude Haiku 4.5
type: note
authors:
  - name: Eval Author
    handle: eval-author
    team: Support Tools
category: evals
tags: [determinism, regression-tests, temperature]
lifecycle: published
created: 2026-11-20
updated: 2026-11-20
tools:
  - name: Claude Haiku
    version: "4.5 (model claude-haiku-4-5-20251001)"
  - name: curl
    version: "8.5.0"
---

## Summary

Five identical requests to Claude Haiku 4.5 at temperature 0 returned three different summaries of the same support ticket. [claim:reruns-differ] Temperature is the request setting that controls how much randomness the model uses when it picks each word, and 0 is its lowest value. This covers one ticket, one prompt and one model version on one day, not how often replies differ in general. We are confident in the observation itself, because the artifact holds all five replies word for word, but five reruns cannot show a rate.

## Context

Word-for-word checks on model summaries are safe only if temperature 0 returns the same text every time, and our regression tests relied on that. This Note records one request where it did not, so colleagues with similar tests can check whether theirs make the same assumption.

## Evidence

We sent the same request five times in a row with curl on 2026-11-20, and the replies held three distinct summaries. [claim:reruns-differ] Replies 1, 2 and 4 were identical word for word. Replies 3 and 5 differed from that text and from each other only in wording, such as "refunded" against "reimbursement", and stated the same facts. The artifact gives the curl command, the full request body, the model named in each response and every reply.

## Limitations

This shows that identical output is not guaranteed for this request; it does not show how often replies differ. A longer ticket, another prompt, another model version or another day could give more or fewer distinct replies. We did not try any other sampling setting.

## References

None.
