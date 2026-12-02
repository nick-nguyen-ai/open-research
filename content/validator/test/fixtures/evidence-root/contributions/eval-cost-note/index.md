---
id: eval-cost-note
title: Evaluation cost fell after caching the shared prefix
type: note
authors:
  - name: Sam
    handle: sam-w
    team: Model Validation
category: evals
tags: [caching]
lifecycle: published
created: 2026-12-02
updated: 2026-12-02
---

## Summary

Caching the shared prefix lowered the cost per case. [claim:cost-drop]

## Context

The nightly suite repeats one long system prompt for every case. Prefix caching avoids repeated work. [claim:prior-cache]

## Technique

Mark the shared prefix as cacheable and keep case text after it.

## Evidence

Cost fell from 0.42 to 0.17 dollars per case. [claim:cost-drop]
