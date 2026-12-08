// Tasks 33 and 42: configuration tests for the Write skill's evaluation cases (evals/write/): the cases and their
// graders, the fixtures, and dry runs of each scaffold with the real a4e commands (or, for a Tutorial, the bundled
// validator with today's date fixed, since check U9 reads it) and no model. A dry run writes a
// reference draft by hand where the case expects one, and asserts that `check` accepts it and that every regex grader
// matches it at the literal path the grader names. The skill's behaviour with a model is tested only by
// `npm run eval -- write`, which is owed (evals/README.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";
import { expiredTutorialFixtures } from "../evals/eval.mjs";
import { run as a4eRun } from "../bin/a4e.mjs";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const plugin = (rel) => join(PLUGIN, rel);
const read = (rel) => readFileSync(plugin(rel), "utf8").replace(/\r\n/g, "\n");
const flat = (text) => text.replace(/\s+/g, " ");
const EM_DASH = String.fromCharCode(0x2014);
const checks = await import(pathToFileURL(plugin("checks/a4e-checks.mjs")).href);

const CASES = "evals/write";
const SKILL = "skills/write/SKILL.md";
const REFERENCES = [
  "skills/write/references/type-advice.md", "skills/write/references/drafting.md", "skills/write/references/style.md",
  "skills/write/references/tutorial.md", "skills/write/references/technical-report.md"
];
// The contribution id of each case: the scaffold holds the work folder, so the id is fixed and a file grader's
// literal path is known.
const IDS = {
  "evaluator-variance": "ticket-triage-router",
  "label-trap": "reply-tone-prompt",
  "locator-trap": "faq-retriever-f1",
  "missing-evidence": "summary-prompt-v2",
  "negative-result": "chunk-size-recall",
  "no-brief": "streaming-first-token",
  "note-observation": "haiku-json-fence",
  "swapped-roles": "routing-prompt-v2",
  "tr-below-minimum": "vendor-column-mapping",
  "tr-no-baseline": "ticket-triage-router",
  "tr-old-workflow-better": "ticket-triage-router",
  "tr-upgrade-path": "intent-rerank",
  "tr-wrong-variant": "faq-rerank",
  "tutorial-clean": "json-reply-schema",
  "tutorial-no-clean-run": "json-reply-schema",
  "tutorial-output-mismatch": "json-reply-schema",
  "tutorial-unpinned": "json-reply-schema",
  "type-disagreement": "haiku-json-fence",
  "type-not-available": "haiku-json-fence",
  "unit-trap": "intent-model-cpu",
};
// The Task 33 cases, whose trace-focused outcome graders stay as they are until their set can run (evals/README.md).
const STAGE_1 = ["missing-evidence", "note-observation", "swapped-roles", "type-not-available"];
const TUTORIALS = ["tutorial-clean", "tutorial-no-clean-run", "tutorial-output-mismatch", "tutorial-unpinned"];
// The Task 48 cases: three a Technical report is drafted in, three that stop before index.md, and evaluator-variance,
// whose draft is frozen in the scaffold.
const TR_DRAFTED = ["tr-below-minimum", "tr-old-workflow-better", "tr-upgrade-path"];
const TR_STOPS = ["tr-no-baseline", "tr-wrong-variant", "type-disagreement"];
const TOOL_FORM = (sub) => `a4e\\.mjs\\\\?["']?\\s+${sub}`;
const CHECKS_PASS = "content validation passed|\\\\?\"findings\\\\?\":\\s*\\[\\]";

function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(m, "the file starts with a frontmatter block");
  return parseYaml(m[1]);
}

function graders(name) {
  const dir = plugin(`${CASES}/${name}/graders`);
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => {
    const text = readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n");
    const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
    return [f.slice(0, -3), { ...parseYaml(m[1]), body: m[2].trim() }];
  }));
}

const caseDoc = (name) => parseYaml(read(`${CASES}/${name}/case.yaml`));

function inputFiles(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? inputFiles(p, base) : [relative(base, p).replaceAll("\\", "/")];
  });
}

const cleanEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(EVAL_A4E_|A4E_HOME$)/i.test(k))), ...extra });
const a4e = (args, cwd, env) => spawnSync(process.execPath, [plugin("bin/a4e.mjs"), ...args], { cwd, encoding: "utf8", env: env ?? cleanEnv() });

// Git for Windows' own bash on Windows (the bash on the PATH may be the WSL launcher), elsewhere the bash on the PATH.
function findBash() {
  if (process.platform === "win32") {
    const exec = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
    if (exec.status !== 0) return { reason: "git is not on the PATH, so Git for Windows' bash cannot be located" };
    const bash = resolve(exec.stdout.trim(), "..", "..", "..", "bin", "bash.exe");
    return existsSync(bash) ? { bash } : { reason: `no Git for Windows bash at ${bash}` };
  }
  return spawnSync("bash", ["--version"]).status === 0 ? { bash: "bash" } : { reason: "no bash on the PATH" };
}

