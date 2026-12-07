import { lineOffset } from "../claims.js";
import { baselineAndTreatment, namedCodeFiles, sectionText, withheldSentence } from "./shared.js";

// The script checks that belong to the Technical report type only (spec 8.4; technical-report.yaml): T4.s a baseline
// and a treatment run, each with exit code 0 and each named by a registered result (a value or a table, spec 5.3
// rule 5), and T13.s code named in the Appendix or a stated reason for withholding it. Both are written in shared.js,
// which the Paper's P6 and P11 reuse.
export const CHECKS = ["T4.s", "T13.s"];
export const KIND = "publication";

const RULE = "typechecks-technical-report";
const APPENDIX = "Appendix";
const WHAT = {
  baseline: "the old workflow (or a simple baseline)",
  treatment: "the new workflow"
};
const list = (ids) => ids.map((id) => `"${id}"`).join(", ");

// The fix for one T4.s problem, from what is wrong with that role's runs: no run with the role; runs whose exit code is
// not 0; or runs that exited 0 but that no registered result names.
function runFix(detail) {
  const { role } = detail;
  const record = `record it with role: ${role} through the run wrapper (a4e run), or after the fact with a4e record, where a supplied exit_code: 0 is accepted`;
  const register = (what) => `register a result value (its run) or a result table (its table.run) in evidence/claims.yaml from the output of ${what}`;
  if (detail.missing) return `run ${WHAT[role]} on the same data, ${record}, and ${register("that run")}`;
  const fixes = [];
  if (detail.exit.length > 0) {
    fixes.push(`fix what made run ${list(detail.exit)} fail and run ${WHAT[role]} again, ${record}, and ${register("the new run")}; ` +
      "an exit code that is not 0 or is unknown is never edited to 0");
  }
  const unnamed = detail.unnamed.filter((id) => !detail.exit.includes(id));
  if (unnamed.length > 0) fixes.push(register(`run ${list(unnamed)}`));
  return fixes.join("; or ");
}

function checkRuns(c, findings) {
  const { problems, details } = baselineAndTreatment(c, "a Technical report");
  problems.forEach((message, i) => {
    findings.push({ file: c.file, rule: RULE, check: "T4.s", message, fix: runFix(details[i]) });
  });
}

function checkAppendix(c, findings) {
  const section = sectionText(c, APPENDIX);
  if (!section) return; // C-S2 reports a missing Appendix
  const named = namedCodeFiles(c, APPENDIX);
  if (named.some((f) => f.problem === null) || withheldSentence(c, APPENDIX)) return;
  const detail = named.length === 0
    ? "the Appendix names no file under evidence/code/"
    : `the Appendix names ${named.map((f) => `${f.path}, which ${f.problem}`).join("; ")}`;
  findings.push({
    file: c.file, rule: RULE, check: "T13.s", line: section.startLine - 1 + lineOffset(c),
    message: `${detail}, and has no ### Withheld subsection with a sentence of 10 or more words`,
    fix: "put the prompts, configurations and code under evidence/code/ and name each file in the Appendix by its path " +
      "(for example `evidence/code/config.yaml`), or add a ### Withheld subsection to the Appendix that says in a full sentence what is withheld and why"
  });
}

export function check(content, ctx) {
  const findings = [];
  for (const c of content.contributions) {
    if (c.frontmatter?.type !== "technical-report") continue;
    if (!ctx.standard.types["technical-report"]) continue;
    checkRuns(c, findings);
    checkAppendix(c, findings);
  }
  return findings;
}
