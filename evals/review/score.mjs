#!/usr/bin/env node
// Calibration scoring (Task 58; spec 6.7; B09, N48, N63, N64, N65; decision 23). `score` turns the stored outcome of a
// calibration into a report; `renderReport` writes it as Markdown; `loadStored` reads what `calibrate.mjs` stored under
// a run root. As a command it re-scores stored runs and writes nothing:
//
//   node evals/review/score.mjs --run-root <dir> --standard-hash <hash or its first 12 characters> [--arm <arm>]
//
// The arm (decision 23) says what the report scores. `scripts-and-reviewers` scores each reviewer case from its stored
// reviewer runs; `scripts` scores it from the validator alone, one result per case, so a reviewer defect is never
// caught there, by construction. Script cases are scored from the validator in both arms and never by a reviewer.
//
// What is counted (README.md, "The calibration procedure"):
// - A run is `scored` (a scorecard was written), `invalid` (a reviewer failed or its reply was rejected, after the one
//   retry; it counts in the invalid-output rate and in nothing else, never as a pass) or `stopped` (the cost limit was
//   reached before all its reviewers ran; listed apart, in no rate). For runs made with the Review skill's one retry
//   (RUN_SCHEMA), the report also gives the invalid-output rate at the first attempt; runs made without it are rendered
//   exactly as before. Only run.json and scorecard.json are read, never a reply, so no stored run is judged again.
// - A defect run is caught when the reviewers fail at least one check the case lists; `split` (two reviewers of a
//   Technical report disagree on such a check, and none of them is failed by both) is its own count, neither caught
//   nor missed. `unanswered` (no listed check was answered at all, as in the scripts arm) is its own count too, never
//   right or wrong. A false failure is a check failed on a clean case; failing other checks on a defect case is not one.
// - A false pass is a defect run whose decision is pass. A decision is correct when it is pass on a clean case and fail
//   on a defect case; needs-editor is its own outcome and is never counted correct.
// - Every rate is given by run and by case. A case counts as caught (or as a false failure, a false pass, a right gold
//   answer) when that happens in more than half of its scored runs. Agreement needs at least 2 scored runs of a case.
// - Development, held-out, strong gold and weak gold cases are reported apart. A development miss and a gold miss can
//   lead to a check being reworded (a split run counts toward one); a held-out miss never does.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const ARMS = ["scripts", "scripts-and-reviewers"];
// calibrate.mjs's run record. A run of @3 is made with the Review skill's one retry of an output finish rejects, and
// records `retried` (the reviewers retried) and `first_attempt`; a run of @2 (candidate 1fc1db837fa1) was made without
// it, and is scored exactly as it was stored.
export const RUN_SCHEMA = "a4e/calibration-run@3";
export const OLD_RUN_SCHEMA = "a4e/calibration-run@2";
export const SETS = ["development", "held-out"];
const STRENGTHS = ["strong", "weak"];
const DIMENSIONS = ["soundness", "evidence", "clarity", "usefulness"];
const DECISIONS = ["pass", "fail", "needs-editor"];
const SESSION = /^\d{8}T\d{6}Z-[0-9a-f]{6}$/;

const more = (count, of) => count * 2 > of;
// Ids in natural order, so T2 comes before T10.
const byId = (a, b) => a.localeCompare(b, "en", { numeric: true });

// The median of a list of numbers, or null for an empty list.
function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Each check's combined result in a scored run, by id.
const resultsOf = (run) => new Map((run.scorecard?.combined?.checks ?? []).map((c) => [c.id, c.result]));

// One defect run: caught when a listed check failed, split when none failed and one is split, unanswered when no listed
// check was answered at all, else missed.
function defectOutcome(run, listed) {
  const results = resultsOf(run);
  if (listed.some((id) => results.get(id) === "fail")) return "caught";
  if (listed.some((id) => results.get(id) === "split")) return "split";
  if (!listed.some((id) => results.has(id))) return "unanswered";
  return "missed";
}