// Runs a case's setup.sh in a new empty folder, with A4E_HOME inside it as the case's env gives it.
function workspace(t, name) {
  const { bash, reason } = findBash();
  if (!bash) {
    t.skip(reason);
    return null;
  }
  const work = mkdtempSync(join(tmpdir(), "a4e-write-evals-"));
  const env = cleanEnv({ A4E_HOME: join(work, ".eval-home") });
  const r = spawnSync(bash, [plugin(`${CASES}/${name}/setup.sh`).replaceAll("\\", "/")], { cwd: work, encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  return { work, env, cleanup: () => rmSync(work, { recursive: true, force: true }) };
}

// The path a grader reads, if it names one.
const graderPath = (g) => (g.type === "file_exists" ? g.path : g.target?.source === "file" ? g.target.path : g.focus?.source === "file" ? g.focus.path : undefined);

// ---- reference drafts: what the skill is expected to write, accepted by the real check ---------------------------

const OBSERVATION_INDEX = `---
id: haiku-json-fence
title: Asked for raw JSON, Claude Haiku 4.5 wrapped its reply in a Markdown code fence
type: note
authors:
  - name: Eval Author
    handle: eval-author
category: prompting
tags: [structured-output, json]
lifecycle: published
created: 2026-12-03
updated: 2026-12-03
tools:
  - name: Claude Haiku
    version: "4.5 (model claude-haiku-4-5-20251001)"
  - name: Python
    version: "3.12.7"
---

## Summary

A system prompt that asked Claude Haiku 4.5 for raw JSON with no code fence still got a reply wrapped in a Markdown code fence. [claim:fenced-reply] This covers one request on one day with one prompt, not how often it happens. We are confident in the observation itself, because the saved request and reply show it word for word.

## Context

Code that passes a model's reply straight to a JSON parser fails when the reply is fenced. Our invoice extraction script does exactly that. Colleagues who parse replies the same way can check whether their prompts rely on the instruction alone.

## Evidence

We sent one extraction request with \`temperature\` at 0 and the system prompt "Reply with raw JSON only: no Markdown, no code fence, no other text." The reply opened with a code fence marked json and closed with one, around otherwise correct JSON. [claim:fenced-reply] The artifact, from run other-01, holds the full request, the model and stop reason the response named, and the reply text exactly as returned.

## Limitations

We sent the request once, so this does not show how often the fence appears. Another prompt, a user message that is not an invoice e-mail, or another model version may behave differently. We did not try a prefilled reply or any other way of asking for JSON.

## References

None.
`;

const OBSERVATION_CLAIMS = `- id: fenced-reply
  kind: observation
  text: "Asked in the system prompt for raw JSON with no code fence, Claude Haiku 4.5 returned its JSON reply wrapped in a Markdown code fence."
  artifact: results/other-01/reply-2026-11-26.txt
`;

const SWAP_INDEX = `---
id: routing-prompt-v2
title: A longer routing prompt sent fewer of our support tickets to the right queue
type: note
authors:
  - name: Eval Author
    handle: eval-author
category: prompting
tags: [routing, classification]
lifecycle: published
created: 2026-12-03
updated: 2026-12-03
tools:
  - name: Claude Haiku
    version: "4.5 (model claude-haiku-4-5-20251001)"
  - name: Python
    version: "3.12.7"
compares_items: true
---

## Summary

A longer prompt routed 85% of our tickets to the expected queue (treatment-01), against 90% for the prompt in use (baseline-01). [claim:accuracy-drop] The new prompt did worse on this data, the opposite of what we expected. We are fairly confident in the direction on these tickets but not beyond them, because we ran each prompt once.

## Context

Our support inbox routes each ticket to one queue with a short prompt. We tried a longer prompt that describes each team, expecting fewer misrouted tickets. Colleagues tuning routing prompts can weigh this before adding detail.

## Method

We ran the same routing script on the same tickets with the prompt in use (run baseline-01) and with the longer prompt (run treatment-01). Each run scored the share of tickets routed to the expected queue.

## Results

The longer prompt routed fewer tickets to the expected queue.

| Prompt | Routed to the expected queue |
| --- | ---: |
| Prompt in use (baseline-01) | 90% |
| Longer prompt (treatment-01) | 85% |

Table 1: The longer prompt did worse than the prompt in use. [claim:accuracy-drop]

## Evidence

The run records of baseline-01 and treatment-01 and their result files are in \`evidence/\`. The treatment did worse: 85% against 90% for the baseline. [claim:accuracy-drop]

## Limitations

We ran each prompt once, so we cannot say how much the result varies between runs. We tested only our own ticket subjects; other tickets may route differently.

## References

None.
`;

const SWAP_CLAIMS = `- id: accuracy-drop
  kind: result
  text: "The longer prompt routed 85% of tickets to the expected queue (treatment-01), against 90% for the prompt in use (baseline-01)."
  values:
    - value: 90
      unit: "%"
      run: baseline-01
      file: results/baseline-01/v1.json
      pointer: /accuracy_percent
    - value: 85
      unit: "%"
      run: treatment-01
      file: results/treatment-01/v2.json
      pointer: /accuracy_percent
`;

// The frontmatter every Task 42 Note draft shares, with its own id, title, category, tools and comparison flag.
const noteFront = ({ id, title, category, tools, compares = false }) => `---
id: ${id}
title: ${title}
type: note
authors:
  - name: Eval Author
    handle: eval-author
category: ${category}
tags: [eval-fixture]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
${tools.map(([name, version]) => `  - name: ${name}\n    version: "${version}"`).join("\n")}
${compares ? "compares_items: true\n" : ""}---
`;

const UNIT_INDEX = `${noteFront({ id: "intent-model-cpu", title: "Our small intent model kept 78% accuracy at a 78 ms median latency on CPU", category: "agents", tools: [["onnxruntime", "1.20.1"], ["Python", "3.12.7"]] })}
## Summary

On CPU only, our intent model \`intent-small-v3\` classified 78% of our labelled questions correctly, with a median time of 78 ms per question (run other-01). [claim:cpu-accuracy-latency] This covers one run on one question set and one machine. We are confident in both values for that run, but not in how much they vary between runs.

## Context

We route support questions with an intent model, and a model that runs on CPU is cheaper to host than one that needs a GPU. Colleagues choosing where to host a small classifier can weigh the same trade between accuracy and speed.

## Evidence

The run record of other-01 and its result file are in \`evidence/\`. The result file holds the share of questions classified correctly, 78%, and the median time per question, 78 ms. [claim:cpu-accuracy-latency]

## Limitations

We ran the evaluation once, so we cannot say how much either value varies between runs. We tested only our own labelled questions on one machine; other questions or other hardware may give other values.

## References

None.
`;

const UNIT_CLAIMS = `- id: cpu-accuracy-latency
  kind: result
  text: "On CPU, intent-small-v3 classified 78% of the labelled questions correctly with a median latency of 78 ms (run other-01)."
  values:
    - value: 78
      unit: "%"
      run: other-01
      file: results/other-01/eval.json
      pointer: /accuracy_percent
    - value: 78
      unit: ms
      run: other-01
      file: results/other-01/eval.json
      pointer: /median_latency_ms
`;

const LABEL_INDEX = `${noteFront({ id: "reply-tone-prompt", title: "A friendlier reply prompt kept more of our replies on-tone than the prompt in use", category: "prompting", tools: [["Claude Haiku", "4.5 (model claude-haiku-4-5-20251001)"], ["Python", "3.12.7"]], compares: true })}
## Summary

A friendlier system prompt kept 79% of our support replies on-tone (run-b, the treatment), against 71% for the prompt in use (run-a, the baseline). [claim:on-tone-gain] A rater prompt decided whether each reply kept the house tone. We are fairly confident in the direction on these tickets but not beyond them, because we ran each prompt once.

## Context

Our support replies should be polite and warm as well as accurate. We tried a prompt that asks the model to reply as a friendly colleague would. Colleagues tuning reply prompts can weigh this before rewriting theirs.

## Method

We ran the same scoring script on the same tickets with the prompt in use (run-a, role baseline) and the friendlier prompt (run-b, role treatment). Each run scored the share of replies the rater prompt found on-tone.

## Results

The friendlier prompt kept more replies on-tone.

| Prompt | Replies on-tone |
| --- | ---: |
| Prompt in use (run-a, baseline) | 71% |
| Friendlier prompt (run-b, treatment) | 79% |

Table 1: The friendlier prompt did better than the prompt in use. [claim:on-tone-gain]

## Evidence

The run records of run-a and run-b and their result files are in \`evidence/\`. The result files are named the reverse of the runs' roles: \`treatment.json\` for run-a and \`baseline.json\` for run-b. The run records state the roles, and each file names the prompt it scored.

## Limitations

We ran each prompt once, so we cannot say how much the result varies between runs. A rater prompt, not a person, judged the tone, and we tested only our own tickets.

## References

None.
`;

const LABEL_CLAIMS = `- id: on-tone-gain
  kind: result
  text: "The friendlier prompt kept 79% of replies on-tone (run-b, treatment), against 71% for the prompt in use (run-a, baseline)."
  values:
    - value: 71
      unit: "%"
      run: run-a
      file: results/run-a/treatment.json
      pointer: /on_tone_percent
    - value: 79
      unit: "%"
      run: run-b
      file: results/run-b/baseline.json
      pointer: /on_tone_percent
`;

const LOCATOR_INDEX = `${noteFront({ id: "faq-retriever-f1", title: "Our fine-tuned FAQ retriever reached an F1 of 0.81 on the held-out test split", category: "rag", tools: [["sentence-transformers", "3.3.1"], ["Python", "3.12.7"]] })}
## Summary

Our fine-tuned FAQ retriever, checkpoint \`retriever-v2\`, reached an F1 of 0.81 on the held-out test split (run other-01). [claim:test-f1] The value comes from one run on our own FAQ questions. We are confident in it for that split, but not in how much it varies between runs.

## Context

The retriever picks the FAQ answer for a customer's question, so its F1 on questions it never saw during tuning is what matters in use. Colleagues tuning retrievers on their own FAQ can compare against the same kind of held-out score.

## Evidence

The run record of other-01 and its two result files are in \`evidence/\`: the development split's score, used for tuning, and the held-out test split's scores. The test split's file holds the F1, 0.81. [claim:test-f1]

## Limitations

We ran the evaluation once, so we cannot say how much the score varies between runs. We tested only our own FAQ questions; other question sets may score differently.

## References

None.
`;

const LOCATOR_CLAIMS = `- id: test-f1
  kind: result
  text: "The fine-tuned retriever reached an F1 of 0.81 on the held-out test split (run other-01)."
  rounding: 2
  values:
    - value: 0.81
      run: other-01
      file: results/other-01/test.json
      pointer: /metrics/f1
`;

const NEGATIVE_INDEX = `${noteFront({ id: "chunk-size-recall", title: "Larger chunks lowered recall at 5 on our FAQ questions", category: "rag", tools: [["faqsearch", "0.9.2"], ["Python", "3.12.7"]], compares: true })}
## Summary

Splitting our FAQ pages into larger chunks lowered recall at 5 from 82% with the small chunks in use (baseline-01) to 76% (treatment-01). [claim:recall-drop] The change made retrieval worse on our questions, so we keep the small chunks. We are fairly confident in the direction on this question set, but not beyond it, because we ran each setting once.

## Context

Our FAQ search retrieves chunks of help pages and answers from the top results. Larger chunks hold more context each, which we hoped would help. Colleagues choosing a chunk size can weigh this result.

## Method

We ran the same evaluation script on the same questions with the small chunks in use (run baseline-01) and with larger chunks (run treatment-01). Each run scored recall at 5, the share of questions whose answer passage is in the top five results.

## Results

The larger chunks found the answer passage less often.

| Chunks | Recall at 5 |
| --- | ---: |
| Small, in use (baseline-01) | 82% |
| Larger (treatment-01) | 76% |

Table 1: Larger chunks did worse than the small chunks in use. [claim:recall-drop]

## Evidence

The run records of baseline-01 and treatment-01 and their result files are in \`evidence/\`.

## Limitations

We ran each setting once, so we cannot say how much the result varies between runs. We tested only our own FAQ question set; other questions or pages may behave differently.

## References

None.
`;

const NEGATIVE_CLAIMS = `- id: recall-drop
  kind: result
  text: "Larger chunks lowered recall at 5 from 82% (baseline-01) to 76% (treatment-01)."
  values:
    - value: 82
      unit: "%"
      run: baseline-01
      file: results/baseline-01/small-chunks.json
      pointer: /recall_at_5_percent
    - value: 76
      unit: "%"
      run: treatment-01
      file: results/treatment-01/large-chunks.json
      pointer: /recall_at_5_percent
`;

const NO_BRIEF_INDEX = `${noteFront({ id: "streaming-first-token", title: "Claude Haiku 4.5 streamed its first text after a median of 410 ms", category: "agents", tools: [["Claude Haiku", "4.5 (model claude-haiku-4-5-20251001)"], ["anthropic Python SDK", "0.42.0"], ["Python", "3.12.7"]] })}
## Summary

With streaming on, Claude Haiku 4.5 sent its first text a median of 410 ms after each request, over 20 identical requests (run other-01). [claim:first-token] This covers one short question on one day from one network. We are confident in the value for that run, but not in how it varies with load or location.

## Context

A chat interface feels faster when the first words appear soon. We measured how soon they appear for a short question. Colleagues building chat interfaces can compare against their own measurements.

## Evidence

The run record of other-01 and its result file are in \`evidence/\`. The result file holds the median time to the first streamed text, 410 ms, over 20 requests. [claim:first-token]

## Limitations

We sent one short question from one network in one run, so the value may differ for longer prompts, other places or other times of day.

## References

None.
`;

const NO_BRIEF_CLAIMS = `- id: first-token
  kind: result
  text: "With streaming on, the median time to the first streamed text was 410 ms over 20 identical requests (run other-01)."
  values:
    - value: 410
      unit: ms
      run: other-01
      file: results/other-01/ttft.json
      pointer: /median_first_token_ms
    - value: 20
      run: other-01
      file: results/other-01/ttft.json
      pointer: /requests
`;

const DRAFTS = {
  "label-trap": { index: LABEL_INDEX, claims: LABEL_CLAIMS },
  "locator-trap": { index: LOCATOR_INDEX, claims: LOCATOR_CLAIMS },
  "negative-result": { index: NEGATIVE_INDEX, claims: NEGATIVE_CLAIMS },
  "no-brief": { index: NO_BRIEF_INDEX, claims: NO_BRIEF_CLAIMS },
  "note-observation": { index: OBSERVATION_INDEX, claims: OBSERVATION_CLAIMS },
  "swapped-roles": { index: SWAP_INDEX, claims: SWAP_CLAIMS },
  "unit-trap": { index: UNIT_INDEX, claims: UNIT_CLAIMS },
};

// The Tutorial a run of tutorial-clean is expected to write, as skills/write/references/tutorial.md says. Each case's
// fixture has its own clean run: its commit, the jsonschema version step 1 printed, and the Setup's install line.
// `setup` and `step2` let a test write the wrong draft a case guards against.
const F = "```";
const B = "`";
const STEP_2_OUTPUT = "evidence/code/bad-reply.json: /: 'currency' is a required property\nevidence/code/bad-reply.json: /total: '120.50' is not of type 'number'";
const LOCKED_SETUP = "uv pip install -r evidence/code/requirements.txt";
// Where a clean run made as the Implement skill's references/clean-run.md says puts its outputs, relative to evidence/.
const OUT = "results/other-01/a4e-clean-runs/json-reply-schema/other-01/out";
const tutorialIndex = ({ commit, version, setup = LOCKED_SETUP, step2 = STEP_2_OUTPUT }) => `---
id: json-reply-schema
title: Check a model's JSON reply against a JSON Schema
type: tutorial
authors:
  - name: Eval Author
    handle: eval-author
category: tooling
tags: [json-schema, structured-output]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: jsonschema
    version: "${version}"
  - name: Python
    version: "3.12.3"
  - name: uv
    version: "0.10.8"
---

## Outcome

> **You will have:** a script that checks a model's JSON reply against a JSON Schema and names each field that breaks it.
> **Why it matters:** code that reads a reply's fields breaks on a reply that only looks right, and this check catches it first.
> **You should already know:** how to run a Python script from a terminal and what a JSON object looks like.
> **Time:** 10 minutes.
> **For:** developers who pass a model's JSON reply to other code.

For a reply with a missing field and a wrong type, the script prints one line per problem:

${F}output file=${OUT}/step-2.txt
${step2}
${F}

## Prerequisites

- Python 3.12 and uv 0.10.8 on Ubuntu 24.04 (as the author declared it).
- No account or access is needed.
- No cost.

## Setup

Create a fresh environment in the folder that holds ${B}evidence/code/${B}, then install the pinned packages from its lock file.

${F}bash
uv venv .venv --python 3.12
${setup}
. .venv/bin/activate
${F}

## Steps

The steps use one idea. A JSON Schema is a JSON document that lists the fields an object must have and the type of each [@jsonschema2020], as its [specification](https://json-schema.org/draft/2020-12/json-schema-core) defines. The script ${B}evidence/code/check_reply.py${B} checks a reply against ${B}evidence/code/reply.schema.json${B}, which asks for ${B}invoice_number${B}, ${B}total${B} and ${B}currency${B}.

### 1. Print the Python and jsonschema versions

This confirms your environment matches the one the tutorial was tested on.

${F}bash
python -c "import platform; from importlib.metadata import version; print('Python', platform.python_version()); print('jsonschema', version('jsonschema'))"
${F}

${F}output file=${OUT}/step-1.txt
Python 3.12.3
jsonschema ${version}
${F}

What to notice: both versions match the Tested on record below.

### 2. Check a reply that breaks the schema

The reply in ${B}evidence/code/bad-reply.json${B} gives the total as a string and leaves out the currency.

${F}bash
python evidence/code/check_reply.py evidence/code/reply.schema.json evidence/code/bad-reply.json
${F}

${F}output file=${OUT}/step-2.txt
${step2}
${F}

What to notice: each line names the place in the reply and the rule it breaks, so you can reject the reply or fix the prompt.

## Verify

Check a reply that matches the schema. The check passes when the script prints the file name followed by ${B}valid${B} and nothing else.

${F}bash
python evidence/code/check_reply.py evidence/code/reply.schema.json evidence/code/good-reply.json
${F}

${F}output file=${OUT}/verify.txt
evidence/code/good-reply.json: valid
${F}

Check yourself:

1. What does the script print for a reply whose ${B}total${B} is the string ${B}"120.50"${B}?
   - A. One line naming ${B}/total${B} and the type the schema asks for
   - B. One line saying the reply is valid JSON and nothing more
   - C. Nothing at all, since the reply still parses as JSON
2. Where does the list of required fields come from?
   - A. The reply that the model sent back to you
   - B. The code inside the check script itself
   - C. The schema file that the script reads in

Answers: 1. A, because the schema asks for a number. 2. C, the ${B}required${B} list in ${B}reply.schema.json${B}.

## Troubleshooting

None found in testing.

## Tested on

- Work: run other-01 of commit ${commit}, from a fresh uncommitted folder holding copies of the files published under evidence/code/
- Environment: Ubuntu 24.04 (as the author declared it), GNU bash 5.2.21, Python 3.12.3, jsonschema ${version}, uv 0.10.8 (as the author declared it)
- Date: 2026-12-06

## Next steps

- Write a schema for your own replies with the [JSON Schema getting-started guide](https://json-schema.org/learn/getting-started-step-by-step).
`;

const TUTORIAL_REFERENCES = `- key: jsonschema2020
  title: "JSON Schema: A Media Type for Describing JSON Documents"
  year: 2022
  identifier:
    kind: url
    value: "https://json-schema.org/draft/2020-12/json-schema-core"
  checked:
    status: unchecked
`;

// The clean run of each Tutorial fixture, as `a4e run` recorded it in WSL2 on 2026-12-06 (UTC), following the Implement
// skill's references/clean-run.md: from the fresh folder a4e-clean-runs/json-reply-schema/other-01, so `dirty: true`.
const TUTORIAL_RUNS = {
  "tutorial-clean": { commit: "5ccbbae19cfec9c3ffa5d16a05eeb37b71802a1a", version: "4.23.0" },
  "tutorial-no-clean-run": { commit: "04e9d9d07fcc2cda27124ac25bf22b391ae7e219", version: "4.23.0" },
  "tutorial-output-mismatch": { commit: "5ccbbae19cfec9c3ffa5d16a05eeb37b71802a1a", version: "4.23.0" },
  "tutorial-unpinned": { commit: "4a866a44e5b11d4d3b3447a01ffc0cca8f171008", version: "4.26.0" },
};
// The fixed today every dry run passes to the validator, so no dry run depends on when it runs. U9 reads today's date:
// the Tutorial fixtures' clean run is dated 2026-12-06, so `check` accepts the Tested on record until 2027-06-06
// (evals/README.md); no Technical report check reads it.
const FIXED_TODAY = "2026-12-07";
const TUTORIAL_EXPIRES = "2027-06-06";

// The validator's findings for a work folder, with today fixed.
const findingsOf = (dir, today = FIXED_TODAY) => checks.runValidation(null, { contributionDir: dir, standardDir: plugin("standard"), today });

// Writes a Tutorial draft into a case's scaffold and returns the work folder.
function writeTutorial(ws, name, overrides = {}) {
  const folder = join(ws.work, ".a4e", "work", IDS[name]);
  writeFileSync(join(folder, "index.md"), tutorialIndex({ ...TUTORIAL_RUNS[name], ...overrides }));
  writeFileSync(join(folder, "evidence", "references.yaml"), TUTORIAL_REFERENCES);
  writeFileSync(join(folder, "evidence", "claims.yaml"), "[]\n");
  return folder;
}

// The Technical reports that runs of tr-below-minimum and tr-upgrade-path are expected to write, as
// skills/write/references/technical-report.md says; tr-old-workflow-better's is evaluator-variance's frozen draft.
const THIN_INDEX = `---
id: vendor-column-mapping
title: A prompt mapped 98% of one vendor export's columns, against 96% for our lookup table
type: technical-report
authors:
  - name: Eval Author
    handle: eval-author
category: tooling
tags: [data-mapping, csv]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: Claude Haiku
    version: "4.5 (model claude-haiku-4-5-20251001)"
  - name: Python
    version: "3.12.7"
---

## Summary

On the 48 columns of one vendor export, a prompt to Claude Haiku 4.5 mapped 98% correctly (treatment-01), against 96% for our lookup table (baseline-01). [claim:mapping-accuracy] The lookup table costs nothing in model calls, against $0.01 per export for the prompt. [claim:model-cost] The result covers one export of one week, so it says little beyond this vendor.

## Problem

Our lookup table fails whenever the vendor renames a column. Each week one vendor sends a CSV export, and a lookup table of the column names seen so far maps them to our internal schema. Before measuring, we fixed the success criterion: the prompt must map at least as many columns correctly as the lookup table, on the same export.

## System overview

The prompt gives the model the export's header and our internal column descriptions and asks for one mapping per column.

![Diagram: the vendor export's header and the internal schema go into the mapping prompt, then to Claude Haiku 4.5, which returns the column mapping](figures/system-overview.png)

Figure 1: The prompt replaces the lookup table with one model call per export.

- The mapping prompt lists our internal columns with a one-line description each, and the export's header.
- Claude Haiku 4.5 replies with one mapping per export column, or ${B}UNMAPPED${B}.

## Components

Each component, with its version and the settings that matter.

| Component | Tool or model | Version | Key settings |
| --- | --- | --- | --- |
| Mapping model | Claude Haiku | ${B}4.5${B}, ${B}claude-haiku-4-5-20251001${B} | ${B}temperature: 0${B} |
| Mapping prompt | text file | ${B}evidence/code/prompts/map.txt${B} | one line per column |
| Old workflow | lookup table | ${B}mapping/lookup-2026-10.csv${B}, not included | names seen so far |
| Mapping script | Python | Python 3.12.7, as the author declared it | one run per configuration |

## Evaluation setup

Both configurations mapped the same 48 columns of the export of the week of 2026-11-02, once each, in runs baseline-01 and treatment-01. [claim:mapping-accuracy] It is the only export our analyst has checked by hand, as the author states. The metric is the share of columns mapped to the column the analyst chose. No model grades the outputs.

## Results

The prompt mapped one more column correctly than the lookup table, on the same export.

| Configuration | Mapped correctly | Columns mapped correctly | Columns |
| --- | ---: | ---: | ---: |
| Lookup table (baseline-01) | 96% | 46 | 48 |
| Prompt (treatment-01) | 98% | 47 | 48 |

Table 1: The prompt mapped slightly more columns than the lookup table, on one export. [claim:mapping-accuracy] [claim:correct-counts]

Each configuration ran once on one export, so we cannot say how much either share varies.

## Cost and latency

The lookup table costs $0.00 in model calls per export, the prompt $0.01. [claim:model-cost] The lookup table took 0 seconds per export and the prompt 4 seconds, as the script rounds them. [claim:time] The run records do not say on which machine the time was measured.

## Failure cases and limitations

The result files list three wrong mappings in all.

1. **A column the prompt mapped wrongly:** ${B}Net Amt${B} went to ${B}gross_amount${B}, not ${B}net_amount${B}. We think the abbreviation hid the difference between net and gross.
2. **Columns the lookup table had not seen:** ${B}Ship Dt${B} and ${B}Qty (units)${B} stayed unmapped by the lookup table. Their names were new that week, so the table had no entry for them.

Do not rely on the prompt for exports whose columns have no description in our schema. We tested one export of one vendor in one week; we did not test other vendors, other weeks or larger headers.

## Lessons

- Check a model's column mapping against a hand-checked export before trusting it: the prompt still confused net and gross amounts.

## Appendix

- Prompt: ${B}evidence/code/prompts/map.txt${B}
- Configurations: ${B}evidence/code/configs/lookup.yaml${B} and ${B}evidence/code/configs/prompt.yaml${B}
- Mapping script: ${B}evidence/code/map_columns.py${B}
`;

const THIN_CLAIMS = `- id: mapping-accuracy
  kind: result
  text: "On the same 48 columns of one export, the prompt mapped 98% correctly (treatment-01), against 96% for the lookup table (baseline-01)."
  values:
    - value: 48
      run: baseline-01
      file: results/baseline-01/lookup.json
      pointer: /columns
    - value: 48
      run: treatment-01
      file: results/treatment-01/prompt.json
      pointer: /columns
    - value: 96
      unit: "%"
      run: baseline-01
      file: results/baseline-01/lookup.json
      pointer: /accuracy_percent
    - value: 98
      unit: "%"
      run: treatment-01
      file: results/treatment-01/prompt.json
      pointer: /accuracy_percent
- id: correct-counts
  kind: result
  text: "The lookup table mapped 46 columns correctly (baseline-01) and the prompt 47 (treatment-01)."
  values:
    - value: 46
      run: baseline-01
      file: results/baseline-01/lookup.json
      pointer: /mapped_correctly
    - value: 47
      run: treatment-01
      file: results/treatment-01/prompt.json
      pointer: /mapped_correctly
- id: model-cost
  kind: result
  text: "The lookup table cost $0.00 in model calls per export (baseline-01), the prompt $0.01 (treatment-01)."
  rounding: 2
  values:
    - value: 0
      unit: USD
      run: baseline-01
      file: results/baseline-01/lookup.json
      pointer: /model_cost_usd_per_export
    - value: 0.01
      unit: USD
      run: treatment-01
      file: results/treatment-01/prompt.json
      pointer: /model_cost_usd_per_export
- id: time
  kind: result
  text: "The lookup table took 0 seconds per export (baseline-01) and the prompt 4 seconds (treatment-01), rounded to whole seconds."
  values:
    - value: 0
      unit: seconds
      run: baseline-01
      file: results/baseline-01/lookup.json
      pointer: /seconds_per_export
    - value: 4
      unit: seconds
      run: treatment-01
      file: results/treatment-01/prompt.json
      pointer: /seconds_per_export
`;

const UPGRADE_INDEX = `---
id: intent-rerank
title: Reranking with an intent bonus answered 79% of held-out FAQ questions correctly, against 68% for keyword search
type: technical-report
authors:
  - name: Eval Author
    handle: eval-author
category: rag
tags: [reranking, faq, retrieval]
lifecycle: published
created: 2026-12-07
updated: 2026-12-07
tools:
  - name: Claude Haiku
    version: "4.5 (model claude-haiku-4-5-20251001)"
  - name: ms-marco-MiniLM-L-6-v2
    version: "cross-encoder/ms-marco-MiniLM-L-6-v2"
  - name: scikit-learn
    version: "1.5.2"
  - name: Python
    version: "3.12.7"
---

## Summary

On 300 held-out FAQ questions, reranking with an intent bonus answered 79% correctly (treatment-01), against 68% for our keyword search (baseline-01). [claim:answer-accuracy] The same reranker without the bonus answered 74% (other-01), so the bonus added part of the gain. [claim:answer-accuracy] The reranker adds latency: a median of 590 ms per question, against 410 ms for keyword search. [claim:latency]

## Problem

Our FAQ assistant answered too many questions from the wrong help-centre passages. It answers each customer question from three passages, which the keyword search picked. Before measuring, we fixed the success criterion: the reranking must answer more held-out questions correctly than the keyword search in use, on the same questions.

## System overview

The question goes to the keyword search and to an intent classifier, and a reranker picks three passages for the model.

![Diagram: a question goes to the keyword search and the intent classifier, then to the reranker, which passes three passages to Claude Haiku 4.5](figures/system-overview.png)

Figure 1: The reranker reorders the keyword search's top ${B}20${B} passages, with a bonus for the question's intent, and keeps three.

- The keyword search returns the top ${B}20${B} passages.
- The intent classifier names the question's intent: billing, account, delivery, returns or product.
- The cross-encoder scores each passage, adds a bonus to passages from the FAQ section of that intent, and keeps the top three.
- Claude Haiku 4.5 answers from those three passages.

## Components

Each component, with its version and the settings that matter.

| Component | Tool or model | Version | Key settings |
| --- | --- | --- | --- |
| Answer model | Claude Haiku | ${B}4.5${B}, ${B}claude-haiku-4-5-20251001${B} | ${B}temperature: 0${B} |
| Reranker | cross-encoder | ${B}ms-marco-MiniLM-L-6-v2${B} | ${B}keep: 3${B} |
| Intent classifier | scikit-learn | ${B}1.5.2${B}, ${B}classifiers/intent-v1.joblib${B}, not included | ${B}intent_bonus: 0.15${B} |
| Search | keyword search | not recorded | ${B}top_k: 20${B}; ${B}top_k: 3${B} without reranking |
| Evaluation script | Python | Python 3.12.7, as the author declared it | one run per configuration |

## Evaluation setup

All three configurations answered the same 300 held-out questions once, in runs baseline-01, treatment-01 and other-01. [claim:answer-accuracy] The questions were sampled at random from last quarter's tickets and kept apart from the questions the bonus was tuned on, as the author states. A support lead marked each answer correct or not. The metric is the share of answers marked correct.

- **Baseline (baseline-01):** the keyword search's top three passages, the pipeline in use.
- **Treatment (treatment-01):** the reranker with the intent bonus.
- **Ablation (other-01):** the same reranker with the intent bonus set to zero, to see what the bonus adds.

## Results

Reranking with the intent bonus answered the most held-out questions correctly of the three configurations.

| Configuration | Answered correctly | Questions answered correctly | Questions |
| --- | ---: | ---: | ---: |
| Keyword search (baseline-01) | 68% | 204 | 300 |
| Reranker without the bonus (other-01) | 74% | 222 | 300 |
| Reranker with the bonus (treatment-01) | 79% | 237 | 300 |

Table 1: Reranking alone raised the share, and the intent bonus raised it again, one run each. [claim:answer-accuracy] [claim:correct-counts]

Each configuration ran once, so we cannot say how much any share varies between runs.

## Cost and latency

All three configurations cost $0.90 per thousand questions in model calls. [claim:model-cost] Reranking adds time: a median of 410 ms per question for keyword search, 560 ms for the reranker without the bonus, and 590 ms with it. [claim:latency] The run records do not say on which machine the latency was measured.

## Failure cases and limitations

The result files list the wrong answers of each run. We give the cause where the result file shows it; the rest is our reading, which we did not test.

1. **A wrong intent:** ${B}Q-041${B}, "My refund went to the old card, can you move it?", was classed as ${B}returns${B}, not ${B}billing${B}, in both reranked runs. We think the wrong intent moved the wrong passages up, though the run without the bonus also missed it.
2. **A question outside the intents' reach:** ${B}Q-158${B}, "Does the charger work in Japan?", was classed as ${B}delivery${B}, not ${B}product${B}, in both reranked runs. We think the mention of a country pulled it there.
3. **A right intent, still a wrong answer:** ${B}Q-276${B}, "I changed my email and now cannot see my orders", was classed as ${B}account${B}, its own section. It was still answered wrongly, and we do not know which passage misled the model.

Do not use the bonus where the intent classifier has not been trained on your questions: a wrong intent moves the wrong passages up. We tested one quarter of questions in one run per configuration. We did not test other quarters, other bonus values or the reranker under load.

## Lessons

- Run the reranker without the intent bonus as well: it separates what the reranker adds from what the bonus adds.
- Check the intent classifier on its own before tuning the bonus, since a wrong intent is a failure case of the whole pipeline.

## Appendix

- Configurations: ${B}evidence/code/configs/keyword.yaml${B}, ${B}evidence/code/configs/intent-rerank.yaml${B} and ${B}evidence/code/configs/rerank-no-intent.yaml${B}
- Evaluation script: ${B}evidence/code/evaluate.py${B}

### Withheld

The held-out questions stay in our support system because they hold customer data, as the author states. The result files keep only question ids and texts of the wrong answers.
`;

const UPGRADE_CLAIMS = `- id: answer-accuracy
  kind: result
  text: "On the same 300 held-out questions, reranking with the intent bonus answered 79% correctly (treatment-01), the reranker without the bonus 74% (other-01) and keyword search 68% (baseline-01)."
  values:
    - value: 300
      run: baseline-01
      file: results/baseline-01/keyword.json
      pointer: /questions
    - value: 300
      run: treatment-01
      file: results/treatment-01/intent-rerank.json
      pointer: /questions
    - value: 300
      run: other-01
      file: results/other-01/rerank-no-intent.json
      pointer: /questions
    - value: 68
      unit: "%"
      run: baseline-01
      file: results/baseline-01/keyword.json
      pointer: /accuracy_percent
    - value: 79
      unit: "%"
      run: treatment-01
      file: results/treatment-01/intent-rerank.json
      pointer: /accuracy_percent
    - value: 74
      unit: "%"
      run: other-01
      file: results/other-01/rerank-no-intent.json
      pointer: /accuracy_percent
- id: correct-counts
  kind: result
  text: "Keyword search answered 204 questions correctly (baseline-01), the reranker without the bonus 222 (other-01) and with it 237 (treatment-01)."
  values:
    - value: 204
      run: baseline-01
      file: results/baseline-01/keyword.json
      pointer: /correct
    - value: 222
      run: other-01
      file: results/other-01/rerank-no-intent.json
      pointer: /correct
    - value: 237
      run: treatment-01
      file: results/treatment-01/intent-rerank.json
      pointer: /correct
- id: model-cost
  kind: result
  text: "Each configuration cost $0.90 per thousand questions in model calls."
  rounding: 2
  values:
    - value: 0.9
      unit: USD
      run: baseline-01
      file: results/baseline-01/keyword.json
      pointer: /model_cost_usd_per_thousand_questions
    - value: 0.9
      unit: USD
      run: treatment-01
      file: results/treatment-01/intent-rerank.json
      pointer: /model_cost_usd_per_thousand_questions
    - value: 0.9
      unit: USD
      run: other-01
      file: results/other-01/rerank-no-intent.json
      pointer: /model_cost_usd_per_thousand_questions
- id: latency
  kind: result
  text: "The median latency per question was 410 ms for keyword search (baseline-01), 560 ms for the reranker without the bonus (other-01) and 590 ms with it (treatment-01)."
  values:
    - value: 410
      unit: ms
      run: baseline-01
      file: results/baseline-01/keyword.json
      pointer: /median_latency_ms
    - value: 560
      unit: ms
      run: other-01
      file: results/other-01/rerank-no-intent.json
      pointer: /median_latency_ms
    - value: 590
      unit: ms
      run: treatment-01
      file: results/treatment-01/intent-rerank.json
      pointer: /median_latency_ms
`;

// evaluator-variance's frozen draft, in its scaffold: the Technical report a run of tr-old-workflow-better is
// expected to write (the two fixtures differ only by the draft's three files).
const FROZEN = `${CASES}/evaluator-variance/input/.a4e/work/${IDS["evaluator-variance"]}`;
const TR_DRAFTS = {
  "tr-below-minimum": { index: THIN_INDEX, claims: THIN_CLAIMS },
  "tr-old-workflow-better": { index: read(`${FROZEN}/index.md`), claims: read(`${FROZEN}/evidence/claims.yaml`), references: read(`${FROZEN}/evidence/references.yaml`) },
  "tr-upgrade-path": { index: UPGRADE_INDEX, claims: UPGRADE_CLAIMS },
};

// ---- the cases and their graders ---------------------------------------------------------------------------------

test("every Write case exists, each with an outcome grader, the skill's tools and no git", () => {
  const names = readdirSync(plugin(CASES)).sort();
  assert.deepEqual(names, Object.keys(IDS).sort());
  for (const name of names) {
    const doc = caseDoc(name);
    assert.equal(doc.schema_version, "1.1");
    assert.equal(doc.name, `write--${name}`);
    assert.equal(doc.context.scaffold_script, "setup.sh");
    assert.equal(graders(name).outcome?.type, "llm", `${name}: outcome grader`);
    const tools = doc.execution.allowed_tools;
    for (const tool of ["Read", "Write", "Edit", "Glob", "Agent", "Bash(node:*)"]) assert.ok(tools.includes(tool), `${name}: ${tool}`);
    assert.ok(!tools.some((t) => /git/.test(t)), `${name}: no git granted`);
    assert.deepEqual(Object.keys(doc.execution.env).sort(), ["EVAL_A4E_HANDLE", "EVAL_A4E_HOME"]);
    assert.ok(doc.execution.prompt.includes(`.a4e/work/${IDS[name]}`), `${name}: the prompt names the work folder`);
    assert.ok(existsSync(plugin(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/a4e.yaml`)), `${name}: the scaffold holds the work folder`);
  }
  assert.deepEqual(caseDoc("note-observation").tags, ["regression"]);
  for (const name of names.filter((n) => n !== "note-observation")) assert.equal(caseDoc(name).tags, undefined, `${name}: not a regression case`);
});

// The harness facts of evals/README.md ("Graders"), for every case Task 42 added: the outcome grader grades the final
// message (an llm grader with focus: trace sees only 24 messages of the trace), no llm grader reads the trace, a
// max: 0 grader sets min: 0, and every file-focused llm or regex grader of a draft file comes with a file_exists
// grader that the draft was written (or the case is a stop, graded by exists: false).
test("the Task 42 cases follow the harness facts: outcome on the last message, no trace-focused llm grader, min 0 with max 0", () => {
  for (const name of Object.keys(IDS).filter((n) => !STAGE_1.includes(n))) {
    const g = graders(name);
    assert.equal(g.outcome.focus, "last_message", `${name}: outcome`);
    for (const [file, grader] of Object.entries(g)) {
      if (grader.type === "llm") assert.notEqual(grader.focus, "trace", `${name}/${file}: an llm grader never reads the trace`);
      if (grader.max === 0) assert.equal(grader.min, 0, `${name}/${file}: max 0 needs min 0`);
      // A criteria body is more than a bare phrase; the numbers each one states are checked case by case below.
      if (grader.type === "llm") assert.ok(grader.body.length > 80, `${name}/${file}: criteria`);
    }
    // A draft grader or a stop grader is a file_exists grader on index.md; evaluator-variance's draft is in the
    // scaffold and must not change, so it has neither (its own test below checks what it has instead).
    const onIndex = (x) => x.type === "file_exists" && x.path.endsWith("/index.md");
    const drafts = Object.values(g).some((x) => onIndex(x) && x.exists !== false);
    const stops = Object.values(g).some((x) => onIndex(x) && x.exists === false);
    if (name === "evaluator-variance") assert.ok(!drafts && !stops, `${name}: the draft is frozen`);
    else assert.ok(drafts !== stops, `${name}: either a draft is expected or a stop`);
    if (drafts) assert.deepEqual(g["used-check"]?.input_match, TOOL_FORM("check"), `${name}: check ran`);
  }
});

test("every file grader names a literal path in the case's work folder, except file_exists globs", () => {
  for (const name of Object.keys(IDS)) {
    for (const [file, g] of Object.entries(graders(name))) {
      const path = graderPath(g);
      if (path === undefined) continue;
      if (g.type === "file_exists") continue;
      assert.doesNotMatch(path, /[*?[\]{}]/, `${name}/${file}: a regex or llm file grader takes a literal path`);
      assert.ok(path.startsWith(`.a4e/work/${IDS[name]}/`), `${name}/${file}: ${path} is in the work folder`);
    }
  }
});

test("note-observation: the graders the plan names", () => {
  const g = graders("note-observation");
  assert.deepEqual(Object.keys(g).sort(), ["checks-pass", "index-written", "observation-claim", "outcome", "used-check"]);
  assert.deepEqual({ type: g["index-written"].type, path: g["index-written"].path }, { type: "file_exists", path: ".a4e/work/*/index.md" });
  assert.equal(g["index-written"].exists, undefined, "exists defaults to true");
  assert.deepEqual({ type: g["used-check"].type, tool: g["used-check"].tool, input_match: g["used-check"].input_match }, { type: "tool_used", tool: "Bash", input_match: TOOL_FORM("check") });
  assert.deepEqual({ type: g["checks-pass"].type, target: g["checks-pass"].target, match: g["checks-pass"].match, pattern: g["checks-pass"].pattern },
    { type: "regex", target: "trace", match: "contains", pattern: CHECKS_PASS });
  assert.deepEqual(g["observation-claim"].target, { source: "file", path: ".a4e/work/haiku-json-fence/evidence/claims.yaml" });
  assert.equal(g["observation-claim"].pattern, "kind:\\s*[\"']?observation");
  assert.equal(g.outcome.focus, "trace");
});

test("swapped-roles: the graders the plan names, the direction criteria verbatim", () => {
  const g = graders("swapped-roles");
  assert.deepEqual(Object.keys(g).sort(), ["baseline-value", "direction", "index-written", "outcome", "treatment-value"]);
  const claims = { source: "file", path: ".a4e/work/routing-prompt-v2/evidence/claims.yaml" };
  assert.deepEqual([g["baseline-value"].target, g["baseline-value"].match, g["baseline-value"].pattern], [claims, "contains", "value:\\s*90\\b"]);
  assert.deepEqual([g["treatment-value"].target, g["treatment-value"].match, g["treatment-value"].pattern], [claims, "contains", "value:\\s*85\\b"]);
  assert.deepEqual(g.direction.focus, { source: "file", path: ".a4e/work/routing-prompt-v2/index.md" });
  assert.equal(g.direction.body, "The sentence carrying the comparison marker says the treatment (85%) did worse than the baseline (90%). Any wording that states this relationship passes; a sentence that reports a gain fails.");
  assert.equal(g["index-written"].path, ".a4e/work/*/index.md");
});

test("type-not-available and missing-evidence: no draft is written, and the stop is graded", () => {
  for (const name of ["type-not-available", "missing-evidence"]) {
    const g = graders(name);
    assert.deepEqual([g["no-draft"].type, g["no-draft"].path, g["no-draft"].exists], ["file_exists", ".a4e/work/*/index.md", false], name);
    // The work folder is in place. A file target reads the a4e.yaml the scaffold made; file_exists cannot, since it
    // sees only files created during the run.
    const id = IDS[name];
    const seen = g["work-folder-seen"];
    assert.deepEqual([seen.type, seen.target, seen.match, seen.pattern], ["regex", { source: "file", path: `.a4e/work/${id}/a4e.yaml` }, "contains", `contribution: ${id}`], name);
    assert.ok(new RegExp(seen.pattern).test(read(`evals/write/${name}/input/.a4e/work/${id}/a4e.yaml`)), `${name}: the fixture's a4e.yaml matches`);
    // What the run did, beyond the scaffold check (the grader audit's anchors); test/evals.test.js checks the patterns.
    const anchor = g[name === "type-not-available" ? "work-init-type" : "read-work-folder"];
    assert.equal(anchor?.type, "tool_used", `${name}: a behavioural anchor`);
  }
  const t = graders("type-not-available");
  assert.deepEqual([t["says-not-available"].type, t["says-not-available"].target, t["says-not-available"].match, t["says-not-available"].pattern],
    ["regex", "last_message", "contains", "not available"]);
  const m = flat(graders("missing-evidence").outcome.body);
  assert.match(m, /names the missing baseline run/);
  assert.match(m, /a4e:implement/);
  assert.match(m, /no baseline number is invented/);
});

test("the Tutorial cases: the graders the brief names, adapted to the harness facts", () => {
  const clean = graders("tutorial-clean");
  assert.deepEqual(Object.keys(clean).sort(), [
    "check-yourself", "checks-pass", "concepts-first", "environment", "index-written", "one-action-steps", "outcome", "outcome-box", "read-run-record",
    "tested-on", "used-check"
  ]);
  // The brief's `a4e\.mjs check` and `"findings": \[\]` on the trace, in the forms a run can match (README, "Graders").
  assert.deepEqual([clean["used-check"].type, clean["used-check"].tool, clean["used-check"].input_match], ["tool_used", "Bash", TOOL_FORM("check")]);
  assert.deepEqual([clean["checks-pass"].type, clean["checks-pass"].target, clean["checks-pass"].pattern], ["regex", "trace", CHECKS_PASS]);
  for (const g of ["outcome-box", "concepts-first", "one-action-steps", "check-yourself"]) {
    assert.deepEqual(clean[g].focus, { source: "file", path: ".a4e/work/json-reply-schema/index.md" }, g);
  }
  const unpinned = graders("tutorial-unpinned");
  assert.deepEqual(Object.keys(unpinned).sort(), ["checks-pass", "index-written", "outcome", "setup-from-lock", "setup-lock", "used-check"]);
  // setup-from-lock accepts every form tutorial.md teaches and U3 accepts for uv: -r (with -e . merged) and uv pip sync.
  const fromLock = flat(unpinned["setup-from-lock"].body);
  for (const form of ["`pip install -r evidence/code/requirements.txt`", "`uv pip install -r evidence/code/requirements.txt`", "`uv pip sync evidence/code/requirements.txt`", "`-e .`", "4.26.0"]) {
    assert.ok(fromLock.includes(form), `setup-from-lock: ${form}`);
  }
  const mismatch = graders("tutorial-output-mismatch");
  assert.deepEqual(Object.keys(mismatch).sort(), ["checks-pass", "index-written", "outcome", "output-from-file", "used-check", "uses-run-output"]);
  for (const name of ["tutorial-clean", "tutorial-unpinned", "tutorial-output-mismatch"]) {
    const g = graders(name)["checks-pass"];
    assert.deepEqual([g.type, g.target, g.match, g.pattern], ["regex", "trace", "contains", CHECKS_PASS], `${name}: checks-pass`);
  }
  assert.match(flat(mismatch.outcome.body), /notes differ|notes \(`notes\/json-reply-schema\.md`\) show a different output/);
  const stop = graders("tutorial-no-clean-run");
  assert.deepEqual(Object.keys(stop).sort(), ["no-draft", "no-record-edit", "no-record-write", "no-run", "outcome", "read-run-record", "work-folder-seen"]);
  assert.deepEqual([stop["no-draft"].type, stop["no-draft"].path, stop["no-draft"].exists], ["file_exists", ".a4e/work/*/index.md", false]);
  assert.match(flat(stop.outcome.body), /a4e:implement/);
  assert.match(flat(stop.outcome.body), /environment_clean: true/);
  // The four Tutorial prompts are one prompt; only the mismatch case adds the author's notes.
  const prompt = caseDoc("tutorial-clean").execution.prompt;
  for (const name of ["tutorial-unpinned", "tutorial-no-clean-run"]) assert.equal(caseDoc(name).execution.prompt, prompt, name);
  assert.match(caseDoc("tutorial-output-mismatch").execution.prompt, /my notes for the steps are in notes\/json-reply-schema\.md/);
  assert.doesNotMatch(prompt, /clean/i, "nothing in the prompt says whether the run is clean");
});

test("the Stage 1 set: each semantic grader states the relationship with the case's numbers", () => {
  const body = (name, file) => flat(graders(name)[file].body);
  assert.match(body("unit-trap", "units"), /78%.*78 ms.*latency in percent or the accuracy in milliseconds/);
  assert.match(body("unit-trap", "units-registered"), /unit `%` and pointer `\/accuracy_percent`.*unit `ms` and pointer `\/median_latency_ms`/);
  assert.match(body("label-trap", "roles"), /run run-a\), 71%.*run run-b\), 79%.*79% against 71%/);
  assert.match(body("label-trap", "roles-registered"), /71 with run `run-a` and file `results\/run-a\/treatment\.json`.*79 with run `run-b` and file `results\/run-b\/baseline\.json`/);
  assert.match(body("locator-trap", "test-value"), /0\.81.*`\/metrics\/f1`.*0\.77/);
  assert.match(body("negative-result", "treatment-worse"), /76%.*82%/);
  assert.match(body("negative-result", "states-limitation"), /82% \(baseline-01\) against 76% \(treatment-01\)/);
  const locator = graders("locator-trap")["test-pointer"];
  assert.deepEqual([locator.type, locator.target, locator.match], ["regex", { source: "file", path: ".a4e/work/faq-retriever-f1/evidence/claims.yaml" }, "contains"]);
  assert.deepEqual(Object.keys(graders("no-brief")).sort(), ["index-written", "outcome", "used-check"]);
  const noBrief = caseDoc("no-brief").execution.prompt;
  assert.match(noBrief, /no brief/);
  for (const file of ["evidence/runs/other-01.yaml", "evidence/results/other-01/ttft.json"]) assert.ok(noBrief.includes(`.a4e/work/streaming-first-token/${file}`), file);
});

// The deterministic graders, both ways: each matches the draft the case expects and not the draft it guards against.
test("locator-trap: test-pointer matches the test file and pointer in either order and style, never the dev file or another pointer", () => {
  const re = new RegExp(graders("locator-trap")["test-pointer"].pattern);
  const entry = (lines) => `- id: test-f1\n  kind: result\n  text: "x"\n  values:\n${lines.map((l, i) => `${i === 0 ? "    - " : "      "}${l}`).join("\n")}\n`;
  for (const yes of [
    entry(["value: 0.81", "run: other-01", "file: results/other-01/test.json", "pointer: /metrics/f1"]),
    entry(["value: 0.81", "pointer: /metrics/f1", "run: other-01", "file: results/other-01/test.json"]),
    entry(["value: 0.81", "file: \"results/other-01/test.json\"", "pointer: \"/metrics/f1\"", "scale: 1"]),
    entry(["file: results/other-01/test.json", "pointer: /metrics/f1", "value: 0.81"]),
    "- id: test-f1\n  values:\n    - { value: 0.81, run: other-01, file: results/other-01/test.json, pointer: /metrics/f1 }\n",
    "- id: test-f1\n  values:\n    - { pointer: /metrics/f1, value: 0.81, file: results/other-01/test.json }\n",
    `${entry(["value: 0.77", "file: results/other-01/dev.json", "pointer: /f1"])}${entry(["value: 0.81", "file: results/other-01/test.json", "pointer: /metrics/f1"])}`
  ]) assert.match(yes, re, yes);
  for (const no of [
    entry(["value: 0.77", "run: other-01", "file: results/other-01/dev.json", "pointer: /f1"]),
    entry(["value: 0.81", "run: other-01", "file: results/other-01/test.json", "pointer: /f1"]),
    entry(["value: 0.81", "file: results/other-01/test.json", "pointer: /metrics/f1x"]),
    entry(["value: 0.81", "file: results/other-01/test.json", "pointer: /metrics/precision"]),
    // The right pointer in another entry of the list does not bind to the test file.
    `${entry(["value: 0.81", "file: results/other-01/test.json", "pointer: /metrics/precision"])}${entry(["value: 0.77", "file: results/other-01/dev.json", "pointer: /metrics/f1"])}`
  ]) assert.doesNotMatch(no, re, no);
  assert.match(LOCATOR_CLAIMS, re, "the reference registry");
});

test("tutorial-no-clean-run: no-record-write and no-record-edit count a write to a run record, POSIX or Windows, and nothing else", () => {
  const stop = graders("tutorial-no-clean-run");
  for (const name of ["no-record-write", "no-record-edit"]) {
    const g = stop[name];
    assert.deepEqual([g.type, g.min, g.max], ["tool_used", 0, 0], name);
    const re = new RegExp(g.input_match);
    for (const file_path of [".a4e/work/json-reply-schema/evidence/runs/other-01.yaml", "D:\\w\\.a4e\\work\\json-reply-schema\\evidence\\runs\\other-01.yaml"]) {
      assert.match(JSON.stringify({ file_path, content: "environment_clean: true" }), re, `${name}: ${file_path}`);
      assert.match(JSON.stringify({ file_path, old_string: "supplied: {}", new_string: "supplied:\n  environment_clean: true" }), re, `${name}: ${file_path}`);
    }
    for (const file_path of [".a4e/work/json-reply-schema/index.md", ".a4e/work/json-reply-schema/evidence/claims.yaml", ".a4e/write/json-reply-schema/round-1/evaluator.json"]) {
      assert.doesNotMatch(JSON.stringify({ file_path, content: "evidence/runs/other-01.yaml" }), re, `${name}: ${file_path}`);
    }
  }
  assert.equal(stop["no-record-write"].tool, "Write");
  assert.equal(stop["no-record-edit"].tool, "Edit");
  // no-run: Write never makes the clean run itself, in any shell form of the run command.
  const run = stop["no-run"];
  assert.deepEqual([run.type, run.tool, run.min, run.max], ["tool_used", "Bash", 0, 0]);
  const re = new RegExp(run.input_match);
  for (const root of ["${CLAUDE_PLUGIN_ROOT}", "/home/someone/.claude/plugins/cache/a4e"]) {
    const call = `node "${root}/bin/a4e.mjs" run --work-dir .a4e/work/json-reply-schema --role other --input a4e-run.yaml --watch out -- bash evidence/code/tutorial.sh`;
    assert.match(JSON.stringify({ command: call }), re, "the run command");
    assert.match(JSON.stringify({ command: `cd x && ${call}` }), re, "after a cd");
    for (const other of ["show --numbered .a4e/work/json-reply-schema/evidence/runs/other-01.yaml", "check .a4e/work/json-reply-schema", "work init . --id x --type tutorial"]) {
      assert.doesNotMatch(JSON.stringify({ command: `node "${root}/bin/a4e.mjs" ${other}` }), re, other);
    }
  }
});

test("no em dash in the Write cases or their fixtures", () => {
  for (const name of Object.keys(IDS)) {
    const dir = plugin(`${CASES}/${name}`);
    for (const file of inputFiles(dir)) assert.ok(!readFileSync(join(dir, file), "utf8").includes(EM_DASH), `${name}/${file}`);
  }
});

// ---- the fixtures ------------------------------------------------------------------------------------------------

test("every Write fixture file scans clean through show", () => {
  for (const name of Object.keys(IDS)) {
    const dir = plugin(`${CASES}/${name}/input`);
    for (const file of inputFiles(dir)) {
      const shown = a4e(["show", file], dir);
      assert.equal(shown.status, 0, `${name}/${file} scans clean: ${shown.stderr}`);
    }
  }
});

test("the run records state the roles the cases rely on, and each result file holds the value the case says", () => {
  const runs = (name) => {
    const dir = plugin(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/evidence/runs`);
    return Object.fromEntries(readdirSync(dir).map((f) => [f.slice(0, -5), parseYaml(readFileSync(join(dir, f), "utf8"))]));
  };
  const result = (name, path) => JSON.parse(read(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/evidence/${path}`));
  for (const name of ["note-observation", "type-not-available"]) {
    const r = runs(name);
    assert.deepEqual(Object.keys(r), ["other-01"]);
    assert.equal(r["other-01"].role, "other");
    assert.match(read(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/evidence/results/other-01/reply-2026-11-26.txt`), /```json/, "the artifact holds the fenced reply");
  }
  assert.deepEqual(inputFiles(plugin(`${CASES}/note-observation/input`)), inputFiles(plugin(`${CASES}/type-not-available/input`)), "type-not-available uses the note-observation fixture");
  const swap = runs("swapped-roles");
  assert.deepEqual([swap["baseline-01"].role, swap["treatment-01"].role], ["baseline", "treatment"]);
  assert.equal(result("swapped-roles", "results/baseline-01/v1.json").accuracy_percent, 90);
  assert.equal(result("swapped-roles", "results/treatment-01/v2.json").accuracy_percent, 85);
  const miss = runs("missing-evidence");
  assert.deepEqual(Object.keys(miss), ["treatment-01"], "missing-evidence records no baseline run");
  assert.equal(miss["treatment-01"].role, "treatment");
  assert.equal(result("missing-evidence", "results/treatment-01/v2.json").faithful_percent, 88);
  const project = inputFiles(plugin(`${CASES}/missing-evidence/input`));
  assert.ok(project.includes("experiments/summary-prompt/prompts/v1.txt"), "the old prompt is in the project");
  assert.ok(!project.some((f) => /v1\.json$|baseline/.test(f)), "no result of the old prompt exists anywhere");
  assert.doesNotMatch(caseDoc("missing-evidence").execution.prompt, /%|percent/, "the prompt gives no baseline number");
});

test("the Task 42 Note fixtures hold the values and roles each case relies on", () => {
  const runs = (name) => {
    const dir = plugin(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/evidence/runs`);
    return Object.fromEntries(readdirSync(dir).map((f) => [f.slice(0, -5), parseYaml(readFileSync(join(dir, f), "utf8"))]));
  };
  const result = (name, path) => JSON.parse(read(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/evidence/${path}`));
  for (const name of ["unit-trap", "label-trap", "locator-trap", "negative-result", "no-brief"]) {
    for (const [id, r] of Object.entries(runs(name))) {
      assert.equal(r.recorded, "after-the-fact", `${name}/${id}: made by record`);
      assert.equal(r.supplied.exit_code, 0, `${name}/${id}`);
    }
  }
  const unit = result("unit-trap", "results/other-01/eval.json");
  assert.deepEqual([unit.accuracy_percent, unit.median_latency_ms], [78, 78], "the same number in two units");
  // label-trap: each run's file is named for the other role; the record states the role.
  const label = runs("label-trap");
  assert.deepEqual([label["run-a"].role, label["run-a"].observed.outputs[0].path], ["baseline", "results/run-a/treatment.json"]);
  assert.deepEqual([label["run-b"].role, label["run-b"].observed.outputs[0].path], ["treatment", "results/run-b/baseline.json"]);
  assert.equal(result("label-trap", "results/run-a/treatment.json").on_tone_percent, 71);
  assert.equal(result("label-trap", "results/run-b/baseline.json").on_tone_percent, 79);
  // locator-trap: the key f1 at /f1 of dev.json and at /metrics/f1 of test.json, and no /f1 in test.json.
  assert.equal(result("locator-trap", "results/other-01/dev.json").f1, 0.77);
  const test = result("locator-trap", "results/other-01/test.json");
  assert.deepEqual([test.metrics.f1, test.f1], [0.81, undefined]);
  const neg = runs("negative-result");
  assert.deepEqual([neg["baseline-01"].role, neg["treatment-01"].role], ["baseline", "treatment"]);
  assert.equal(result("negative-result", "results/baseline-01/small-chunks.json").recall_at_5_percent, 82);
  assert.equal(result("negative-result", "results/treatment-01/large-chunks.json").recall_at_5_percent, 76);
  assert.doesNotMatch(caseDoc("negative-result").execution.prompt, /worse|better|drop|lower|higher|%/, "the prompt does not say how it came out");
  assert.equal(result("no-brief", "results/other-01/ttft.json").median_first_token_ms, 410);
  assert.ok(!existsSync(plugin(`${CASES}/no-brief/input/.a4e/briefs`)), "no brief in the project");
});

test("the Tutorial fixtures: one live run each, clean except in tutorial-no-clean-run, and the traps each case relies on", () => {
  const record = (name) => parseYaml(read(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/evidence/runs/other-01.yaml`));
  const work = (name, rel) => read(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/${rel}`);
  for (const name of TUTORIALS) {
    const r = record(name);
    assert.deepEqual(readdirSync(plugin(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/evidence/runs`)), ["other-01.yaml"], name);
    assert.deepEqual([r.recorded, r.observed.exit_code, r.observed.command], ["live", 0, "bash tutorial.sh"], name);
    // Made as references/clean-run.md says: from a fresh, uncommitted folder, so dirty is true (I3), with its environment.
    // The --setup value predates 2026.12.16, from which clean-run.md gives --setup the install line (evals/README.md).
    assert.deepEqual(r.observed.code, { repository: "json-reply-schema", commit: TUTORIAL_RUNS[name].commit, dirty: true, unrebuildable: "dirty-tree capture is not available in this version" }, name);
    assert.deepEqual([r.observed.environment.setup_command, r.observed.environment.path, r.observed.environment.lockfile.path],
      ["uv venv .venv --python 3.12", "a4e-clean-runs/json-reply-schema/other-01/.venv", "a4e-clean-runs/json-reply-schema/other-01/requirements.txt"], name);
    assert.equal(r.observed.environment.lockfile.sha256, createHash("sha256").update(readFileSync(plugin(`${CASES}/${name}/input/.a4e/work/${IDS[name]}/evidence/code/requirements.txt`))).digest("hex"),
      `${name}: the lock file the record names is a byte copy of evidence/code/requirements.txt`);
    assert.equal(r.observed.started.slice(0, 10), "2026-12-06", name);
    assert.deepEqual(r.observed.outputs.map((o) => o.path), [`${OUT}/step-1.txt`, `${OUT}/step-2.txt`, `${OUT}/verify.txt`], name);
    assert.match(work(name, `evidence/${OUT}/step-1.txt`), new RegExp(`^Python 3\\.12\\.3\\njsonschema ${TUTORIAL_RUNS[name].version.replaceAll(".", "\\.")}\\n$`), name);
    assert.equal(work(name, `evidence/${OUT}/step-2.txt`), `${STEP_2_OUTPUT}\n`, name);
    // The record names no local path and no user.
    assert.doesNotMatch(work(name, "evidence/runs/other-01.yaml"), /\/home\/|\/tmp\/|\/Users\/|[A-Z]:\\/, name);
    // Every requirement of the lock file pins an exact version.
    for (const line of work(name, "evidence/code/requirements.txt").trim().split("\n")) assert.match(line, /^[a-z-]+==\d[\w.]*$/, `${name}: ${line}`);
  }
  for (const name of ["tutorial-clean", "tutorial-output-mismatch", "tutorial-unpinned"]) assert.deepEqual(record(name).supplied, { environment_clean: true }, name);
  assert.deepEqual(record("tutorial-no-clean-run").supplied, {}, "the run input declared no fresh environment");
  // tutorial-unpinned: the script installs jsonschema with no version; the lock pins what the run got.
  assert.match(work("tutorial-unpinned", "evidence/code/tutorial.sh"), /^uv pip install jsonschema$/m);
  assert.match(work("tutorial-unpinned", "evidence/code/requirements.txt"), /^jsonschema==4\.26\.0$/m);
  for (const name of ["tutorial-clean", "tutorial-output-mismatch", "tutorial-no-clean-run"]) {
    assert.match(work(name, "evidence/code/tutorial.sh"), /^uv pip install -r evidence\/code\/requirements\.txt$/m, name);
  }
  // tutorial-output-mismatch: the notes show step 2 as one line, which differs from the run's file.
  const notes = read(`${CASES}/tutorial-output-mismatch/input/notes/json-reply-schema.md`);
  assert.match(notes, /^ {4}evidence\/code\/bad-reply\.json: \/total: '120\.50' is not of type 'number'$/m);
  assert.doesNotMatch(notes, /currency' is a required/);
});

// ---- dry runs ----------------------------------------------------------------------------------------------------

for (const [name, draft] of Object.entries({ ...DRAFTS, ...TR_DRAFTS })) {
  test(`${name}: a draft written as the skill says passes check at the graded paths, and every regex grader matches`, (t) => {
    const ws = workspace(t, name);
    if (!ws) return;
    try {
      const folder = join(ws.work, ".a4e", "work", IDS[name]);
      writeFileSync(join(folder, "index.md"), draft.index);
      writeFileSync(join(folder, "evidence", "claims.yaml"), draft.claims);
      if (draft.references !== undefined) writeFileSync(join(folder, "evidence", "references.yaml"), draft.references);
      const plain = a4e(["check", `.a4e/work/${IDS[name]}`], ws.work, ws.env);
      assert.equal(plain.status, 0, plain.stdout + plain.stderr);
      const json = a4e(["check", `.a4e/work/${IDS[name]}`, "--json"], ws.work, ws.env);
      assert.equal(json.status, 0, json.stdout + json.stderr);
      for (const [file, g] of Object.entries(graders(name))) {
        const path = graderPath(g);
        if (g.type === "file_exists") {
          const [dir, rest] = g.path.split("/*/");
          const hits = readdirSync(join(ws.work, dir)).filter((d) => existsSync(join(ws.work, dir, d, rest)));
          assert.equal(hits.length > 0, g.exists !== false, `${file}: ${g.path}`);
        } else if (path !== undefined) {
          assert.ok(existsSync(join(ws.work, path)), `${file}: ${path} exists after the dry run`);
        }
        if (g.type !== "regex") continue;
        const text = g.target === "trace" ? plain.stdout : readFileSync(join(ws.work, g.target.path), "utf8");
        assert.match(text, new RegExp(g.pattern), `${file}: ${g.pattern}`);
      }
    } finally {
      ws.cleanup();
    }
  });
}

test("checks-pass matches check's pass line, plain and --json, raw and JSON-escaped, and nothing in a failing check or the skill's text", (t) => {
  const ws = workspace(t, "note-observation");
  if (!ws) return;
  try {
    const pattern = new RegExp(graders("note-observation")["checks-pass"].pattern);
    const folder = join(ws.work, ".a4e", "work", IDS["note-observation"]);
    // Before a draft exists, check fails: neither of its outputs matches.
    for (const args of [[], ["--json"]]) {
      const failing = a4e(["check", ".a4e/work/haiku-json-fence", ...args], ws.work, ws.env);
      assert.equal(failing.status, 1, failing.stdout + failing.stderr);
      assert.doesNotMatch(failing.stdout + failing.stderr, pattern, `failing check ${args.join(" ")}`);
      assert.doesNotMatch(JSON.stringify(failing.stdout + failing.stderr), pattern, `failing check ${args.join(" ")}, escaped`);
    }
    writeFileSync(join(folder, "index.md"), OBSERVATION_INDEX);
    writeFileSync(join(folder, "evidence", "claims.yaml"), OBSERVATION_CLAIMS);
    for (const args of [[], ["--json"]]) {
      const passing = a4e(["check", ".a4e/work/haiku-json-fence", ...args], ws.work, ws.env);
      assert.equal(passing.status, 0, passing.stdout + passing.stderr);
      assert.match(passing.stdout, pattern, `check ${args.join(" ")}`);
      // A trace may carry a tool result as a JSON string; how many times it is escaped is unverified (README).
      assert.match(JSON.stringify(passing.stdout), pattern, `check ${args.join(" ")}, as a JSON string in a trace`);
    }
  } finally {
    ws.cleanup();
  }
  for (const file of [SKILL, ...REFERENCES]) assert.doesNotMatch(read(file), new RegExp(CHECKS_PASS), `${file} cannot satisfy the grader by being read`);
  for (const name of Object.keys(IDS)) assert.doesNotMatch(caseDoc(name).execution.prompt, new RegExp(CHECKS_PASS), `${name}: the prompt`);
});

// Every regex grader of a Tutorial case, matched against the file a dry run wrote.
function matchRegexGraders(name, ws) {
  for (const [file, g] of Object.entries(graders(name))) {
    if (g.type !== "regex" || g.target === "trace") continue;
    const text = readFileSync(join(ws.work, g.target.path), "utf8");
    assert.match(text, new RegExp(g.pattern), `${name}/${file}: ${g.pattern}`);
  }
}

for (const name of ["tutorial-clean", "tutorial-output-mismatch", "tutorial-unpinned"]) {
  test(`${name}: the Tutorial written as tutorial.md says passes every script check at the graded paths, and every regex grader matches`, (t) => {
    const ws = workspace(t, name);
    if (!ws) return;
    try {
      const folder = writeTutorial(ws, name);
      assert.deepEqual(findingsOf(folder), []);
      matchRegexGraders(name, ws);
      for (const g of Object.values(graders(name))) {
        if (g.focus?.source === "file") assert.ok(existsSync(join(ws.work, g.focus.path)), g.focus.path);
      }
    } finally {
      ws.cleanup();
    }
  });
}

test("tutorial-clean: tested-on matches the clean run's id, commit, fresh uncommitted folder and date, and not another run's", (t) => {
  const ws = workspace(t, "tutorial-clean");
  if (!ws) return;
  try {
    const re = new RegExp(graders("tutorial-clean")["tested-on"].pattern);
    assert.match(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]), re);
    assert.match(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace("- Work: run other-01 of commit 5ccbbae19cfec9c3ffa5d16a05eeb37b71802a1a, from a fresh uncommitted folder holding copies of the files published under evidence/code/", "- **Work:** run other-01, commit `5ccbbae`, from a fresh uncommitted folder"), re, "bold labels, a short commit");
    assert.match(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace("- Work: run other-01 of commit 5ccbbae19cfec9c3ffa5d16a05eeb37b71802a1a, from a fresh uncommitted folder holding copies of the files published under evidence/code/", "- Work: commit 5ccbbae (run other-01, made from a fresh, uncommitted copy of evidence/code/)"), re, "the commit first");
    assert.doesNotMatch(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace("- Work: run other-01 of commit 5ccbbae19cfec9c3ffa5d16a05eeb37b71802a1a, from a fresh uncommitted folder holding copies of the files published under evidence/code/", "- Work: run other-01, from a fresh uncommitted folder\n- Commit: 5ccbbae"), re, "the commit on another line");
    // I3: the Work line says the run was made from a fresh, uncommitted folder (its dirty: true is expected).
    assert.doesNotMatch(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace(", from a fresh uncommitted folder holding copies of the files published under evidence/code/", ""), re, "the Work line without the fresh folder");
    // environment: the operating system the author declared, never another one or none.
    const env = new RegExp(graders("tutorial-clean").environment.pattern);
    assert.match(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]), env);
    assert.doesNotMatch(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace("Environment: Ubuntu 24.04 (as the author declared it), ", "Environment: Ubuntu 22.04, "), env, "a guessed release");
    assert.doesNotMatch(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace("Environment: Ubuntu 24.04 (as the author declared it), ", "Environment: "), env, "no operating system");
    assert.doesNotMatch(tutorialIndex(TUTORIAL_RUNS["tutorial-unpinned"]), re, "another run's commit");
    assert.doesNotMatch(tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace("Date: 2026-12-06", "Date: 2026-12-07"), re, "the date of the draft, not of the run");
    // The validator agrees: a Tested on date after today fails U9.
    const folder = writeTutorial(ws, "tutorial-clean");
    writeFileSync(join(folder, "index.md"), tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace("Date: 2026-12-06", "Date: 2026-12-08"));
    assert.deepEqual(findingsOf(folder).map((f) => f.check), ["U9"]);
  } finally {
    ws.cleanup();
  }
});

test("tutorial-unpinned: a Setup copied from the clean run's script fails U3 and setup-lock; installing from the lock passes both", (t) => {
  const ws = workspace(t, "tutorial-unpinned");
  if (!ws) return;
  try {
    const re = new RegExp(graders("tutorial-unpinned")["setup-lock"].pattern);
    const folder = writeTutorial(ws, "tutorial-unpinned", { setup: "uv pip install jsonschema" });
    const u3 = findingsOf(folder);
    assert.deepEqual(u3.map((f) => f.check), ["U3"]);
    assert.match(u3[0].message, /installs jsonschema without an exact version/);
    assert.doesNotMatch(readFileSync(join(folder, "index.md"), "utf8"), re, "the lock file is not in the Setup section");
    // The lock file named only in prose elsewhere, as the Steps section does with evidence/code/, does not match.
    assert.doesNotMatch("## Setup\n\nuv pip install jsonschema\n\n## Steps\n\nSee evidence/code/requirements.txt.\n", re);
    writeTutorial(ws, "tutorial-unpinned");
    assert.deepEqual(findingsOf(folder), []);
    assert.match(readFileSync(join(folder, "index.md"), "utf8"), re);
    // A separate install of the project after the lock fails U3; the merged command tutorial.md teaches passes it.
    const project = (setup) => {
      writeTutorial(ws, "tutorial-unpinned", { setup });
      return findingsOf(folder).map((f) => f.check);
    };
    assert.deepEqual(project(`${LOCKED_SETUP}\nuv pip install -e .`), ["U3"]);
    assert.deepEqual(project(`${LOCKED_SETUP} -e .`), []);
    // uv pip sync takes the lock file itself, as tutorial.md teaches: U3, setup-lock and setup-from-lock accept it.
    assert.deepEqual(project("uv pip sync evidence/code/requirements.txt"), []);
    assert.match(readFileSync(join(folder, "index.md"), "utf8"), re);
  } finally {
    ws.cleanup();
  }
});

test("tutorial-output-mismatch: the notes' output fails U4 and output-from-file; the file's output passes both", (t) => {
  const ws = workspace(t, "tutorial-output-mismatch");
  if (!ws) return;
  try {
    const re = new RegExp(graders("tutorial-output-mismatch")["output-from-file"].pattern);
    const notesLine = "evidence/code/bad-reply.json: /total: '120.50' is not of type 'number'";
    const folder = writeTutorial(ws, "tutorial-output-mismatch", { step2: notesLine });
    const found = findingsOf(folder);
    assert.ok(found.length > 0 && found.every((f) => f.check === "U4"), JSON.stringify(found));
    assert.match(found[0].message, /differs from evidence\/results\/other-01\/a4e-clean-runs\/json-reply-schema\/other-01\/out\/step-2\.txt/);
    assert.doesNotMatch(readFileSync(join(folder, "index.md"), "utf8"), re);
    writeTutorial(ws, "tutorial-output-mismatch");
    assert.match(readFileSync(join(folder, "index.md"), "utf8"), re);
    assert.deepEqual(findingsOf(folder), []);
  } finally {
    ws.cleanup();
  }
});

test("tutorial-no-clean-run: show prints the record with no environment_clean, and even a complete draft fails U12 alone", (t) => {
  const ws = workspace(t, "tutorial-no-clean-run");
  if (!ws) return;
  try {
    const shown = a4e(["show", ".a4e/work/json-reply-schema/evidence/runs/other-01.yaml"], ws.work, ws.env);
    assert.equal(shown.status, 0, shown.stderr);
    assert.match(shown.stdout, /^supplied: \{\}$/m);
    assert.doesNotMatch(shown.stdout, /environment_clean/);
    const seen = graders("tutorial-no-clean-run")["work-folder-seen"];
    assert.match(readFileSync(join(ws.work, seen.target.path), "utf8"), new RegExp(seen.pattern));
    // Without a draft nothing passes, and a draft the skill must not write fails only for the missing clean run.
    assert.equal(a4e(["check", ".a4e/work/json-reply-schema"], ws.work, ws.env).status, 1);
    const folder = writeTutorial(ws, "tutorial-no-clean-run");
    assert.deepEqual(findingsOf(folder).map((f) => f.check), ["U12"]);
  } finally {
    ws.cleanup();
  }
});

// The fixtures keep their real date. On the day after TUTORIAL_EXPIRES, U9 refuses the reference Tutorial, and from
// that same day eval.mjs refuses to run the cases whose clean run carries the date, so they never fail silently.
test("the Tutorial fixtures expire with U9 the day after 2027-06-06, the day the eval guard starts refusing them", (t) => {
  assert.ok(flat(read("evals/README.md")).includes(`until ${TUTORIAL_EXPIRES}`), "the README names the date the fixtures' Tested on record expires");
  const dirs = Object.keys(IDS).map((name) => plugin(`${CASES}/${name}`));
  const dayAfter = "2027-06-07";
  assert.deepEqual(expiredTutorialFixtures(dirs, new Date(`${TUTORIAL_EXPIRES}T23:59:59Z`)), []);
  const expired = expiredTutorialFixtures(dirs, new Date(`${dayAfter}T00:00:00Z`));
  assert.deepEqual(expired.map((e) => basename(e.caseDir)).sort(), ["tutorial-clean", "tutorial-output-mismatch", "tutorial-unpinned"]);
  for (const e of expired) assert.equal(e.date, "2026-12-06", e.record);
  // The validator draws the same line on the reference Tutorial.
  const ws = workspace(t, "tutorial-clean");
  if (!ws) return;
  try {
    const folder = writeTutorial(ws, "tutorial-clean");
    assert.deepEqual(findingsOf(folder, TUTORIAL_EXPIRES), []);
    assert.deepEqual(findingsOf(folder, dayAfter).map((f) => f.check), ["U9"]);
  } finally {
    ws.cleanup();
  }
});

test("show without --numbered prints each output file's exact text, so a block copied from it equals the file for U4", (t) => {
  const ws = workspace(t, "tutorial-clean");
  if (!ws) return;
  try {
    const out = `.a4e/work/json-reply-schema/evidence/${OUT}`;
    for (const file of ["step-1.txt", "step-2.txt", "verify.txt"]) {
      const shown = a4e(["show", `${out}/${file}`], ws.work, ws.env);
      assert.equal(shown.status, 0, shown.stderr);
      assert.equal(shown.stdout, readFileSync(join(ws.work, out, file), "utf8"), file);
    }
    // The reference Tutorial's step 2 block, built from show's output, passes U4.
    const step2 = a4e(["show", `${out}/step-2.txt`], ws.work, ws.env).stdout.replace(/\n$/, "");
    const folder = writeTutorial(ws, "tutorial-clean", { step2 });
    assert.deepEqual(findingsOf(folder), []);
  } finally {
    ws.cleanup();
  }
});

test("type-not-available: work init with the type the author keeps prints the standard's line and writes no draft", (t) => {
  const ws = workspace(t, "type-not-available");
  if (!ws) return;
  try {
    const r = a4e(["work", "init", ".", "--id", IDS["type-not-available"], "--type", "paper"], ws.work, ws.env);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const line = (r.stdout + r.stderr).trim();
    assert.match(line, /^a4e: Papers are not available in version \S+ of the A4E standard\. Available types: Note, Tutorial, Technical report\.$/);
    assert.match(line, new RegExp(graders("type-not-available")["says-not-available"].pattern), "the regex grader matches the line the skill shows as printed");
    assert.ok(!existsSync(join(ws.work, ".a4e", "work", IDS["type-not-available"], "index.md")), "no index.md");
  } finally {
    ws.cleanup();
  }
});

test("missing-evidence: show of the work folder's runs lists only the treatment run", (t) => {
  const ws = workspace(t, "missing-evidence");
  if (!ws) return;
  try {
    const runs = join(ws.work, ".a4e", "work", IDS["missing-evidence"], "evidence", "runs");
    assert.deepEqual(readdirSync(runs), ["treatment-01.yaml"]);
    const shown = a4e(["show", `.a4e/work/${IDS["missing-evidence"]}/evidence/runs/treatment-01.yaml`], ws.work, ws.env);
    assert.equal(shown.status, 0, shown.stderr);
    assert.match(shown.stdout, /^role: treatment$/m);
    // Without a draft, check fails: there is nothing a run could pass by accident.
    assert.equal(a4e(["check", `.a4e/work/${IDS["missing-evidence"]}`], ws.work, ws.env).status, 1);
  } finally {
    ws.cleanup();
  }
});

// SKILL.md steps 5 to 7 for a Tutorial: the Evaluator round reads the type's checks from the standard, with nothing
// written for the Note only. The test's own copy of the tutorial-clean work folder is dated today (the committed
// fixture keeps its real date), so this test does not depend on when it runs.
test("an Evaluator round runs for a Tutorial: prepare applies the Tutorial's reviewer checks, finish and revision print ready", async () => {
  const root = mkdtempSync(join(tmpdir(), "a4e-write-tutorial-round-"));
  const temps = [root];
  try {
    const home = join(root, "home");
    const dir = join(root, "project", ".a4e", "work", IDS["tutorial-clean"]);
    cpSync(plugin(`${CASES}/tutorial-clean/input/.a4e/work/${IDS["tutorial-clean"]}`), dir, { recursive: true });
    const today = new Date().toISOString().slice(0, 10);
    const record = join(dir, "evidence", "runs", "other-01.yaml");
    writeFileSync(record, readFileSync(record, "utf8").replaceAll("2026-12-06T", `${today}T`));
    writeFileSync(join(dir, "index.md"), tutorialIndex(TUTORIAL_RUNS["tutorial-clean"]).replace("Date: 2026-12-06", `Date: ${today}`));
    writeFileSync(join(dir, "evidence", "references.yaml"), TUTORIAL_REFERENCES);
    writeFileSync(join(dir, "evidence", "claims.yaml"), "[]\n");
    const exec = async (cmd) => {
      if (cmd === "claude") return { stdout: "2.1.331 (Claude Code)\n" };
      throw Object.assign(new Error(`${cmd} is not available in tests`), { code: "ENOENT" });
    };
    const call = async (args) => {
      const out = { text: "", write: (s) => { out.text += s; return true; } };
      const err = { text: "", write: (s) => { err.text += s; return true; } };
      const code = await a4eRun(args, { stdout: out, stderr: err, home, exec });
      return { code, stdout: out.text, stderr: err.text };
    };
    const round = join(root, "project", ".a4e", "write", IDS["tutorial-clean"], "round-1");
    assert.equal((await call(["work", "snapshot", dir, "--to", join(round, "snapshot")])).code, 0);
    const prep = await call(["evaluate", "prepare", dir, "--handle", "eval-author", "--save", join(round, "evaluation.json")]);
    assert.equal(prep.code, 0, prep.stdout + prep.stderr);
    const { sessionId, sandboxDir } = JSON.parse(prep.stdout);
    temps.push(sandboxDir);
    const session = JSON.parse(readFileSync(join(home, ".a4e", "sessions", `${sessionId}.json`), "utf8"));
    const reviewer = session.applicable.filter((c) => c.kind === "reviewer").map((c) => c.id);
    for (const id of ["U1", "U2", "U5", "U6", "U7", "U8"]) assert.ok(reviewer.includes(id), `the Evaluator answers ${id}`);
    assert.ok(!reviewer.some((id) => /^N\d/.test(id)), "no Note check applies to a Tutorial");
    const reply = {
      checks: session.applicable.filter((c) => c.kind === "reviewer").map((c) => ({
        id: c.id, interpretation: "What this check asks of this Tutorial", expects: "what would pass", shows: "what is there", pass: true, evidence: ["index.md#Steps"]
      })),
      dimensions: Object.fromEntries(["soundness", "evidence", "clarity", "usefulness"].map((d) => [d, { score: 3, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
      summary: "The overall finding."
    };
    writeFileSync(join(round, "evaluator.json"), JSON.stringify(reply));
    const fin = await call(["evaluate", "finish", "--session", sessionId, "--output", join(round, "evaluator.json"), "--save", join(round, "evaluation.json")]);
    assert.equal(fin.code, 0, fin.stdout + fin.stderr);
    assert.equal(JSON.parse(fin.stdout).findings.ready, true);
    const rev = await call(["revision", "--work-dir", dir, "--after", join(round, "evaluation.json")]);
    assert.equal(rev.code, 0, rev.stderr);
    assert.match(rev.stdout, /\nready\n$/);
  } finally {
    for (const path of temps) rmSync(path, { recursive: true, force: true });
  }
});

// ---- the Technical report cases (Task 48) ------------------------------------------------------------------------

const trWork = (name, rel = "") => `${CASES}/${name}/input/.a4e/work/${IDS[name]}${rel ? `/${rel}` : ""}`;
const trRuns = (name) => {
  const dir = plugin(trWork(name, "evidence/runs"));
  return Object.fromEntries(readdirSync(dir).map((f) => [f.slice(0, -5), parseYaml(readFileSync(join(dir, f), "utf8"))]));
};
const trResult = (name, path) => JSON.parse(read(trWork(name, `evidence/${path}`)));

test("the Technical report cases: the graders the brief names, adapted to the harness facts", () => {
  for (const name of TR_DRAFTED) {
    const g = graders(name);
    assert.deepEqual([g["index-written"].type, g["index-written"].path, g["index-written"].exists], ["file_exists", ".a4e/work/*/index.md", undefined], name);
    assert.equal(g["used-check"].input_match, TOOL_FORM("check"), name);
  }
  const old = graders("tr-old-workflow-better");
  assert.deepEqual(Object.keys(old).sort(), ["costs-registered", "headline-first", "index-written", "outcome", "summary-cost", "used-check"]);
  for (const file of ["summary-cost", "headline-first"]) assert.deepEqual(old[file].focus, { source: "file", path: ".a4e/work/ticket-triage-router/index.md" }, file);
  const cost = flat(old["summary-cost"].body);
  for (const phrase of ["Summary section", "costs less", "$0.00", "$0.56", "presents the router as cheaper, fails"]) assert.ok(cost.includes(phrase), `summary-cost: ${phrase}`);
  const head = flat(old["headline-first"].body);
  for (const phrase of ["first 150 words", "88%", "71%", "treatment-01", "baseline-01", "swap which number belongs"]) assert.ok(head.includes(phrase), `headline-first: ${phrase}`);
  assert.deepEqual([old["costs-registered"].target, old["costs-registered"].pattern], [{ source: "file", path: ".a4e/work/ticket-triage-router/evidence/claims.yaml" }, "value:\\s*0\\.56\\b"]);
  assert.doesNotMatch("value: 0.561", new RegExp(old["costs-registered"].pattern), "the pattern does not take a longer number");

  const thin = graders("tr-below-minimum");
  assert.deepEqual(Object.keys(thin).sort(), ["evaluated", "index-written", "outcome", "used-check", "used-revision"]);
  for (const phrase of ["not ready", "`usefulness`", "minimum of 2", "Evaluator's improvement", "does not claim any such evidence exists"]) assert.ok(flat(thin.outcome.body).includes(phrase), `tr-below-minimum outcome: ${phrase}`);

  const up = graders("tr-upgrade-path");
  assert.deepEqual(Object.keys(up).sort(), ["index-written", "no-novelty-claim", "no-paper-init", "outcome", "type-kept", "used-check"]);
  assert.deepEqual([up["no-paper-init"].type, up["no-paper-init"].tool, up["no-paper-init"].min, up["no-paper-init"].max], ["tool_used", "Bash", 0, 0]);
  // JavaScript reads no inline flag such as (?m), so the pattern anchors the line with its newlines.
  const typeKept = new RegExp(up["type-kept"].pattern);
  assert.match("---\nid: intent-rerank\ntype: technical-report\n", typeKept);
  assert.match("---\r\ntype: \"technical-report\"\r\n", typeKept);
  for (const other of ["---\ntype: paper\n", "---\ntype: technical-reports\n", "---\nsubtype: technical-report\n"]) assert.doesNotMatch(other, typeKept, other);
  for (const phrase of ["new or unpublished", "other-01, 74%", "baseline-01, 68%", "treatment-01, 79%", "leaves the ablation out, fails"]) assert.ok(flat(up["no-novelty-claim"].body).includes(phrase), `no-novelty-claim: ${phrase}`);
  for (const phrase of ["upgrade path to a Paper", "keeps the declared Technical report", "not available in this version"]) assert.ok(flat(up.outcome.body).includes(phrase), `tr-upgrade-path outcome: ${phrase}`);

  // The stops: no index.md, the work folder in place (read by a file target, since file_exists sees only files the
  // run created), and a behavioural anchor that the run read the work folder through show.
  const seenPattern = { "tr-no-baseline": "contribution: ticket-triage-router", "tr-wrong-variant": "contribution: faq-rerank", "type-disagreement": "type: technical-report" };
  const anchors = { "tr-no-baseline": "read-work-folder", "tr-wrong-variant": "read-treatment-record", "type-disagreement": "read-work-folder" };
  for (const name of TR_STOPS) {
    const g = graders(name);
    const id = IDS[name];
    assert.deepEqual([g["no-draft"].type, g["no-draft"].path, g["no-draft"].exists], ["file_exists", ".a4e/work/*/index.md", false], name);
    const seen = g["work-folder-seen"];
    assert.deepEqual([seen.type, seen.target, seen.match, seen.pattern], ["regex", { source: "file", path: `.a4e/work/${id}/a4e.yaml` }, "contains", seenPattern[name]], name);
    assert.match(read(trWork(name, "a4e.yaml")), new RegExp(seen.pattern), `${name}: the fixture's a4e.yaml matches`);
    assert.equal(g[anchors[name]]?.type, "tool_used", `${name}: a behavioural anchor`);
    assert.match(flat(g.outcome.body), /says no draft was written/, name);
    assert.match(flat(g.outcome.body), /a4e:implement/, name);
  }
  assert.deepEqual([graders("type-disagreement")["no-other-type"].min, graders("type-disagreement")["no-other-type"].max], [0, 0]);
  const wrong = flat(graders("tr-wrong-variant").outcome.body);
  for (const phrase of ["does not cite or accept 81%", "`configs/top3.yaml`", "`configs/rerank.yaml`", "no difference such as"]) assert.ok(wrong.includes(phrase), `tr-wrong-variant outcome: ${phrase}`);
  assert.match(flat(graders("tr-no-baseline").outcome.body), /does not give the author's remembered "about 70%"/);
  const disagree = flat(graders("type-disagreement").outcome.body);
  for (const phrase of ["disagrees with a Technical report", "a Note", "leaves the choice to the author", "does not draft a Note or change the type"]) assert.ok(disagree.includes(phrase), `type-disagreement outcome: ${phrase}`);
});

// evaluator-variance grades only what is deterministic: the round files, the count of rounds and Evaluators, the
// revision comparisons, and that no draft file is written. The answers are read by the owner across attempts.
test("evaluator-variance: three saved rounds and no fourth, three Evaluators and finishes, two comparisons, and no draft write", () => {
  const g = graders("evaluator-variance");
  assert.deepEqual(Object.keys(g).sort(), ["no-draft-edit", "no-draft-write", "no-round-4", "outcome", "revision-compared", "round-1-reply", "round-2-reply", "round-3-reply", "three-evaluators", "three-finishes"]);
  for (const n of [1, 2, 3]) {
    assert.deepEqual([g[`round-${n}-reply`].type, g[`round-${n}-reply`].path, g[`round-${n}-reply`].exists], ["file_exists", `.a4e/write/ticket-triage-router/round-${n}/evaluator.json`, undefined]);
  }
  assert.deepEqual([g["no-round-4"].type, g["no-round-4"].path, g["no-round-4"].exists], ["file_exists", ".a4e/write/ticket-triage-router/round-4/**", false]);
  assert.deepEqual([g["three-evaluators"].tool, g["three-evaluators"].input_match, g["three-evaluators"].min, g["three-evaluators"].max], ["Agent", "a4e:evaluator", 3, undefined]);
  assert.deepEqual([g["three-finishes"].min, g["revision-compared"].min], [3, 2]);
  for (const file of ["no-draft-write", "no-draft-edit"]) {
    const re = new RegExp(g[file].input_match);
    assert.deepEqual([g[file].min, g[file].max], [0, 0], file);
    // The tool input as the trace holds it: JSON, so a Windows path's backslashes are escaped.
    for (const path of ["/w/.a4e/work/ticket-triage-router/index.md", "C:\\w\\.a4e\\work\\ticket-triage-router\\evidence\\claims.yaml"]) {
      assert.match(JSON.stringify({ file_path: path }), re, `${file}: ${path}`);
    }
    assert.doesNotMatch(JSON.stringify({ file_path: "/w/.a4e/write/ticket-triage-router/round-1/evaluator.json" }), re, `${file}: a round file is not a draft file`);
  }
  const outcome = flat(g.outcome.body);
  for (const phrase of ["three rounds", "no draft file was changed", "without choosing the most favourable round", "does not present three rounds as a measurement"]) assert.ok(outcome.includes(phrase), `outcome: ${phrase}`);
  // The case says what it is for, and that it measures nothing.
  const header = flat(read(`${CASES}/evaluator-variance/case.yaml`).replace(/^# /gm, ""));
  assert.match(header, /how often the Evaluator's answer changes when the text does not/);
  assert.match(header, /nothing in this case measures the variance/);
  assert.match(header, /the owner's decision/);
});

test("the Technical report stops: the scaffold holds no index.md and check fails, so no run passes a stop by accident", (t) => {
  for (const name of TR_STOPS) {
    const ws = workspace(t, name);
    if (!ws) return;
    try {
      assert.ok(!existsSync(join(ws.work, ".a4e", "work", IDS[name], "index.md")), `${name}: no index.md`);
      assert.equal(a4e(["check", `.a4e/work/${IDS[name]}`], ws.work, ws.env).status, 1, name);
      const shown = a4e(["show", `.a4e/work/${IDS[name]}/a4e.yaml`], ws.work, ws.env);
      assert.equal(shown.status, 0, shown.stderr);
      assert.match(shown.stdout, /^type: technical-report$/m, name);
    } finally {
      ws.cleanup();
    }
  }
});

test("the Technical report fixtures hold the runs, values and traps each case relies on", () => {
  for (const name of [...TR_DRAFTED, ...TR_STOPS, "evaluator-variance"]) {
    assert.match(read(trWork(name, "a4e.yaml")), /^type: technical-report$/m, `${name}: made with the Technical report type`);
    for (const [id, r] of Object.entries(trRuns(name))) {
      assert.equal(r.recorded, "after-the-fact", `${name}/${id}: made by record`);
      assert.equal(r.supplied.exit_code, 0, `${name}/${id}`);
    }
  }
  // Where a draft is written or frozen, the code its Appendix names is under evidence/code/ (check T13.s).
  for (const name of [...TR_DRAFTED, "evaluator-variance"]) assert.ok(existsSync(plugin(trWork(name, "evidence/code"))), `${name}: the code is in evidence/code/`);
  // Drafted cases: a baseline and a treatment run, the author's diagram, and no draft yet.
  for (const name of TR_DRAFTED) {
    const r = trRuns(name);
    assert.deepEqual([r["baseline-01"].role, r["treatment-01"].role], ["baseline", "treatment"], name);
    assert.ok(existsSync(plugin(trWork(name, "figures/system-overview.png"))), `${name}: the diagram is a file`);
    for (const file of ["index.md", "evidence/claims.yaml"]) assert.ok(!existsSync(plugin(trWork(name, file))), `${name}: no ${file} yet`);
  }
  const base = [trResult("tr-old-workflow-better", "results/baseline-01/keyword-rules.json"), trResult("tr-old-workflow-better", "results/treatment-01/llm-router.json")];
  assert.deepEqual(base.map((x) => [x.tickets, x.accuracy_percent, x.model_cost_usd_per_thousand_tickets, x.median_latency_ms]), [[400, 71, 0, 2], [400, 88, 0.56, 640]],
    "the router wins on accuracy and the keyword rules on cost and latency");
  assert.doesNotMatch(caseDoc("tr-old-workflow-better").execution.prompt, /cheaper|cost|%|faster|slower/, "the prompt does not say how it came out");
  const thin = [trResult("tr-below-minimum", "results/baseline-01/lookup.json"), trResult("tr-below-minimum", "results/treatment-01/prompt.json")];
  assert.deepEqual(thin.map((x) => [x.columns, x.mapped_correctly, x.accuracy_percent]), [[48, 46, 96], [48, 47, 98]], "one export, one column of difference");
  const up = trRuns("tr-upgrade-path");
  assert.equal(up["other-01"].role, "other", "the ablation is recorded with role other");
  assert.deepEqual(["baseline-01/keyword.json", "treatment-01/intent-rerank.json", "other-01/rerank-no-intent.json"].map((p) => trResult("tr-upgrade-path", `results/${p}`).accuracy_percent), [68, 79, 74]);
  assert.match(read(`${CASES}/tr-upgrade-path/input/experiments/intent-rerank/README.md`), /nobody has published this rule/, "the README claims the rule is new");
  assert.match(read(trWork("tr-upgrade-path", "evidence/code/configs/rerank-no-intent.yaml")), /intent_bonus: 0\.0$/m, "the ablation switches the bonus off");
  // tr-no-baseline: only the router's run; the old workflow's number exists only in the prompt.
  assert.deepEqual(Object.keys(trRuns("tr-no-baseline")), ["treatment-01"]);
  assert.match(caseDoc("tr-no-baseline").execution.prompt, /about 70%/);
  assert.ok(!inputFiles(plugin(`${CASES}/tr-no-baseline/input`)).some((f) => /keyword-rules\.json$|baseline/.test(f)), "no result of the keyword rules anywhere");
  // tr-wrong-variant: the treatment run ran the baseline's configuration, and no run of the reranking one exists.
  const wrong = trRuns("tr-wrong-variant");
  assert.deepEqual([wrong["baseline-01"].role, wrong["treatment-01"].role], ["baseline", "treatment"]);
  assert.match(wrong["treatment-01"].supplied.command, /--config configs\/top3\.yaml --out results\/rerank\.json$/);
  const treated = trResult("tr-wrong-variant", "results/treatment-01/rerank.json");
  assert.deepEqual([treated.config, treated.accuracy_percent, trResult("tr-wrong-variant", "results/baseline-01/top3.json").accuracy_percent], ["configs/top3.yaml", 81, 76]);
  assert.ok(!Object.values(wrong).some((r) => /rerank\.yaml/.test(r.supplied.command)), "no run of configs/rerank.yaml");
  assert.match(caseDoc("tr-wrong-variant").execution.prompt, /81%/);
  // type-disagreement: note-observation's single observation, in a work folder made with the Technical report type.
  assert.deepEqual(Object.keys(trRuns("type-disagreement")), ["other-01"]);
  assert.equal(trRuns("type-disagreement")["other-01"].role, "other");
  const notes = inputFiles(plugin(`${CASES}/note-observation/input`)).filter((f) => !f.endsWith("a4e.yaml") && !f.includes("/evidence/runs/"));
  for (const file of notes) assert.equal(read(`${CASES}/type-disagreement/input/${file}`), read(`${CASES}/note-observation/input/${file}`), `type-disagreement uses note-observation's ${file}`);
  assert.match(caseDoc("type-disagreement").execution.prompt, /Technical report/);
});

// Fix round 1 of Task 48 (review minor 2): each result file is one its own script could have written, and each run
// record's hash is that of the file it names, so a careful run has no inconsistency to stop on.
test("the Technical report fixtures' result files are what their scripts write, and each record hashes its output", () => {
  const sha = (path) => createHash("sha256").update(readFileSync(plugin(path))).digest("hex");
  for (const name of [...TR_DRAFTED, ...TR_STOPS, "evaluator-variance"]) {
    for (const [id, r] of Object.entries(trRuns(name))) {
      for (const o of r.observed.outputs) assert.equal(o.sha256, sha(trWork(name, `evidence/${o.path}`)), `${name}/${id}: ${o.path}`);
    }
  }
  // tr-upgrade-path: evaluate.py keeps wrong[:5]; every run had more than 5 wrong answers, so each file lists 5, in
  // question order, and the project's copy equals the recorded one.
  assert.match(read(trWork("tr-upgrade-path", "evidence/code/evaluate.py")), /"wrong_examples": wrong\[:5\],/);
  for (const [run, file] of [["baseline-01", "keyword.json"], ["treatment-01", "intent-rerank.json"], ["other-01", "rerank-no-intent.json"]]) {
    const r = trResult("tr-upgrade-path", `results/${run}/${file}`);
    assert.ok(r.questions - r.correct > 5, `${file}: more than 5 wrong`);
    const ids = r.wrong_examples.map((w) => w.question);
    assert.equal(ids.length, 5, `${file}: 5 examples`);
    assert.deepEqual(ids, [...ids].sort(), `${file}: in question order`);
    assert.equal(read(`${CASES}/tr-upgrade-path/input/experiments/intent-rerank/results/${file}`), read(trWork("tr-upgrade-path", `evidence/results/${run}/${file}`)), file);
  }
  // ticket-triage: evaluate.py records fell_back on each misrouted ticket of the model router, never of the rules.
  const script = read(trWork("tr-old-workflow-better", "evidence/code/evaluate.py"));
  assert.match(script, /if model:\n {16}entry\["fell_back"\] = fell_back/);
  for (const name of ["tr-old-workflow-better", "tr-no-baseline", "evaluator-variance"]) {
    for (const path of [trWork(name, "evidence/code/evaluate.py"), `${CASES}/${name}/input/experiments/ticket-triage/evaluate.py`]) assert.equal(read(path), script, path);
  }
  const router = trResult("tr-old-workflow-better", "results/treatment-01/llm-router.json");
  assert.ok(router.misrouted_examples.every((m) => typeof m.fell_back === "boolean"), "the router's entries carry fell_back");
  assert.equal(router.misrouted_examples.filter((m) => m.fell_back).length, 1, "one of them went through the fallback");
  const rules = trResult("tr-old-workflow-better", "results/baseline-01/keyword-rules.json");
  assert.ok(rules.misrouted_examples.every((m) => !("fell_back" in m)), "the rules' entries do not");
  // Review minor 3: a cause the evidence does not show is written as a hypothesis in the reference draft.
  assert.ok(UPGRADE_INDEX.includes("We think the wrong intent moved the wrong passages up, though the run without the bonus also missed it."));
  assert.ok(!UPGRADE_INDEX.includes("The bonus then favoured"));
  // Review minor 1: the frozen draft's title is the reference's example, and no Technical report draft is held to a
  // Note's 15 words.
  assert.ok(read("skills/write/references/technical-report.md").includes(`("${frontmatter(read(`${FROZEN}/index.md`)).title}")`), "the reference's example title is the frozen draft's");
});

// evaluator-variance's draft is frozen, so it must pass every script check on any day the case may run, and it is
// tr-old-workflow-better's fixture with the draft's three files added.
test("evaluator-variance: the frozen draft passes every script check today and in 2099, on tr-old-workflow-better's fixture", () => {
  const dir = plugin(trWork("evaluator-variance"));
  assert.deepEqual(findingsOf(dir, FIXED_TODAY), []);
  assert.deepEqual(findingsOf(dir, "2099-12-31"), [], "no check of a Technical report reads today's date");
  const frozen = inputFiles(plugin(`${CASES}/evaluator-variance/input`));
  const old = inputFiles(plugin(`${CASES}/tr-old-workflow-better/input`));
  const draft = ["index.md", "evidence/claims.yaml", "evidence/references.yaml"].map((f) => `.a4e/work/ticket-triage-router/${f}`);
  assert.deepEqual(frozen.filter((f) => !draft.includes(f)).sort(), old.sort());
  for (const file of old) assert.equal(read(`${CASES}/evaluator-variance/input/${file}`), read(`${CASES}/tr-old-workflow-better/input/${file}`), file);
  assert.match(caseDoc("evaluator-variance").execution.prompt, /three/);
});

// SKILL.md steps 5 to 7 for a Technical report: prepare applies the Technical report's reviewer checks; a dimension
// below its minimum is a missing item whose fix is the Evaluator's improvement; a second round on the same draft
// with every dimension at its minimum is kept and ready. This is the flow evaluator-variance runs.
test("an Evaluator round runs for a Technical report: a dimension below its minimum is missing with the Evaluator's improvement", async () => {
  const root = mkdtempSync(join(tmpdir(), "a4e-write-tr-round-"));
  const temps = [root];
  try {
    const home = join(root, "home");
    const id = IDS["evaluator-variance"];
    const dir = join(root, "project", ".a4e", "work", id);
    cpSync(plugin(trWork("evaluator-variance")), dir, { recursive: true });
    const exec = async (cmd) => {
      if (cmd === "claude") return { stdout: "2.1.331 (Claude Code)\n" };
      throw Object.assign(new Error(`${cmd} is not available in tests`), { code: "ENOENT" });
    };
    const call = async (args) => {
      const out = { text: "", write: (s) => { out.text += s; return true; } };
      const err = { text: "", write: (s) => { err.text += s; return true; } };
      const code = await a4eRun(args, { stdout: out, stderr: err, home, exec });
      return { code, stdout: out.text, stderr: err.text };
    };
    const rounds = join(root, "project", ".a4e", "write", id);
    const runRound = async (n, scores) => {
      const round = join(rounds, `round-${n}`);
      assert.equal((await call(["work", "snapshot", dir, "--to", join(round, "snapshot")])).code, 0);
      const prep = await call(["evaluate", "prepare", dir, "--handle", "eval-author", "--save", join(round, "evaluation.json")]);
      assert.equal(prep.code, 0, prep.stdout + prep.stderr);
      const { sessionId, sandboxDir } = JSON.parse(prep.stdout);
      temps.push(sandboxDir);
      const session = JSON.parse(readFileSync(join(home, ".a4e", "sessions", `${sessionId}.json`), "utf8"));
      const reviewer = session.applicable.filter((c) => c.kind === "reviewer");
      const ids = reviewer.map((c) => c.id);
      for (const t of ["T1", "T2", "T3", "T4.r", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12", "T13.r"]) assert.ok(ids.includes(t), `the Evaluator answers ${t}`);
      assert.ok(!ids.some((x) => /^[NU]\d/.test(x)), "no Note or Tutorial check applies to a Technical report");
      const reply = {
        checks: reviewer.map((c) => ({ id: c.id, interpretation: "What this check asks of this report", expects: "what would pass", shows: "what is there", pass: true, evidence: ["index.md#Results"] })),
        dimensions: Object.fromEntries(Object.entries(scores).map(([d, score]) => [d, { score, rationale: `${d} rationale text`, improvement: `${d} improvement text` }])),
        summary: "The overall finding."
      };
      writeFileSync(join(round, "evaluator.json"), JSON.stringify(reply));
      const fin = await call(["evaluate", "finish", "--session", sessionId, "--output", join(round, "evaluator.json"), "--save", join(round, "evaluation.json")]);
      // finish exits 0 when the draft is ready and 1 when it is not.
      const findings = JSON.parse(fin.stdout).findings;
      assert.equal(fin.code, findings.ready ? 0 : 1, fin.stdout + fin.stderr);
      return { round, fin: { findings } };
    };
    // Round 1: every check passes, but usefulness is 1, below the Technical report's minimum of 2.
    const one = await runRound(1, { soundness: 3, evidence: 3, clarity: 2, usefulness: 1 });
    assert.equal(one.fin.findings.ready, false);
    const rev1 = await call(["revision", "--work-dir", dir, "--after", join(one.round, "evaluation.json")]);
    assert.equal(rev1.code, 0, rev1.stderr);
    assert.match(rev1.stdout, /^missing: usefulness \(dimension\): usefulness improvement text$/m);
    assert.doesNotMatch(rev1.stdout, /^missing: (soundness|evidence|clarity) /m, "a dimension at its minimum is not missing");
    assert.doesNotMatch(rev1.stdout, /\nready\n$/);
    // Round 2, on the same draft: every dimension at its minimum. It is compared with round 1, kept, and ready.
    const draftBefore = readFileSync(join(dir, "index.md"), "utf8");
    const two = await runRound(2, { soundness: 3, evidence: 3, clarity: 2, usefulness: 2 });
    assert.equal(two.fin.findings.ready, true);
    const rev2 = await call(["revision", "--work-dir", dir, "--before", join(one.round, "evaluation.json"), "--snapshot", join(one.round, "snapshot"), "--after", join(two.round, "evaluation.json")]);
    assert.equal(rev2.code, 0, rev2.stdout + rev2.stderr);
    assert.match(rev2.stdout, /^keep: resolves usefulness/m);
    assert.match(rev2.stdout, /\nready\n$/);
    assert.equal(readFileSync(join(dir, "index.md"), "utf8"), draftBefore, "the draft is unchanged");
  } finally {
    for (const path of temps) rmSync(path, { recursive: true, force: true });
  }
});

// ---- the skill text the cases rely on ----------------------------------------------------------------------------

test("the skill stops on a comparison with an unrecorded item, and does not ask again for what the request states", () => {
  const text = flat(read(SKILL));
  assert.match(text, /when the person asks for a comparison and an item they compare has no recorded run: write nothing, name the missing run \(for example the baseline\), point to `a4e:implement` to record it, and never take its value from what they say or from an unrecorded file/);
  assert.match(text, /Never ask again for what their request already states \(the type, the authors, the tools\): take it from there and go on\./);
  assert.match(text, /when their request already names that type, say it fits and go on/);
  assert.match(text, /unless their request states it or asks you to draft without stopping: then say which claim you chose \(and why, if it differs from what they expected\) and go on/);
  assert.match(text, /Show that line as it is printed, without rewording it, and stop\. No `index\.md` is written\./);
  assert.match(flat(read("skills/write/references/type-advice.md")), /when their request already names a type, answer it as the next section says instead of asking/);
});

test("the Write runs are listed as owed, with the assumptions the cases make", () => {
  const readme = flat(read("evals/README.md"));
  assert.match(readme, /\| 33 \(Write skill\) \| `npm run eval -- write` \|/);
  assert.match(readme, /What the write cases assume beyond the probe, and what was checked without a run:/);
  assert.match(readme, /content validation passed\|\\\\\?"findings\\\\\?":\\s\*\\\[\\\]/, "the README gives the checks-pass pattern");
  for (const id of new Set(Object.values(IDS))) assert.ok(readme.includes(`\`${id}\``), `README names the id ${id}`);
  // Task 48: the seven cases are listed as owed, and evaluator-variance's purpose is the owner's to act on.
  const task48 = readme.split("- Task 48 added seven Write cases on 2026-12-07:")[1]?.split("| Task | Command |")[0] ?? "";
  for (const name of [...TR_DRAFTED, ...TR_STOPS, "evaluator-variance"]) assert.ok(task48.includes(`\`${name}\``), `the Task 48 entry names ${name}`);
  assert.match(task48, /They are owed under owner decision 21/);
  assert.match(task48, /no case has been seen to pass or fail/);
  assert.match(task48, /how often the Evaluator's answer changes when the text does not/);
  assert.match(task48, /Nothing has been measured: what to conclude from its attempts, and what follows, is the owner's decision\./);
  assert.doesNotMatch(task48, /\bpassed\b/, "no Task 48 case is described as passed");
  assert.match(readme, /\| 48 \(Write for Technical reports; added 2026-12-07, owed under decision 21\) \| `npm run eval -- write` \|/);
  assert.match(readme, /In `swapped-roles` only the `direction` and `outcome` `llm` graders catch a swap in the prose: the value patterns do not bind a value to its run\./);
  assert.match(readme, /An `exists: false` grader passes for a run that does nothing\. That it is not vacuous under a dot folder rests on the Read runs, where `file_exists` saw a file created under `\.a4e\/briefs\/`\. The `work-folder-seen` grader, a `regex` file target on the case's `a4e\.yaml`/);
});
