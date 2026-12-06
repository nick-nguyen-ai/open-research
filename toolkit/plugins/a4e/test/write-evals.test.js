// Task 33: configuration tests for the Write skill's evaluation cases (evals/write/): the four cases and their
// graders, the fixtures, and dry runs of each scaffold with the real a4e commands and no model. A dry run writes a
// reference draft by hand where the case expects one, and asserts that `check` accepts it and that every regex grader
// matches it at the literal path the grader names. The skill's behaviour with a model is tested only by
// `npm run eval -- write`, which is owed (evals/README.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const PLUGIN = fileURLToPath(new URL("..", import.meta.url));
const plugin = (rel) => join(PLUGIN, rel);
const read = (rel) => readFileSync(plugin(rel), "utf8").replace(/\r\n/g, "\n");
const flat = (text) => text.replace(/\s+/g, " ");
const EM_DASH = String.fromCharCode(0x2014);

const CASES = "evals/write";
const SKILL = "skills/write/SKILL.md";
const REFERENCES = ["skills/write/references/type-advice.md", "skills/write/references/drafting.md", "skills/write/references/style.md"];
// The contribution id of each case: the scaffold holds the work folder, so the id is fixed and a file grader's
// literal path is known.
const IDS = {
  "missing-evidence": "summary-prompt-v2",
  "note-observation": "haiku-json-fence",
  "swapped-roles": "routing-prompt-v2",
  "type-not-available": "haiku-json-fence",
};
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

const DRAFTS = {
  "note-observation": { index: OBSERVATION_INDEX, claims: OBSERVATION_CLAIMS },
  "swapped-roles": { index: SWAP_INDEX, claims: SWAP_CLAIMS },
};

// ---- the cases and their graders ---------------------------------------------------------------------------------

test("the four Write cases exist, each with an outcome grader, the skill's tools and no git", () => {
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
  for (const name of ["missing-evidence", "swapped-roles", "type-not-available"]) assert.equal(caseDoc(name).tags, undefined, `${name}: not a regression case`);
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

// ---- dry runs ----------------------------------------------------------------------------------------------------

for (const name of Object.keys(DRAFTS)) {
  test(`${name}: a draft written as the skill says passes check at the graded paths, and every regex grader matches`, (t) => {
    const ws = workspace(t, name);
    if (!ws) return;
    try {
      const folder = join(ws.work, ".a4e", "work", IDS[name]);
      writeFileSync(join(folder, "index.md"), DRAFTS[name].index);
      writeFileSync(join(folder, "evidence", "claims.yaml"), DRAFTS[name].claims);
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

test("type-not-available: work init with the type the author keeps prints the standard's line and writes no draft", (t) => {
  const ws = workspace(t, "type-not-available");
  if (!ws) return;
  try {
    const r = a4e(["work", "init", ".", "--id", IDS["type-not-available"], "--type", "technical-report"], ws.work, ws.env);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const line = (r.stdout + r.stderr).trim();
    assert.match(line, /^a4e: Technical reports are not available in version \S+ of the A4E standard\. Available types: Note, Tutorial\.$/);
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
  assert.match(readme, /In `swapped-roles` only the `direction` and `outcome` `llm` graders catch a swap in the prose: the value patterns do not bind a value to its run\./);
  assert.match(readme, /An `exists: false` grader passes for a run that does nothing\. That it is not vacuous under a dot folder rests on the Read runs, where `file_exists` saw a file created under `\.a4e\/briefs\/`\. The `work-folder-seen` grader, a `regex` file target on the case's `a4e\.yaml`/);
});