// score({ cases, runs, scriptResults, arm }) -> Report.
//   cases: [{ id, set: development | held-out | gold, kind: script | reviewer, type, defect, checks, gold }], where
//     checks lists the checks the defect breaks (empty for a clean case) and gold is null or
//     { check, correct: pass | fail, strength: strong | weak, label }.
//   runs: [{ case, status: scored | invalid | stopped, reason?, scorecard?: { combined: { checks, dimensions }, decision },
//     invocations: [{ minutes, cost_usd }], retried? }], reviewer cases only. `retried` (the reviewers given the one
//     retry, possibly none) is there only on a run made with the retry; when any run has it, the report also gives
//     the invalid-output rate at the first attempt, counting a run scored after a retry as invalid there.
//   scriptResults: { <case id>: { failed: [check id] } }, the validator's result on every case.
export function score({ cases, runs, scriptResults, arm = "scripts-and-reviewers" }) {
  if (!ARMS.includes(arm)) throw new Error(`arm must be scripts or scripts-and-reviewers, not ${JSON.stringify(arm)}`);
  const caseById = new Map(cases.map((c) => [c.id, c]));
  for (const run of runs) {
    const c = caseById.get(run.case);
    if (!c) throw new Error(`a run names no case ${run.case}`);
    if (c.kind === "script") throw new Error(`${run.case} is a script case: it is scored by the validator alone, never by a reviewer run`);
    if (!["scored", "invalid", "stopped"].includes(run.status)) throw new Error(`a run of ${run.case} has the status ${JSON.stringify(run.status)}`);
    if (run.status === "scored" && !run.scorecard?.combined) throw new Error(`a scored run of ${run.case} has no scorecard`);
  }
  for (const c of cases) {
    if ((c.kind === "script" || arm === "scripts") && !Array.isArray(scriptResults?.[c.id]?.failed)) throw new Error(`no validator result for ${c.id}`);
  }

  // In the scripts arm each reviewer case has one result, the validator's: every check it failed, failed.
  const reviewerRuns = arm === "scripts-and-reviewers" ? runs : cases.filter((c) => c.kind !== "script").map((c) => {
    const failed = scriptResults[c.id].failed;
    return {
      case: c.id, status: "scored", invocations: [],
      scorecard: { combined: { checks: failed.map((id) => ({ id, must_pass: true, result: "fail" })), dimensions: null }, decision: failed.length ? "fail" : "pass" }
    };
  });
  const runsOf = new Map(cases.map((c) => [c.id, []]));
  for (const run of reviewerRuns) runsOf.get(run.case).push(run);

  const scripts = {};
  for (const set of SETS) {
    const list = cases.filter((c) => c.kind === "script" && c.set === set).sort((a, b) => byId(a.id, b.id)).map((c) => {
      const failed = [...new Set(scriptResults[c.id].failed)].sort(byId);
      const caught = c.checks.every((id) => failed.includes(id));
      const exact = caught && failed.length === c.checks.length;
      return { id: c.id, expected: [...c.checks], failed, caught, exact };
    });
    scripts[set] = { cases: list, caught: { count: list.filter((x) => x.caught).length, of: list.length }, exact: { count: list.filter((x) => x.exact).length, of: list.length } };
  }

  const sets = {};
  for (const set of SETS) sets[set] = reviewerSection(cases.filter((c) => c.kind !== "script" && c.set === set && !c.gold), runsOf, set);
  const gold = {};
  for (const strength of STRENGTHS) gold[strength] = goldSection(cases.filter((c) => c.gold?.strength === strength), runsOf);

  const all = reviewerRuns.filter((r) => caseById.get(r.case).kind !== "script");
  const invocations = all.flatMap((r) => r.invocations ?? []);
  const minutes = invocations.map((i) => i.minutes).filter((m) => typeof m === "number");
  const costs = invocations.map((i) => i.cost_usd).filter((v) => typeof v === "number");
  return {
    arm, scripts, sets, gold,
    runs: tally(all),
    invalid_output: invalidRate(all),
    invalid_first_attempt: firstAttemptRate(all),
    retry: all.some((r) => Array.isArray(r.retried)),
    minutes: { median: median(minutes), of: minutes.length },
    cost: { total_usd: Math.round(costs.reduce((a, b) => a + b, 0) * 1e6) / 1e6, invocations: invocations.length, unknown: invocations.length - costs.length }
  };
}

const tally = (runs) => ({
  scored: runs.filter((r) => r.status === "scored").length,
  invalid: runs.filter((r) => r.status === "invalid").length,
  stopped: runs.filter((r) => r.status === "stopped").length
});
const invalidRate = (runs) => {
  const t = tally(runs);
  return { count: t.invalid, of: t.scored + t.invalid };
};
// Over the same runs: invalid, or scored only after the one retry.
const firstAttemptRate = (runs) => {
  const t = tally(runs);
  return { count: t.invalid + runs.filter((r) => r.status === "scored" && r.retried?.length > 0).length, of: t.scored + t.invalid };
};

