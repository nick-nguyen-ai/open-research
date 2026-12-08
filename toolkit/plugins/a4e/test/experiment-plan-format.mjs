// The experiment plan's format (Task 61, ruling 2): the contract `skills/implement/references/experiment-plan.md`
// states and Task 65's review-gate-report plan reuses. Import PLAN_SECTIONS and planProblems from here rather than
// copying them, so a change to the contract shows in every test that relies on it. This file holds no test of its own.
import { parse as parseYaml } from "yaml";

// The seven sections of evidence/plan.md, each a level-2 heading, in this order, with these exact names.
export const PLAN_SECTIONS = [
  "Question",
  "Baseline",
  "Metric",
  "Evaluation data",
  "Success criterion",
  "Files that will change",
  "What will not change after results are seen"
];

// The three things the last section names, each as a list item starting with its label.
export const FROZEN_ITEMS = ["Metric", "Data split", "Hypothesis"];

// The optional frontmatter fields (owner decision 23): who fixed the evaluation data's labels, and on which day,
// where the labels were fixed before the run. No other field is accepted.
export const PLAN_FRONTMATTER = ["labeller", "date"];

// The problems of a plan's text as short messages ([] for a plan that follows the format).
export function planProblems(text) {
  const problems = [];
  const lf = text.replace(/\r\n/g, "\n");
  let body = lf;
  const front = /^---\n([\s\S]*?)\n---\n/.exec(lf);
  if (front) {
    body = lf.slice(front[0].length);
    let data;
    try {
      data = parseYaml(front[1]);
    } catch {
      problems.push("the frontmatter is not YAML");
    }
    if (data !== undefined) {
      if (data === null || typeof data !== "object" || Array.isArray(data)) problems.push("the frontmatter is not a mapping");
      else {
        for (const key of Object.keys(data)) if (!PLAN_FRONTMATTER.includes(key)) problems.push(`the frontmatter field ${key} is not one of ${PLAN_FRONTMATTER.join(", ")}`);
        if ("labeller" in data && (typeof data.labeller !== "string" || data.labeller.trim() === "")) problems.push("labeller is not a name");
        if ("date" in data && !/^\d{4}-\d{2}-\d{2}$/.test(String(data.date instanceof Date ? data.date.toISOString().slice(0, 10) : data.date))) problems.push("date is not YYYY-MM-DD");
      }
    }
  }
  const headings = [...body.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim());
  if (JSON.stringify(headings) !== JSON.stringify(PLAN_SECTIONS)) {
    problems.push(`the sections are ${JSON.stringify(headings)}, not ${JSON.stringify(PLAN_SECTIONS)}`);
    return problems;
  }
  const sections = body.split(/^## .+$/m).slice(1).map((s) => s.trim());
  PLAN_SECTIONS.forEach((name, i) => {
    if (sections[i] === "") problems.push(`the section ${name} is empty`);
  });
  const last = sections.at(-1);
  for (const item of FROZEN_ITEMS) {
    if (!new RegExp(`^- ${item}: \\S`, "m").test(last)) problems.push(`the last section has no "- ${item}: ..." item`);
  }
  return problems;
}
