---
id: <kebab-case-slug, must equal the directory name>
title: <the claim as a statement, 15 words or fewer>
type: note
authors:
  - name: <you>
    handle: <your GitHub handle>
    team: <your team>
category: <evals | prompting | agents | rag | fine-tuning | tooling | governance | other>
tags: [<kebab-case>, <max 10>]
lifecycle: published
created: <YYYY-MM-DD>
updated: <YYYY-MM-DD>
tools:
  - name: <tool or model>
    version: <exact version>
# compares_items: true   # uncomment when the Note compares two or more items; it then needs the Method and Results sections below
---

<!-- A Note is up to 1,200 words. The title above is the claim itself. Delete each italic instruction once you have written its section. -->

## Summary

*Two to three sentences: the claim, its scope (what it covers and what it does not) and how confident you are, with a reason. Put a claim marker after each statement that rests on evidence.*

## Context

*Three sentences or fewer: where this came up and why a colleague would care. No history of the project.*

<!-- Uncomment these two sections when frontmatter has compares_items: true.

## Method

*What you compared, on which measure, and the steps another person needs to repeat it. Name every item you compared and the one measure used for all of them.*

## Results

*A table with one row per item and the same measure in every row, then one sentence saying what it shows. Put the claim marker in the table caption, the line directly under the table. Include items that did worse.*

| Item | Measure |
| --- | --- |
| <first item> | <value> |
| <second item> | <value> |

Table 1: <what the table shows> [claim:table-result]

-->

## Evidence

*What you observed and the artifact that lets someone else see it: a command, prompt, data sample, screenshot or chart saved under `evidence/`, with the tool versions and the date. Report what did not work as well as what did.*

## Limitations

*What this does not show, where it may not hold, and what you did not test. State it plainly; one to four sentences.*

## References

*One entry for each source you cite. Cite a source in the text by its key, for example [@lewis2020], or several as [@lewis2020; @gao2023]; numbers such as [1] are not read. Each key must have an entry in `evidence/references.yaml`. Every factual statement that is not from your own run cites one. Write "None." only if nothing outside your own run is stated as fact.*

- [@lewis2020] <Author, title, year, link or identifier>