function reviewerSection(cases, runsOf, set) {
  const scoredOf = (c) => runsOf.get(c.id).filter((r) => r.status === "scored");
  const defects = cases.filter((c) => c.defect !== null);
  const cleans = cases.filter((c) => c.defect === null);
  const allRuns = cases.flatMap((c) => runsOf.get(c.id));

  // Detection, overall and per list of checks a defect breaks.
  const detect = (list) => {
    const runs = { caught: 0, split: 0, missed: 0, unanswered: 0, of: 0 };
    const caseCount = { caught: 0, of: 0 };
    for (const c of list) {
      const scored = scoredOf(c);
      if (scored.length === 0) continue;
      const outcomes = scored.map((r) => defectOutcome(r, c.checks));
      for (const o of outcomes) runs[o]++;
      runs.of += scored.length;
      caseCount.of++;
      if (more(outcomes.filter((o) => o === "caught").length, scored.length)) caseCount.caught++;
    }
    return { runs, cases: caseCount };
  };
  const groups = new Map();
  for (const c of defects) {
    const label = c.checks.join(" or ");
    if (!groups.has(label)) groups.set(label, { checks: [...c.checks], label, list: [] });
    groups.get(label).list.push(c);
  }
  const defectRows = [...groups.values()].sort((a, b) => byId(a.label, b.label)).map(({ checks, label, list }) => ({ checks, label, ...detect(list) }));

  // False failures, from clean cases only, for every check their scored runs answered.
  const checkIds = (list) => [...new Set(list.flatMap((c) => scoredOf(c).flatMap((r) => [...resultsOf(r).keys()])))].sort(byId);
  const falseFailures = checkIds(cleans).map((check) => {
    const runs = { count: 0, split: 0, of: 0 };
    const caseCount = { count: 0, of: 0 };
    for (const c of cleans) {
      const answered = scoredOf(c).map((r) => resultsOf(r).get(check)).filter((x) => x !== undefined);
      if (answered.length === 0) continue;
      runs.count += answered.filter((x) => x === "fail").length;
      runs.split += answered.filter((x) => x === "split").length;
      runs.of += answered.length;
      caseCount.of++;
      if (more(answered.filter((x) => x === "fail").length, answered.length)) caseCount.count++;
    }
    return { check, runs, cases: caseCount };
  });

  // False passes: a defect run whose decision is pass.
  const falsePasses = { runs: { count: 0, of: 0 }, cases: { count: 0, of: 0 } };
  for (const c of defects) {
    const scored = scoredOf(c);
    if (scored.length === 0) continue;
    const passes = scored.filter((r) => r.scorecard.decision === "pass").length;
    falsePasses.runs.count += passes;
    falsePasses.runs.of += scored.length;
    falsePasses.cases.of++;
    if (more(passes, scored.length)) falsePasses.cases.count++;
  }

  // Agreement: a case with at least 2 scored runs agrees on a check when every run gave it the same result.
  const agreement = checkIds(cases).map((check) => {
    let count = 0;
    let of = 0;
    for (const c of cases) {
      const answered = scoredOf(c).map((r) => resultsOf(r).get(check));
      if (answered.length < 2 || answered.includes(undefined)) continue;
      of++;
      if (answered.every((x) => x === answered[0])) count++;
    }
    return { check, count, of };
  }).filter((a) => a.of > 0);

  // Whole decisions: pass is right for a clean case and fail for a defect case.
  const outcomes = { clean: Object.fromEntries(DECISIONS.map((d) => [d, 0])), defect: Object.fromEntries(DECISIONS.map((d) => [d, 0])) };
  const decisions = { runs: { correct: 0, of: 0 }, cases: { correct: 0, of: 0 }, outcomes };
  for (const c of cases) {
    const scored = scoredOf(c);
    if (scored.length === 0) continue;
    const want = c.defect === null ? "pass" : "fail";
    const kind = c.defect === null ? "clean" : "defect";
    let right = 0;
    for (const r of scored) {
      outcomes[kind][r.scorecard.decision] = (outcomes[kind][r.scorecard.decision] ?? 0) + 1;
      if (r.scorecard.decision === want) right++;
    }
    decisions.runs.correct += right;
    decisions.runs.of += scored.length;
    decisions.cases.of++;
    if (more(right, scored.length)) decisions.cases.correct++;
  }

  // The range (highest less lowest) of each dimension over a case's scored runs.
  const dimensionRanges = [];
  for (const c of [...cases].sort((a, b) => byId(a.id, b.id))) {
    const dims = scoredOf(c).map((r) => r.scorecard.combined.dimensions).filter(Boolean);
    if (dims.length < 2) continue;
    dimensionRanges.push({
      case: c.id, runs: dims.length,
      ranges: Object.fromEntries(DIMENSIONS.map((d) => {
        const values = dims.map((x) => x[d]).filter((v) => typeof v === "number");
        return [d, values.length ? Math.max(...values) - Math.min(...values) : null];
      }))
    });
  }

  // Misses: a defect case missed or split in more than half its scored runs, and a must-pass check failed or split on a
  // clean case in more than half its scored runs. A split counts toward a miss: reviewers who disagree on a check are
  // evidence that it is unclear. An unanswered run does not. In the development set these are the reword candidates.
  const misses = [];
  for (const c of [...cases].sort((a, b) => byId(a.id, b.id))) {
    const scored = scoredOf(c);
    if (scored.length === 0) continue;
    if (c.defect !== null) {
      const notCaught = scored.filter((r) => ["missed", "split"].includes(defectOutcome(r, c.checks))).length;
      if (more(notCaught, scored.length)) misses.push({ case: c.id, kind: "missed-defect", defect: c.defect, checks: [...c.checks], runs: { count: notCaught, of: scored.length } });
    } else {
      const mustPass = [...new Set(scored.flatMap((r) => r.scorecard.combined.checks.filter((x) => x.must_pass).map((x) => x.id)))].sort(byId);
      for (const check of mustPass) {
        const failed = scored.filter((r) => ["fail", "split"].includes(resultsOf(r).get(check))).length;
        if (more(failed, scored.length)) misses.push({ case: c.id, kind: "false-failure", defect: null, checks: [check], runs: { count: failed, of: scored.length } });
      }
    }
  }

  return {
    set, cases: cases.length, runs: tally(allRuns), invalid_output: invalidRate(allRuns), invalid_first_attempt: firstAttemptRate(allRuns),
    detection: detect(defects), defects: defectRows, false_failures: falseFailures, false_passes: falsePasses,
    agreement, decisions, dimension_ranges: dimensionRanges, misses
  };
}

