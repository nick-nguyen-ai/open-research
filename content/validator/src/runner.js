import { join, sep } from "node:path";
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
import * as scorecardImmutableRule from "./rules/scorecard-immutable.js";
import * as scorecardRule from "./rules/scorecard.js";
import * as updatesRule from "./rules/updates.js";

export const RULES = [schemaRule, templateRule, crossrefRule, linksRule, safetyRule, filesRule, claimsRule, numbersRule, referencesRule, styleRule, noteRule, tutorialRule, technicalReportRule, recordsRule, updatesRule, scorecardImmutableRule, scorecardRule];

const KINDS = ["invariant", "publication"];

// Validates the content tree at `root`, or just the one folder `opts.contributionDir` (which wins
// when both are given), against the standard in `opts.standardDir` (required: there is no default,
// so a missing standard is a ConfigError, never a silent pass). Every rule receives the same `ctx`;
// see section 2.2 of the plan. `opts.notices` is filled by rules with information that is not a failure.
// `ctx.contributionDir` is the one folder being checked, or null for a content root.
// `ctx.governance` is the editors file the checks trust (`loadGovernance`): `opts.governanceDir` when
// given, else `<baseRoot>/governance` when there is a base (in CI, main's, so a pull request cannot
// appoint its own editor), else `<root>/governance`. A missing folder means no editors.
//
// Invariant and publication rules (spec 6.6, B14, N31). Every rule module exports `KIND`.
// - An invariant rule (files, safety, crossrefs, links, records, scorecard immutability) is given every loaded
//   contribution and record, whatever the scope. These check what a pull request can break in work it does not
//   touch (a secret, a file, a reference or link whose target was removed, a record, a scorecard on main), and
//   none measures work against the rubric.
// - A publication rule (everything else) is given every loaded contribution when `opts.scope` is null: a
//   whole-tree check on a push to main or `npm run validate`. `contributionDir` is treated as changed whatever
//   the scope, so its one folder is always given, as `a4e check`, `review prepare` and `submit` run it. With a
//   scope on a content root, which only CI gives (`--changed-files`), it is given only the contributions whose
//   ids are in `scope.changed`, so a check added later never reaches a published contribution that a pull
//   request does not touch. Benchmarks, the watchlist and the records pass through unchanged. Scorecard
//   verification follows `scope.changed` alone, so it needs an explicit scope that names the contribution.
// `opts.scope` is null or `{ changed: Set, records: Set }` (`affectedIds`); anything else throws rather than
// checking the wrong contributions. `ctx.allContributions` is every loaded contribution, for the scorecard rule's
// record-only path, which reaches a contribution through a record; it never runs publication checks on them.
// Loading reports errors too. Parse and structure errors are always reported: the file could not be read at all.
// The checks made while loading a contribution's evidence (`rule: "load"`, C-S3: claim ids, claim paths, run ids and
// output paths) are publication checks, so with a scope they are reported only for the contributions given to the
// publication rules.
export function runValidation(root, opts = {}) {
  const { contributionDir, standardDir, scope = null, today, baseRoot, governanceDir, changedPaths = [], notices = [] } = opts;
  if (!contributionDir && !root) throw new Error("runValidation needs a content root or a contribution folder");
  if (!standardDir) throw new ConfigError("runValidation needs the A4E standard: pass standardDir, the plugin's standard/ folder");
  if (scope !== null && !(scope?.changed instanceof Set && scope?.records instanceof Set)) {
    throw new Error("runValidation needs ctx.scope to be null or { changed: Set, records: Set }, as affectedIds returns it");
  }
  for (const rule of RULES) {
    if (!KINDS.includes(rule.KIND)) {
      throw new Error(`every rule module exports KIND as "invariant" or "publication"; a rule exports KIND ${JSON.stringify(rule.KIND)}`);
    }
  }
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
    allContributions: content.contributions,
    notices
  };
  const changedOnly = scope === null || contributionDir ? content : { ...content, contributions: content.contributions.filter((c) => scope.changed.has(c.dirName)) };

  const outOfScope = content.contributions.filter((c) => !changedOnly.contributions.includes(c)).map((c) => c.dir + sep);
  const findings = content.errors.filter((e) => !(e.rule === "load" && outOfScope.some((dir) => String(e.file).startsWith(dir))));
  for (const rule of RULES) {
    findings.push(...rule.check(rule.KIND === "invariant" ? content : changedOnly, ctx));
  }
  return findings;
}
