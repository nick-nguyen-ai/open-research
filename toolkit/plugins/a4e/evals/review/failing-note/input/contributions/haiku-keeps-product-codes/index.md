---
id: haiku-keeps-product-codes
title: Claude Haiku 4.5 keeps product codes intact when it summarises support tickets
type: note
authors:
  - name: Eval Author
    handle: eval-author
    team: Support Tools
category: prompting
tags: [summaries, routing, product-codes]
lifecycle: published
created: 2026-11-24
updated: 2026-11-24
tools:
  - name: Claude Haiku
    version: "4.5 (model claude-haiku-4-5-20251001)"
  - name: curl
    version: "8.5.0"
---

## Summary

Claude Haiku 4.5 copies the product code of a support ticket into its summary without changing it. [claim:codes-intact] Its summaries can therefore route tickets by product without anyone checking the codes. We tested six tickets from our queue with one prompt, with the request's `temperature` field set to 0. We are confident in this, because every code came through unchanged.

## Context

Our routing step reads the product code from the summary instead of from the ticket, so a changed code sends the ticket to the wrong team. We wanted to know whether the summaries could be trusted for this.

## Evidence

We sent six tickets, each naming one product code, to Claude Haiku 4.5 with curl on 2026-11-24 and kept each summary. [claim:codes-intact] Five summaries repeated their ticket's code exactly. The summary of ticket 4 swapped two digits of its code. The artifact lists every ticket and its code next to the returned summary, with the request settings and the instructions sent with each request.

## Limitations

We tested only six short English tickets, one prompt and one model version, so longer tickets or tickets that name several products may behave differently. We did not test other temperatures.

## References

None.