// Gold cases: for each one, only its own check is read. A right answer is fail where the ruling says fail and pass
// where it says pass; split is its own count, and so is unanswered (the check is not in the run's result, as in the
// scripts arm), which is never right or wrong. A gold case answered wrong or split in more than half its scored runs is
// a reword candidate, as a development miss is.
function goldSection(cases, runsOf) {
  const rows = new Map();
  const misses = [];
  for (const c of [...cases].sort((a, b) => byId(a.id, b.id))) {
    const key = `${c.gold.check}\0${c.gold.correct}`;
    if (!rows.has(key)) rows.set(key, { check: c.gold.check, correct: c.gold.correct, runs: { right: 0, split: 0, wrong: 0, unanswered: 0, of: 0 }, cases: { right: 0, of: 0 } });
    const row = rows.get(key);
    const scored = runsOf.get(c.id).filter((r) => r.status === "scored");
    if (scored.length === 0) continue;
    let right = 0;
    let miss = 0;
    for (const r of scored) {
      const result = resultsOf(r).get(c.gold.check);
      if (result === undefined) row.runs.unanswered++;
      else if (result === "split") {
        row.runs.split++;
        miss++;
      } else if (result === c.gold.correct) {
        row.runs.right++;
        right++;
      } else {
        row.runs.wrong++;
        miss++;
      }
    }
    row.runs.of += scored.length;
    row.cases.of++;
    if (more(right, scored.length)) row.cases.right++;
    if (more(miss, scored.length)) misses.push({ case: c.id, kind: "gold-miss", check: c.gold.check, correct: c.gold.correct, runs: { count: miss, of: scored.length } });
  }
  const all = cases.flatMap((c) => runsOf.get(c.id));
  return {
    cases: cases.length, runs: tally(all), invalid_output: invalidRate(all), invalid_first_attempt: firstAttemptRate(all),
    checks: [...rows.values()].sort((a, b) => byId(a.check, b.check) || byId(a.correct, b.correct)), misses
  };
}

// ---- the Markdown report ----------------------------------------------------------------------------------------

// A rate as a count over its denominator; with nothing to count, "no runs" or "no cases" (`none`).
const pct = (count, of, none = "no runs") => (of === 0 ? none : `${count} of ${of} (${Math.round((count / of) * 100)}%)`);
// The same, after its label ("runs 3 of 6 (50%)"); with nothing to count, only "no runs" or "no cases".
const runsPct = (count, of) => (of === 0 ? "no runs" : `runs ${pct(count, of)}`);
const casesPct = (count, of) => (of === 0 ? "no cases" : `cases ${pct(count, of)}`);
const usd = (v) => `$${v.toFixed(2)}`;
const cell = (v) => String(v).replaceAll("|", "\\|");

