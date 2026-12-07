import { join } from "node:path";
import { loadContent, loadContribution, loadGovernance } from "./load.js";
import { ConfigError, loadStandard } from "./standard.js";
import * as schemaRule from "./rules/schema.js";
import * as templateRule from "./rules/template.js";
import * as crossrefRule from "./rules/crossrefs.js";
import * as linksRule from "./rules/links.js";
import * as safetyRule from "./rules/safety.js";
import * as filesRule from "./rules/files.js";
import * as claimsRule from "./rules/claims.js";
import * as numbersRule from "./rules/numbers.js";
import * as referencesRule from "./rules/references.js";
import * as styleRule from "./rules/style.js";
import * as noteRule from "./rules/typechecks/note.js";
import * as tutorialRule from "./rules/typechecks/tutorial.js";
import * as technicalReportRule from "./rules/typechecks/technical-report.js";
import * as recordsRule from "./rules/records.js";
import * as scorecardRule from "./rules/scorecard.js";

export const RULES = [schemaRule, templateRule, crossrefRule, linksRule, safetyRule, filesRule, claimsRule, numbersRule, referencesRule, styleRule, noteRule, tutorialRule, technicalReportRule, recordsRule, scorecardRule];

// Validates the content tree at `root`, or just the one folder `opts.contributionDir` (which wins
// when both are given), against the standard in `opts.standardDir` (required: there is no default,
// so a missing standard is a ConfigError, never a silent pass). Every rule receives the same `ctx`;
// see section 2.2 of the plan. `opts.notices` is filled by rules with information that is not a failure.
// `ctx.contributionDir` is the one folder being checked, or null for a content root: a check that runs
// only on what is being changed (U9, which depends on today's date) runs on that folder or on the ids
// in `ctx.scope.changed`, never on a whole root.
// `ctx.governance` is the editors file the checks trust (`loadGovernance`): `opts.governanceDir` when
// given, else `<baseRoot>/governance` when there is a base (in CI, main's, so a pull request cannot
// appoint its own editor), else `<root>/governance`. A missing folder means no editors.
export function runValidation(root, opts = {}) {
  const { contributionDir, standardDir, scope = null, today, baseRoot, governanceDir, changedPaths = [], notices = [] } = opts;
  if (!contributionDir && !root) throw new Error("runValidation needs a content root or a contribution folder");
  if (!standardDir) throw new ConfigError("runValidation needs the A4E standard: pass standardDir, the plugin's standard/ folder");
  const standard = loadStandard(standardDir);

  const content = contributionDir ? loadContribution(contributionDir) : loadContent(root);
  const ctx = {
    standard,
    scope,
    contributionDir: contributionDir ?? null,
    today: today ?? new Date().toISOString().slice(0, 10),
    baseContent: baseRoot ? loadContent(baseRoot) : null,
    governance: loadGovernance(governanceDir ?? (baseRoot ? join(baseRoot, "governance") : !contributionDir && root ? join(root, "governance") : null)),
    changedPaths: new Set(changedPaths),
    notices
  };

  const findings = [...content.errors];
  for (const rule of RULES) {
    findings.push(...rule.check(content, ctx));
  }
  return findings;
}
