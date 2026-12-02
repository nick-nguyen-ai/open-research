---
id: prompt-cache-evals
title: Prompt caching cut our eval suite cost by 60%
type: note
authors:
  - name: Nick
    handle: nick-l
    team: Model Validation
category: evals
tags: [caching, cost]
lifecycle: published
created: 2026-07-13
updated: 2026-07-13
benchmarks: [internal-eval-suite]
---

## Summary

Enabling prompt caching on shared eval prefixes cut cost by more than half with identical scores.

## Context

Our nightly eval suite re-sends the same 4k-token system prompt for every case.

## Evidence

Cost per run fell by more than half across a month of nightly runs. Scores were unchanged.

## Limitations

We measured one suite on one provider, so the saving may differ elsewhere.

## References

None.
