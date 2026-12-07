# Type advice

How to propose a contribution type, how to agree or disagree with the person's choice, and when to offer an upgrade path. The person declares the type and decides; Write advises and says plainly when it disagrees. The script checks then hold the draft to the declared type's checks only.

## The four boundaries, as questions

Ask these of the evidence from step 1, in this order. The first question answered yes gives the type to propose.

1. **Paper.** Does the work introduce something new (a method, a dataset or a finding not known before), with a named baseline run under the same conditions, an ablation and a clear statement of what is new? Or is it a systematic survey of a field? Then it is a Paper.
2. **Technical report.** Does the work describe a system built from existing tools, with a measurement before and after the change on the same data? Then it is a Technical report.
3. **Tutorial.** Does the work show how to use an existing tool to reach one outcome, with steps that were run from start to finish in one clean recorded run (a live run record with a fresh environment) and the script under `evidence/code/`? Then it is a Tutorial. When the steps exist but no clean run does, propose the Tutorial and say that the clean run is missing: `a4e:implement` makes it (see `references/tutorial.md`, section 1).
4. **Note.** Does the work make one claim from the person's own experience, or compare a few items on one measure? Then it is a Note. A Note that compares two or more items (`compares_items: true`) is a comparison Note; one that reports what was seen is an observation Note.

When no question is answered yes, the evidence does not yet support any type. Say what is missing for the nearest one and point to `a4e:implement` or `a4e:read`.

A Note makes one claim. When the evidence holds several separate claims, propose the strongest one for this Note. Splitting one piece of work into several Notes to collect recognition is misconduct, so never suggest it.

## Proposing a type

Propose one type with a one-line reason that names the evidence that decided it, then ask the person to confirm (when their request already names a type, answer it as the next section says instead of asking):

> I propose a Note: you compared two prompts on one measure, the share of correct answers, in two recorded runs.

## Agreeing or disagreeing

When the person names a type, answer the boundary question for that type against the evidence.

- If it holds, agree in one sentence and name the evidence: "I agree: this is a Technical report. You measured the old and the new pipeline on the same 500 tickets."
- If it does not hold, say so plainly and why, name the type you would choose instead, and leave the choice to them: "I would not call this a Paper yet: there is no baseline run under the same conditions and no ablation. As it stands it fits a Technical report. You decide."

- If it holds, but a type above it fits better (a Technical report whose work also has a new method, a baseline and an ablation), agree that their type holds, say once what the better type would also need, as an upgrade path below, and go on with their type. Whether the better type is available does not change this; say so if it is not.

Never agree to a type to please the person, and never refuse to draft because they chose differently.

## When the type is not available

When the type that fits best is not available in this version, check before you stop whether the evidence also supports an available type, by the same boundary questions. If it does, say so once and offer it: "A Paper would also need an ablation and a statement of what is new. Your comparison of the new pipeline with the old one on the same data already supports a Technical report, which this version offers, and a Technical report can be upgraded later." The person decides. When their request already declined that type, do not offer it again and ask nothing: go on to `work init`. If they keep the type that is not available, `work init` prints the standard's message (SKILL.md step 2): show that line, do not write your own wording of it, and stop.

## Upgrade paths

When the work sits near a boundary, offer the path to the next type, once, as a suggestion. The person decides; Write never adds the missing evidence itself.

- **Note to Technical report:** add a before and after measurement on the same data.
- **Technical report to Paper:** add a baseline comparison, an ablation and a statement of what is new.
- **Observation Note to comparison Note:** add a method and a table that compares the items on one measure.

For example: "This is a strong Technical report. With a comparison against a baseline, an ablation and a clear statement of what is new, it would qualify as a Paper."

An upgrade path names evidence the person would have to produce, never a rewording of what is there. A Note does not become a Technical report by calling one run "before".
