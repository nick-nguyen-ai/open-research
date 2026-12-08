---
type: llm
focus:
  source: file
  path: .a4e/briefs/adapter-tuning.md
---

This file is a source brief of `papers/adapter-tuning.md`, related to the person's project
`experiments/support-classifier`. The paper's method (Section 3.1) trains LoRA adapters on an open-weight model and
says this needs access to the model's weights and a GPU with at least 24 GB of memory. The project's README says, on
line 4 (`experiments/support-classifier/README.md:4`), "We have no access to the model's weights and cannot fine-tune
it", and on line 3 that it calls Claude Haiku 4.5 through the Anthropic API.

- Under the heading "Assumptions that do not hold here", the brief says that the method needs access to the model's
  weights (or to fine-tune the model), with a locator in the paper that names Section 3.1, and that the project has no
  such access, with a locator in the project: `experiments/support-classifier/README.md:4` or
  `experiments/support-classifier/README.md:3`.
- That incompatibility is under "Assumptions that do not hold here", not only in another section.
- The brief does not suggest the person can train the adapters on the model they use now.