// A run's reason as a run made with the retry (@3) prints it in a committed report (fix wave F3): the reason can hold
// reviewer-written text (finish's quote of a reply, a cited locator, a check id, a tool call's path), which the full
// run.json keeps. Printed is its subject only: every quoted string set aside, the detail after " (" or "; " (and from
// a quote left open) cut, on one line, at most REASON_CHARS characters, then escaped so that no Markdown heading,
// emphasis, code, link or table border and no HTML renders. Cut before escaping, so a cut never splits an escape.
//
// The stream audit's tool-call problems (calibrate.mjs auditToolCall) name the path or pattern the reviewer gave,
// unquoted: "a <Tool> call reads <value>, outside the sandbox" and "a <Tool> call's <field> <value> reaches outside the
// sandbox". The value may hold anything, a stop or the fact's own words included, so the subject is cut where the value
// starts and the fact is said without it (Task 66 R9). What is left can still hold the model's text (a tool's name, a
// line of stderr), so a word that GitHub would render as a link (a URL, www., an e-mail address or a mention) is
// replaced, and a tilde (strikethrough) is escaped with the rest.
const REASON_CHARS = 120;
const QUOTED = /"(?:[^"\\]|\\.)*"/g;
const TOOL_VALUE = /\ba ([A-Za-z]+) call(?: reads |('s [a-z_]+) (?!is not a (?:path|pattern)(?:; |$)))/;
const ADDRESS = /:\/\/|www\.|@\w/i;
const noAddress = (subject) => subject.split(" ").map((word) => (ADDRESS.test(word) ? "(address removed)" : word)).join(" ");
function shortReason(text) {
  let subject = String(text ?? "").replace(QUOTED, "[quoted]");
  const stop = Math.min(...[" (", "; ", "\""].map((s) => subject.indexOf(s)).filter((at) => at >= 0));
  const tool = TOOL_VALUE.exec(subject);
  if (tool && tool.index < stop) subject = `${subject.slice(0, tool.index)}a ${tool[1]} call${tool[2] ?? ""} reaches outside the sandbox`;
  else if (stop < Infinity) subject = subject.slice(0, stop);
  subject = noAddress(subject.replace(/\s+/g, " ").trim());
  // A cut can leave the start of an address ("www..."), so the words are read again after it.
  if (subject.length > REASON_CHARS) subject = noAddress(`${subject.slice(0, REASON_CHARS - 3)}...`);
  return subject.replace(/[\\`*_[\]|#~]/g, "\\$&").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
// A section's first-attempt rate after its invalid-output rate, in a report whose runs were made with the retry.
const firstAttempt = (report, section) => (report.retry ? ` At the first attempt, before the one retry: ${pct(section.invalid_first_attempt.count, section.invalid_first_attempt.of)}.` : "");

// renderReport(report, meta) -> Markdown. meta: { label, standard_sha256, criteria_version, model, claude_code_versions,
// generated, arm, cases_run?, models_seen? }.
export function renderReport(report, meta) {
  const lines = [];
  const push = (...l) => lines.push(...l);
  push(`# Calibration report (${meta.label})`, "");
  push("This is a pilot report: it measures the candidate standard below on the calibration cases, and it is not evidence of accuracy beyond them. Three runs on a handful of cases are a smoke test.", "");
  push(`- Candidate standard: \`${meta.standard_sha256}\` (criteria version ${meta.criteria_version})`);
  push(`- Arm: ${report.arm}`);
  push(`- Reviewer model: ${meta.model}${meta.models_seen?.length ? ` (models reported by the runs: ${meta.models_seen.join(", ")})` : ""}`);
  push(`- Claude Code: ${meta.claude_code_versions?.length ? meta.claude_code_versions.join(", ") : "no scored run"}`);
  push(`- Generated: ${meta.generated}`);
  const reviewerCases = SETS.reduce((n, set) => n + report.sets[set].cases, 0) + STRENGTHS.reduce((n, s) => n + report.gold[s].cases, 0);
  const scriptCases = SETS.reduce((n, set) => n + report.scripts[set].cases.length, 0);
  push(`- Cases: ${reviewerCases} reviewer cases (development ${report.sets.development.cases}, held-out ${report.sets["held-out"].cases}, gold ${report.gold.strong.cases + report.gold.weak.cases}) and ${scriptCases} script cases`);
  push(`- Runs: ${report.runs.scored} scored, ${report.runs.invalid} invalid, ${report.runs.stopped} stopped`);
  push(`- Invalid output: ${pct(report.invalid_output.count, report.invalid_output.of)}`);
  if (report.retry) push(`- Invalid output at the first attempt, before the Review skill's one retry: ${pct(report.invalid_first_attempt.count, report.invalid_first_attempt.of)}`);
  push(`- Stopped at the cost limit: ${report.runs.stopped}`);
  push(`- Median reviewer minutes: ${report.minutes.median === null ? "none recorded" : `${report.minutes.median.toFixed(1)} over ${report.minutes.of} reviewer invocations`}`);
  push(`- Total reported cost: ${usd(report.cost.total_usd)} over ${report.cost.invocations} reviewer invocations${report.cost.unknown ? ` (${report.cost.unknown} reported no cost)` : ""}`);
  push("");
  if (report.arm === "scripts") {
    push("In the scripts arm each reviewer case is scored from the validator alone, one result per case, so the arm never catches a reviewer defect, by construction: the script checks do not answer reviewer checks. A reviewer check the validator does not answer is counted as unanswered, never as right or wrong, and that includes every gold case's check.", "");
  }
  push("Every rate is given as a count over its denominator. \"Runs\" counts every scored run; \"cases\" counts each case once, as caught (or failed, or right) when that happened in more than half of its scored runs. An invalid run counts only in the invalid-output rate, never as a pass, and a run stopped at the cost limit is in no rate. A split (the two reviewers of a Technical report disagree) and an unanswered check are their own counts, never caught, missed, right or wrong; a split counts toward a reword candidate.", "");
  if (report.retry) {
    push("A reviewer output that `finish` rejected got the Review skill's one retry, a fresh reviewer whose reply took its place, as an author's does. \"Invalid output\" counts the runs still invalid after that retry; \"at the first attempt\" also counts the runs scored only after it, over the same runs.", "");
  }

  for (const set of SETS) {
    const s = report.sets[set];
    const sc = report.scripts[set];
    push(`## ${set === "development" ? "Development set" : "Held-out set"}`, "");
    if (set === "held-out") push("Held-out results are reported apart from the development results and never lead to a reword.", "");
    push("### Script checks", "");
    push(`Script cases whose expected checks failed: ${pct(sc.caught.count, sc.caught.of, "no cases")}; failing exactly those checks: ${pct(sc.exact.count, sc.exact.of, "no cases")}.`, "");
    if (sc.cases.length) {
      push("| case | expected | failed | caught | exact |", "|---|---|---|---|---|");
      for (const x of sc.cases) push(`| ${x.id} | ${x.expected.join(", ")} | ${x.failed.join(", ") || "none"} | ${x.caught ? "yes" : "no"} | ${x.exact ? "yes" : "no"} |`);
      push("");
    }
    push("### Reviewer checks", "");
    push(`Reviewer cases: ${s.cases}. Runs: ${s.runs.scored} scored, ${s.runs.invalid} invalid, ${s.runs.stopped} stopped. Invalid output: ${pct(s.invalid_output.count, s.invalid_output.of)}.${firstAttempt(report, s)}`, "");
    push(`Defects caught: ${runsPct(s.detection.runs.caught, s.detection.runs.of)} (split ${s.detection.runs.split}, missed ${s.detection.runs.missed}, unanswered ${s.detection.runs.unanswered}); ${casesPct(s.detection.cases.caught, s.detection.cases.of)}.`, "");
    push(`False passes (a defect case decided pass): ${runsPct(s.false_passes.runs.count, s.false_passes.runs.of)}; ${casesPct(s.false_passes.cases.count, s.false_passes.cases.of)}.`, "");
    push(`Whole decision right: ${runsPct(s.decisions.runs.correct, s.decisions.runs.of)}; ${casesPct(s.decisions.cases.correct, s.decisions.cases.of)}. Clean cases decided pass ${s.decisions.outcomes.clean.pass}, fail ${s.decisions.outcomes.clean.fail}, needs-editor ${s.decisions.outcomes.clean["needs-editor"]}; defect cases decided pass ${s.decisions.outcomes.defect.pass}, fail ${s.decisions.outcomes.defect.fail}, needs-editor ${s.decisions.outcomes.defect["needs-editor"]}.`, "");
    if (s.defects.length) {
      push("Defects caught, by the checks the defect breaks:", "", "| checks | runs caught | split | missed | unanswered | cases caught |", "|---|---|---|---|---|---|");
      for (const d of s.defects) push(`| ${cell(d.label)} | ${pct(d.runs.caught, d.runs.of)} | ${d.runs.split} | ${d.runs.missed} | ${d.runs.unanswered} | ${pct(d.cases.caught, d.cases.of, "no cases")} |`);
      push("");
    }
    if (s.false_failures.length) {
      push("False failures on clean cases, by check:", "", "| check | runs failed | split | cases failed |", "|---|---|---|---|");
      for (const f of s.false_failures) push(`| ${f.check} | ${pct(f.runs.count, f.runs.of)} | ${f.runs.split} | ${pct(f.cases.count, f.cases.of, "no cases")} |`);
      push("");
    }
    if (s.agreement.length) {
      push("Agreement across the runs of a case, by check (cases with at least 2 scored runs):", "", "| check | cases where every run agrees |", "|---|---|");
      for (const a of s.agreement) push(`| ${a.check} | ${pct(a.count, a.of, "no cases")} |`);
      push("");
    }
    if (s.dimension_ranges.length) {
      push("Dimension range per case (highest score less lowest, over its scored runs):", "", `| case | runs | ${DIMENSIONS.join(" | ")} |`, `|---|---|${DIMENSIONS.map(() => "---").join("|")}|`);
      for (const d of s.dimension_ranges) push(`| ${d.case} | ${d.runs} | ${DIMENSIONS.map((n) => d.ranges[n] ?? "n/a").join(" | ")} |`);
      push("");
    }
    push(set === "development" ? "### Reword candidates" : "### Held-out misses (reported, never lead to a reword)", "");
    if (s.misses.length === 0) push("None.", "");
    else {
      for (const m of s.misses) {
        push(m.kind === "missed-defect"
          ? `- ${m.case}: the defect ${m.defect} was missed or split under ${m.checks.join(" or ")} in ${m.runs.count} of ${m.runs.of} scored runs.`
          : `- ${m.case}: the must-pass check ${m.checks[0]} failed or split on this clean case in ${m.runs.count} of ${m.runs.of} scored runs.`);
      }
      push("");
    }
  }

  for (const strength of STRENGTHS) {
    const g = report.gold[strength];
    push(`## Gold cases, ${strength}`, "");
    if (g.cases === 0) {
      push("No gold case.", "");
      continue;
    }
    push(`Gold cases: ${g.cases}. Runs: ${g.runs.scored} scored, ${g.runs.invalid} invalid, ${g.runs.stopped} stopped. Invalid output: ${pct(g.invalid_output.count, g.invalid_output.of)}.${firstAttempt(report, g)}`, "");
    push("| check | correct answer | runs right | split | wrong | unanswered | cases right |", "|---|---|---|---|---|---|---|");
    for (const r of g.checks) push(`| ${r.check} | ${r.correct} | ${pct(r.runs.right, r.runs.of)} | ${r.runs.split} | ${r.runs.wrong} | ${r.runs.unanswered} | ${pct(r.cases.right, r.cases.of, "no cases")} |`);
    push("", "#### Reword candidates", "");
    if (g.misses.length === 0) push("None.", "");
    else {
      for (const m of g.misses) push(`- ${m.case}: the check ${m.check}, whose ruled answer is ${m.correct}, was answered otherwise or split in ${m.runs.count} of ${m.runs.of} scored runs.`);
      push("");
    }
  }
  if (meta.run_list?.length) {
    // One table, whose `retried` column (the reviewers given the one retry, and why their first attempt was rejected)
    // is there only in a report of runs made with the retry. A row of such a run (@3, which alone carries `retried`)
    // prints its reasons short (shortReason); a row of @2 prints them as before, so its report renders unchanged.
    const columns = [
      ["case", (r) => r.case],
      ["run folder", (r) => cell(r.folder)],
      ["status", (r) => r.status],
      ...(report.retry ? [["retried", (r) => (r.retried?.length
        ? `reviewer ${r.retried.join(" and ")} (first attempt: ${r.first_attempt_reason == null ? "no reason recorded" : shortReason(r.first_attempt_reason)})`
        : "")]] : []),
      ["reason", (r) => (Array.isArray(r.retried) ? shortReason(r.reason ?? "") : cell(r.reason ?? ""))],
      ["cost", (r) => (r.cost === null ? "unknown" : usd(r.cost))]
    ];
    push("## Every run", "", "Every run, scored or not, is listed (N48).", "", `| ${columns.map(([name]) => name).join(" | ")} |`, `|${columns.map(() => "---").join("|")}|`);
    for (const r of meta.run_list) push(`| ${columns.map(([, value]) => value(r)).join(" | ")} |`);
    push("");
  }
  return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}

// Writes a report file that must not exist yet: a report is never overwritten.
export function writeReport(file, text) {
  try {
    writeFileSync(file, text, { flag: "wx" });
  } catch (err) {
    if (err.code === "EEXIST") throw new Error(`${file} already exists; a report is never overwritten (a revised candidate has a new hash and a new report)`);
    throw err;
  }
}

// ---- what calibrate.mjs stored ----------------------------------------------------------------------------------

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const isDir = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

// The hash folder <runRoot>/<prefix 12>/ for a full hash or its first 12 characters.
export function hashFolder(runRoot, hash) {
  if (typeof hash !== "string" || !/^[0-9a-f]{12}([0-9a-f]{52})?$/.test(hash)) throw new Error(`--standard-hash must be a standard's sha256 or its first 12 characters, not ${JSON.stringify(hash)}`);
  return join(resolve(runRoot), hash.slice(0, 12));
}

// loadStored(runRoot, hash) -> { cases, runs, scriptResults, meta, runList }. Reads every script record under
// <hash folder>/scripts/ and every run folder <hash folder>/<session>/<case>/: run.json is calibrate's record, and the run
// is scored only when scorecard.json is there. A run folder without a finished record is invalid (N48: it stays).
export function loadStored(runRoot, hash) {
  const base = hashFolder(runRoot, hash);
  if (!isDir(base)) throw new Error(`${base} holds no calibration of this standard`);
  const cases = [];
  const scriptResults = {};
  const fingerprints = new Map();
  const scriptsDir = join(base, "scripts");
  const meta = { standard_sha256: null, criteria_version: null };
  const note = (sha, criteria, where) => {
    if (meta.standard_sha256 !== null && meta.standard_sha256 !== sha) throw new Error(`${where} records the standard ${sha}, but ${base} holds runs of ${meta.standard_sha256}`);
    meta.standard_sha256 = sha;
    meta.criteria_version = criteria;
  };
  if (isDir(scriptsDir)) {
    for (const name of readdirSync(scriptsDir).filter((n) => n.endsWith(".json")).sort()) {
      const record = readJson(join(scriptsDir, name));
      note(record.standard_sha256, record.criteria_version, join(scriptsDir, name));
      cases.push(record.case);
      scriptResults[record.case.id] = { failed: record.failed };
      fingerprints.set(record.case.id, record.case.fingerprint);
    }
  }
  const caseIds = new Set(cases.map((c) => c.id));
  const runs = [];
  const runList = [];
  const versions = new Set();
  const models = new Set();
  const requested = new Set();
  for (const session of readdirSync(base).filter((n) => SESSION.test(n)).sort()) {
    for (const caseId of readdirSync(join(base, session)).filter((n) => n !== "standard" && isDir(join(base, session, n))).sort()) {
      const folder = join(base, session, caseId);
      if (!caseIds.has(caseId)) throw new Error(`${folder} is a run of ${caseId}, which has no script record under ${scriptsDir}`);
      const recordFile = join(folder, "run.json");
      const record = existsSync(recordFile) ? readJson(recordFile) : null;
      if (record && record.case.fingerprint !== fingerprints.get(caseId)) {
        throw new Error(`${folder} reviewed ${caseId} with the fingerprint ${record.case.fingerprint}, but its script record has ${fingerprints.get(caseId)}: the case changed between runs of one standard`);
      }
      if (record) {
        note(record.standard_sha256, record.criteria_version, recordFile);
        const model = record.requested_model ?? record.model;
        if (model) requested.add(model);
      }
      const invocations = (record?.invocations ?? []).map((i) => ({ minutes: typeof i.minutes === "number" ? i.minutes : null, cost_usd: typeof i.cost_usd === "number" ? i.cost_usd : null }));
      for (const i of record?.invocations ?? []) for (const m of i.models ?? []) models.add(m);
      const scorecardFile = join(folder, "scorecard.json");
      let run;
      if (existsSync(scorecardFile)) {
        const scorecard = readJson(scorecardFile);
        if (scorecard.calibration !== true) throw new Error(`${scorecardFile} is not a calibration scorecard`);
        if (scorecard.reviewer_version?.claude_code_version) versions.add(scorecard.reviewer_version.claude_code_version);
        run = { case: caseId, status: "scored", scorecard, invocations };
      } else if (record?.status === "stopped") {
        run = { case: caseId, status: "stopped", reason: record.reason, invocations };
      } else {
        const reason = record === null ? "the run folder holds no run record" : record.status === "running" ? "the run did not finish" : record.reason;
        run = { case: caseId, status: "invalid", reason, invocations };
      }
      // Which protocol made the run, and on a run made with the retry, the reviewers retried (calibrate.mjs).
      run.schema = record?.schema ?? null;
      const retry = record?.schema === RUN_SCHEMA;
      if (retry) run.retried = Array.isArray(record.retried) ? record.retried : [];
      runs.push(run);
      const costs = invocations.map((i) => i.cost_usd);
      runList.push({
        case: caseId, folder: `${session}/${caseId}`, status: run.status, reason: run.reason ?? null,
        cost: costs.includes(null) ? null : Math.round(costs.reduce((a, b) => a + b, 0) * 1e6) / 1e6,
        ...(retry ? { retried: run.retried, first_attempt_reason: record.first_attempt?.reason ?? null } : {})
      });
    }
  }
  return { cases, runs, scriptResults, meta: { ...meta, model: requested.size ? [...requested].sort().join(", ") : "no reviewer run", claude_code_versions: [...versions].sort(), models_seen: [...models].sort() }, runList };
}

// ---- the command ------------------------------------------------------------------------------------------------

const USAGE = "usage: node evals/review/score.mjs --run-root <dir> --standard-hash <hash> [--arm scripts|scripts-and-reviewers]";

// Prints the report of the stored runs in the chosen arm; writes nothing. Exit 0, or 2 with one line on stderr.
export async function main(argv, { stdout = process.stdout, stderr = process.stderr, now = () => new Date() } = {}) {
  try {
    const { values } = parseArgs({ args: argv, strict: true, allowPositionals: false, options: { "run-root": { type: "string" }, "standard-hash": { type: "string" }, arm: { type: "string" } } });
    if (!values["run-root"] || !values["standard-hash"]) throw new Error(USAGE);
    const arm = values.arm ?? "scripts-and-reviewers";
    if (!ARMS.includes(arm)) throw new Error(`--arm must be scripts or scripts-and-reviewers; ${USAGE}`);
    const stored = loadStored(values["run-root"], values["standard-hash"]);
    const report = score({ cases: stored.cases, runs: stored.runs, scriptResults: stored.scriptResults, arm });
    stdout.write(renderReport(report, {
      label: "pilot", ...stored.meta, generated: now().toISOString().slice(0, 10), run_list: stored.runList
    }));
    return 0;
  } catch (err) {
    stderr.write(`score: ${err.message}\n`);
    return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
