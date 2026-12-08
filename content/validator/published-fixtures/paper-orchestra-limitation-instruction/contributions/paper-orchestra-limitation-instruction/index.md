---
id: paper-orchestra-limitation-instruction
title: 'A paper-revision prompt in google-research/paper-orchestra says "Never explicitly state a limitation."'
type: note
authors:
  - name: Nick
    handle: nick-nguyen-ai
category: prompting
tags: [prompts, research-writing, limitations, paper-orchestra]
lifecycle: published
created: 2026-12-06
updated: 2026-12-06
tools:
  - name: gh
    version: "2.96.0"
---

## Summary

The paper-revision system prompt (the standing instructions a model receives) in the public google-research/paper-orchestra repository says "Never explicitly state a limitation." [claim:instruction-text] In our copy of `methods/prompts/content_refinement_agent.py`, fetched at the commit our recorded command names, the sentence is on line 83. [claim:instruction-location] The fetched copy is in the evidence, so we are confident of the text and line; we did not measure the sentence's effect on generated papers.

## Context

A4E (AI for Everyone), the platform that publishes this Note, checks that "Limitations name a concrete condition where the result may not hold" [@a4e-governance]. [claim:a4e-limitations-rule] The prompt asks the model, as a senior researcher, to revise a paper's LaTeX typesetting source to address feedback from a language-model reviewer. [claim:prompt-role] Colleagues who reuse open research-writing prompts may want to search them for instructions such as "Never explicitly state a limitation." before use.

## Evidence

The fetched file shows the sentence on line 83, inside the bullet the prompt labels "Responsiveness". [claim:instruction-location] That bullet asks that every reviewer question be addressed by improving the presentation. [claim:bullet-context] It exempts questions asking for new experiments or data absent from `experimental_log.md`, which it says to ignore. [claim:bullet-context]

The rest of the prompt sets other rules for the revision. It requires every numerical claim to be verified against `experimental_log.md` and asks for a formal, objective tone. [claim:prompt-integrity] Apart from line 83, the prompt text in this file never mentions limitations; the licence header, outside the prompt, uses the word. [claim:no-other-mention] The prompt string ends by appending `UNIVERSAL_NO_LEAKAGE_PROMPT`, imported from `utils.prompt_utils`, which we did not fetch. [claim:appended-text]

Run other-01 fetched the file on 2026-12-06 with gh, GitHub's command-line tool, using this command as the author recorded it: [claim:fetch-run]

```bash
gh api -H "Accept: application/vnd.github.raw" "repos/google-research/paper-orchestra/contents/methods/prompts/content_refinement_agent.py?ref=d9bae997e793a015ed38bb1605be9eb58c00284f" > .a4e/fetch/content_refinement_agent.py
```

The author declared gh version 2.96.0; the run record does not hold a tool version. The `ref` in that command is commit `d9bae997e793a015ed38bb1605be9eb58c00284f`, as the author recorded it; the fetched copy names no commit itself. [claim:fetch-run] The run record stores the copy's `SHA-256` hash, a fingerprint of its bytes, so a reader can fetch the file again and compare. [claim:fetch-run] The copy is `evidence/results/other-01/content_refinement_agent.py`, and `content_refinement_agent.L81-84.txt` beside it holds its line 81 to line 84 unchanged.

The file is Copyright 2026 Google LLC under the Apache License, version `2.0`, per its own header; we quote it under that licence [@paperorchestra-prompt]. [claim:licence]

## Limitations

We read the file only at the commit named in the fetch command, so other revisions of the repository may lack the sentence. We did not run paper-orchestra or read its other code, so how the prompt is used and what it changes in papers are unobserved. The run was recorded after the fact; its command, commit and exit code are as the author recorded them, and its code version is not recorded. The text leaves open whether the sentence covers the whole paper or only answers to reviewer questions, and we did not ask the maintainers.

## References

- [@a4e-governance] A4E, A4E governance framework, 2026, https://github.com/nick-nguyen-ai/open-research/blob/08f58d6a06566e9f9d78e617c1cdfc9e68b30472/docs/governance.md
- [@paperorchestra-prompt] Google LLC, methods/prompts/content_refinement_agent.py in google-research/paper-orchestra, 2026, https://github.com/google-research/paper-orchestra/blob/d9bae997e793a015ed38bb1605be9eb58c00284f/methods/prompts/content_refinement_agent.py
