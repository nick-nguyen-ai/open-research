---
id: helpdesk-ticket-routing
title: Team centroids routed 41 of 48 helpdesk tickets to the right team, against 26 for keyword rules
type: technical-report
authors:
  - name: Fixture Author
    handle: fixture-author
category: tooling
tags: [routing, helpdesk, text-classification]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: Node.js
    version: "24.12.0"
---

## Summary

Our IT helpdesk now routes each new ticket to the team whose training tickets it most resembles, and sends unclear tickets to a person. On the same 48 hand-labelled tickets, this router sent 41 straight to the right team, against 26 for the keyword rules it replaces. [claim:routed-correctly] It sent no ticket to a wrong team, where the keyword rules sent 1. [claim:misrouted] Helpdesks that keep a person on the triage queue can use it; helpdesks that want every ticket routed without a person should not.

## Problem

Tickets reached a team through a keyword list. The first team with one of its keywords in the ticket got it, and a person routed the rest. Many tickets name no keyword, such as "Web pages time out after lunch". On our evaluation tickets, the keyword rules left nearly half of them to that person. [claim:to-triage] Before measuring, we fixed the success criterion. The new router must send more tickets to the right team than the keyword rules, by at least a sixth of all tickets. It must also misroute no more than one ticket in twenty.

## System overview

The router turns each ticket into weighted words, compares it with one centroid per team, and routes it only when one team clearly leads.

