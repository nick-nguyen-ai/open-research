# A small harness for re-testing support agents after each prompt change

## Abstract

Teams that run a support agent change its prompt often, and rarely re-test it after each change. We describe a small
harness that replays recorded conversations after every change, and report twelve weeks of its use in one team.

## 1 Problem

A prompt change that fixes one kind of reply can break another, and the break is found only when a customer meets
it.

## 2 Method

After every prompt change, the harness replays 150 recorded conversations against the agent and scores each reply
with a rubric of four yes-or-no questions. A change that turns any answer from yes to no is held back for review.

## 3 Results

Table 1: Twelve weeks of prompt changes in one team.

| Measure | Value |
|---|---|
| Prompt changes | 31 |
| Changes held back that had broken a rubric question | 9 |
| Median time to run the harness | 6 minutes |

## 4 Limitations

One team, one agent and English conversations only. The authors wrote the rubric, and nobody checked the changes the
harness let through.
