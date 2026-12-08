---
id: ticket-triage-router
title: A model router sent 88% of held-out support tickets to the right queue, against 71% for keyword rules
type: technical-report
authors:
  - name: Eval Author
    handle: eval-author
category: prompting
tags: [routing, classification, support]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: Claude Haiku
    version: "4.5 (model claude-haiku-4-5-20251001)"
  - name: Python
    version: "3.12.7"
  - name: PyYAML
    version: "6.0.2"
---

## Summary

On 400 held-out support tickets, a router built on Claude Haiku 4.5 sent 88% to the right queue (treatment-01), against 71% for our keyword rules (baseline-01). [claim:routing-accuracy] The old rules are cheaper and faster: $0.00 per thousand tickets and a median 2 ms per ticket, against $0.56 and 640 ms for the router. [claim:model-cost] [claim:latency] Teams with a few well-separated queues can use the router where routing need not be instant.

## Problem

Our keyword rules sent too many support tickets to the wrong queue. Every ticket goes to one of five queues: `billing`, `account-access`, `shipping`, `returns` and `technical`. A misrouted ticket waits in the wrong queue until someone moves it. Before measuring, we fixed the success criterion: the router must route more held-out tickets correctly than the keyword rules, on the same tickets.

## System overview

The router asks a model for the queue and falls back to the old keyword rules whenever the reply is not exactly one queue name.

![Diagram: a ticket passes the routing prompt to Claude Haiku 4.5, which names a queue; any other reply goes to the keyword rules](figures/system-overview.png)

Figure 1: Every ticket reaches a queue, through the model or, when its reply is not a queue name, through the keyword rules.

- The routing prompt lists the queues with what belongs in each, and asks for one queue name and nothing else.
- Claude Haiku 4.5 reads the prompt and the ticket and replies with a queue name.
- The keyword rules, the old workflow, route each ticket whose reply is not exactly one queue name.

## Components

Each component of the router, with its version and the settings that matter.

| Component | Tool or model | Version | Key settings |
| --- | --- | --- | --- |
| Router model | Claude Haiku | `4.5`, `claude-haiku-4-5-20251001` | `temperature: 0`, `max_tokens: 8` |
| Routing prompt | text file | `evidence/code/prompts/route.txt` | five queues; the first request decides |
| Fallback | keyword rules | `rules/keywords-2025-11.yaml`, not included | `default_queue: technical` |
| Evaluation script | Python and PyYAML | Python 3.12.7 and PyYAML 6.0.2, as the author declared them | one run per configuration |

## Evaluation setup

Both configurations routed the same 400 held-out tickets once, in runs baseline-01 and treatment-01. [claim:routing-accuracy] The held-out set is a random sample of the tickets from March 2026, as the author states. A support lead assigned each ticket its queue by hand. The prompt was tuned on a separate set of February tickets. Nobody looked at the held-out tickets until both runs were done, as the author states.

- **Accuracy:** the share of tickets sent to the queue the support lead assigned. The success criterion is that the router's accuracy beats the keyword rules'.
- **Latency:** the time `evaluate.py` measured to route one ticket, as the median and the 95th percentile.
- **Model cost:** the tokens the model used, priced at the list prices in the router's configuration.

No model grades the outputs: every queue is compared with the support lead's label.

## Results

The router routed more held-out tickets correctly than the keyword rules, on the same tickets with the same script.

| Configuration | Routed correctly | Tickets routed correctly | Tickets |
| --- | ---: | ---: | ---: |
| Keyword rules (baseline-01) | 71% | 284 | 400 |
| Router (treatment-01) | 88% | 352 | 400 |

Table 1: The router beat the keyword rules on held-out tickets, one run each. [claim:routing-accuracy] [claim:correct-counts]

For 9 tickets the router's reply was not a queue name, so the keyword rules routed them. [claim:fallbacks] Each configuration ran once, so we cannot say how much either share varies between runs.

## Cost and latency

The keyword rules cost nothing in model calls and take a median of 2 ms per ticket. [claim:latency] [claim:model-cost] The router costs $0.56 per thousand tickets, with a median latency of 640 ms and a 95th percentile of 1180 ms. [claim:model-cost] [claim:latency]

| Configuration | Model cost per thousand tickets | Median latency | 95th percentile latency |
| --- | ---: | ---: | ---: |
| Keyword rules (baseline-01) | $0.00 | 2 ms | 4 ms |
| Router (treatment-01) | $0.56 | 640 ms | 1180 ms |

Table 2: The keyword rules cost less and route faster than the router, one run each. [claim:model-cost] [claim:latency]

The cost assumes the list prices in the router's configuration: $1.00 per million input tokens and $5.00 per million output tokens. [claim:prices] The run records do not say on which machine, network or load the latency was measured.

## Failure cases and limitations

The router's result file lists five misrouted tickets. We give the cause where the evidence shows it; the others are our reading, which we did not test.

1. **Two requests in one ticket:** `T-0412`, "Charged twice and now I cannot sign in", went to `account-access`, not `billing`. The prompt says the first request decides; we think the model weighed the sign-in problem more.
2. **Overlapping queues:** `T-1187`, "Parcel arrived broken, how do I send it back?", went to `shipping`, not `returns`. So did `T-2650`, "Wrong size delivered, need the next one up". We think the prompt's `shipping` queue, which covers damaged parcels, overlaps `returns`.
3. **A ticket the fallback could not route:** `T-3015`, "Passwort vergessen", went to `technical`, not `account-access`, through the fallback, as the result file records. The keyword rules send every ticket they do not match to `technical`.
4. **An address on an invoice:** `T-3301`, "Invoice shows the old address", went to `shipping`, not `billing`. We think the word "address" pulled it there.

Do not use the router where a ticket must be routed within milliseconds. Do not use it where the model may be unreachable either, since the fallback then routes alone. We tested one month of tickets in one run per configuration. We did not test other months, other ticket mixes or the router under load. The run records do not record the code version behind either result, and the `triage` module that `evaluate.py` imports is not in the evidence.

## Lessons

- Give the fallback a default queue that a person watches. In our results, the one ticket the fallback handled among the misrouted examples, in German, landed in `technical`.
- Write queue definitions that do not overlap before tuning the prompt: two of the router's misrouted examples fell between `shipping` and `returns`.
- Measure cost and latency next to accuracy. The router's gain came with a model cost and a delay that the keyword rules do not have.

## Appendix

- Prompt: `evidence/code/prompts/route.txt`
- Configurations: `evidence/code/configs/keyword-rules.yaml` and `evidence/code/configs/llm-router.yaml`
- Evaluation script: `evidence/code/evaluate.py`

### Withheld

The held-out tickets stay in the support system because they hold customer data, as the author states. The result files keep only ticket ids and subjects, so a reader can check every number here without the tickets.
