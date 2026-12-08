---
id: prefix-cache-wait
title: Caching a shared prompt prefix shortened our wait for the first token
type: note
authors:
  - name: Ada Example
    handle: ada-example
    team: Evaluation
  - name: Ben Sample
    handle: ben-sample
category: evals
tags: [caching, latency]
lifecycle: published
created: 2026-12-01
updated: 2026-12-02
tools:
  - name: demo-eval-runner
    version: 1.4.0
---

<!-- A Note is up to 1,200 words. The title above is the claim itself. -->

## Summary

Caching the system prompt that every evaluation case shares shortened the wait for the first token on our nightly suite. We are fairly confident for this suite, because the saved log shows the shorter wait on every night after the change. [claim:wait-log]

## Context

Our nightly suite sends the same long system prompt with every case, so most of each request repeats work. The runner's [caching option](https://example.org/demo-eval-runner/caching) reuses that shared prefix [@runner-docs].

## Evidence

The saved run log shows a shorter wait for the first token on every night after caching was switched on, with unchanged scores. [claim:wait-log]

![Bar chart of the first-token wait per night, lower after caching was switched on](evidence/wait-chart.png)

## Limitations

We measured one suite with one provider, so the effect may differ for other suites and providers.

## References

- [@runner-docs] Demo Eval Runner, Caching a shared prompt prefix, 2026, https://example.org/demo-eval-runner/caching
