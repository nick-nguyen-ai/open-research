import { sectionOf } from "../../prose.js";
import { lineOffset } from "../claims.js";
import { baselineAndTreatment, namedCodeFiles, withheldOrCode } from "./shared.js";

// The script checks that belong to the Technical report type only (spec 8.4; technical-report.yaml): T4.s a baseline
// and a treatment run, each with exit code 0 and each named by a registered result (a value or a table, spec 5.3
// rule 5), and T13.s code named in the Appendix or a stated reason for withholding it. Both are written in shared.js,
// which the Paper's P6 and P11 reuse.
export const CHECKS = ["T4.s", "T13.s"];

const RULE = "typechecks-technical-report";
const APPENDIX = "Appendix";

const T4_FIX = "record the old workflow (or a simple baseline) with role: baseline and the new workflow with role: treatment, " +
  "each through the run wrapper so it exits with code 0, then register a result value or result table from each run's output in evidence/claims.yaml";

function checkRuns(c, findings) {
  for (const problem of baselineAndTreatment(c).problems) {
    findings.push({ file: c.file, rule: RULE, check: "T4.s", message: problem, fix: T4_FIX });
  }
}

function checkAppendix(c, findings) {
  const section = sectionOf(c.body ?? "", APPENDIX);
  if (!section) return; // C-S2 reports a missing Appendix
  if (withheldOrCode(c, APPENDIX)) return;
  const named = namedCodeFiles(c, APPENDIX);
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