![Diagram of the router: route.mjs on Node.js weights a ticket's words, compares them with team centroids, and sends it to a team or to triage](figures/system-overview.png)

Figure 1: A ticket reaches a team only when that team leads the next one by the margin; every other ticket goes to a person.

- **Words** lower-cases a ticket, splits it into words and drops common words such as "my" and "the", using the fixed list in `route.mjs`.
- **Weights** gives each word a weight that is higher for words found in few training tickets (TF-IDF).
- **Team centroids** averages the weighted words of each team's training tickets, giving one centroid for each of the access, network, hardware and software teams.
- **Decision** sends the ticket to the most similar team when it leads the next team by the margin, and to the triage queue otherwise.
- **Triage** is a person who routes every ticket the router does not.

## Components

Every component of the router, with its version and the settings that matter.

| Component | Tool | Version | Key settings |
| --- | --- | --- | --- |
| Words, weights, team centroids and decision | `route.mjs` | commit `b8c9c56` of our `ticket-router` repository | `--method centroid --margin 0.1 --train data/train-tickets.csv`; the common-word list is in the script |
| Old workflow, keyword rules | `route.mjs` | the same commit | `--method keywords`; the keyword list and its team order are in the script |
| Runtime | Node.js | `24.12.0` | no packages beyond Node.js itself |
| Triage | a person | not applicable | routes every ticket sent to the triage queue |

## Evaluation setup

We wrote three sets of helpdesk tickets and labelled each ticket by hand with the team that should handle it, the same number for each team. The router learned its centroids from 40 training tickets. [claim:training-size] We chose the margin on 24 separate tuning tickets, and we evaluated on 48 other tickets, used in neither step. [claim:margin-choice] [claim:routed-correctly] Some evaluation tickets reword a training ticket, such as E46 and T37, which both ask to install a statistics package. The tickets are invented in the style of an office IT helpdesk, so they hold no staff or customer text.

Before the sweep, we fixed the rule for the margin: take the smallest margin that misroutes no tuning ticket. Table 1 gives the first three margins of the sweep on the 24 tuning tickets. [claim:margin-choice] We therefore used margin 0.1 for the evaluation. [claim:margin-used]

| Margin | Tuning tickets misrouted |
| --- | ---: |
| 0 | 2 |
| 0.05 | 1 |
| 0.1 | 0 |

Table 1: Margin 0.1 was the smallest that misrouted no tuning ticket, and it routed 75% correctly; one run. [claim:margin-choice]

- **Routed correctly:** the share of tickets sent straight to the team in the hand label.
- **Misrouted:** tickets sent to a wrong team, which wait there until someone passes them on.
- **Sent to triage:** tickets the router leaves to a person.
- **Routing time:** the time `route.mjs` takes to route a thousand tickets, averaged over many rounds of the whole set.

Each configuration ran once on the evaluation tickets, in runs baseline-01 and treatment-01; the margin sweep is run other-01. No model grades anything: every routing decision is compared with our hand label.

## Results

Team centroids routed more tickets to the right team than the keyword rules on the same evaluation tickets, and sent fewer to triage. [claim:routed-correctly] [claim:to-triage]

| Configuration | Routed correctly | Share correct | Misrouted | Sent to triage | Share to triage |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keyword rules (baseline-01) | 26 of 48 | 54% | 1 | 21 | 44% |
| Team centroids at margin 0.1 (treatment-01) | 41 of 48 | 85% | 0 | 7 | 15% |

Table 2: Team centroids routed more tickets to the right team than the keyword rules, misrouted none and left fewer to a person; one run each. [claim:routed-correctly] [claim:correct-share] [claim:misrouted] [claim:to-triage] [claim:margin-used]

The router met the success criterion. It routed 85% of the tickets correctly against 54% for the keyword rules, and it misrouted none. [claim:correct-share] [claim:misrouted] Each method ran once on 48 tickets, so these shares are point estimates from a small set, and we report no interval. [claim:routed-correctly]

## Cost and latency

Neither method calls a model or a paid service, so the costs are computer time and the time a person spends on the triage queue. Routing took 0.96 ms per thousand tickets for the keyword rules and 2.18 ms for team centroids, averaged over 1000 rounds of all 48 tickets. [claim:timing] [claim:routed-correctly] Both times come from one laptop under its everyday load, and the run records do not describe the machine. The larger saving is the person's time: 7 tickets to route by hand instead of 21. [claim:to-triage]

## Failure cases and limitations

The treatment run's `tickets.csv` lists every ticket with its best score, its lead over the next team and where it went. The router misrouted no ticket, so its failures are tickets it left to a person. [claim:misrouted] Each cause is our reading of the ticket and the training tickets.

1. **Words from two teams:** ticket E09, "Outlook keeps asking for my password", went to triage. "Password" is an access word in the training tickets and "Outlook" a software word, so neither team led by the margin.
2. **A device named in a network problem:** ticket E22, "My laptop cannot see any wifi networks", went to triage. "Laptop" pulled it towards hardware a little more than "wifi" pulled it towards network, so neither led by the margin.
3. **A phrase learned from another team:** ticket E36, "Need a laptop for a new starter", went to triage. The only training ticket about a new starter asks for an account, so "new starter" pulls it towards access.
4. **A word the training tickets never use:** ticket E10, "Remove the leaver's access to the client database", went to triage. The training ticket for the same request says "a colleague who left", so "leaver" adds nothing, and access led by just under the margin.

The keyword rules failed differently. They sent E41, "Teams crashes when I share my screen", to hardware: "screen" is a hardware keyword, and hardware comes before software.

Do not use this router without a person on the triage queue: it still left 7 tickets to one. [claim:to-triage] Do not use it for tickets in other languages, since the common-word list and the training tickets are English. We tested short invented tickets with one problem each; we did not test real tickets, tickets that report several problems, or other teams.

## Lessons

- Keep a triage queue behind a similarity router, and choose its margin by how many misroutes the helpdesk can accept.
- Choose the margin on tickets kept apart from both the training and the evaluation tickets, and write the rule for choosing it down first.
- Add training tickets in the words people actually write, such as "leaver", before lowering the margin. Most tickets sent to triage used words that the training tickets lacked or shared between teams.

## Appendix

- Code: `evidence/code/route.mjs`, which holds both methods, the keyword list and the common-word list.
- Training tickets: `evidence/code/data/train-tickets.csv`.
- Tuning tickets: `evidence/code/data/tune-tickets.csv`.
- Evaluation tickets: `evidence/code/data/eval-tickets.csv`.
- Commands: each run record holds its command, run from a folder laid out as `evidence/code/` is. For example, the treatment run was `node route.mjs --method centroid --margin 0.1 --train data/train-tickets.csv --tickets data/eval-tickets.csv --out out/centroid`.
