#!/usr/bin/env node
// Turns the CI results of a pull request into one comment, or an automatic merge.
// Runs from main's checkout in the workflow's `report` job; it reads the gate's result.json and
// the jobs' results, and never checks out or runs code from the pull request.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ConfigError, REPORT_MARKER, loadStandard, renderReport, scanText } from "./a4e-checks.mjs";

function defaultGh(args, input) {
  return execFileSync("gh", args, {
    input,
    encoding: "utf8",
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "inherit"]
  });
}

function readResult(dir) {
  try {
    const result = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
    return result && Array.isArray(result.findings) ? result : null;
  } catch {
    return null;
  }
}

// The gate's notices: information for the editor, never a failure, such as the effective decision of a contribution
// reached only by a ruling. A notice names ids, paths and decisions; still, any notice the safety scan flags (with
// the standard's lists when it loaded) is left out and counted, so the comment never echoes a secret.
function noticesSection(notices, standard) {
  const list = (Array.isArray(notices) ? notices : []).filter((n) => typeof n === "string" && n.trim() !== "");
  if (list.length === 0) return "";
  // Scanned line by line as written, then shown on one line each.
  const shown = list.filter((n) => scanText(n, standard?.safety).length === 0).map((n) => n.replace(/\s+/g, " ").trim());
  const lines = ["", "#### Notices", "", ...shown.map((n) => `- ${n}`)];
  const withheld = list.length - shown.length;
  if (withheld > 0) lines.push(`- ${withheld} notice${withheld === 1 ? " was" : "s were"} left out because the safety scan flagged ${withheld === 1 ? "it" : "them"}`);
  return `${lines.join("\n")}\n`;
}

function waitingComment(blockingPaths, everyJobPassed) {
  const reason = !everyJobPassed
    ? "No check failed, but not every job ran. This pull request waits for an editor or the owner."
    : blockingPaths.length === 0
      ? "Every check passed. This pull request cannot be merged automatically, so it waits for an editor or the owner."
      : "Every check passed. This pull request waits for an editor or the owner because it changes:";
  const lines = [REPORT_MARKER, "### A4E checks passed: waiting for an editor or the owner", "", reason];
  if (blockingPaths.length > 0) lines.push("", ...blockingPaths.map((p) => `- \`${p}\``));
  return `${lines.join("\n")}\n`;
}

// `jobs` is the workflow's `toJSON(needs)`: { <job>: { result, outputs } }. `dir` holds the gate's
// downloaded artifact; `prDir` is where the gate checked out the pull request, so finding paths
// can be shown relative to it. `gh(args, input)` runs the GitHub CLI and returns its stdout.
// `standard` (from loadStandard) gives each check's heading its text; null leaves the bare id.
// Returns "reported", "merged" or "waiting".
export function runCiResult({ pr, jobs, runUrl, headSha, repo, dir = ".", prDir = "pr", standard = null, gh = defaultGh }) {
  if (!/^\d+$/.test(String(pr ?? ""))) throw new Error(`--pr must be a pull request number, got ${pr}`);
  if (!repo) throw new Error("GITHUB_REPOSITORY is not set: cannot tell which repository to comment on");
  let needs;
  try {
    needs = JSON.parse(jobs);
  } catch (err) {
    throw new Error(`--jobs is not JSON: ${err.message}`);
  }

  const result = readResult(dir);
  const findings = result?.findings ?? [];
  const jobList = Object.entries(needs).map(([name, job]) => {
    // The findings explain a failed gate; a gate that failed without them, or left no result, is
    // a failure of its own (a configuration error or a crash).
    let jobResult = job.result;
    if (name === "gate" && !result) jobResult = "failure";
    if (name === "gate" && findings.length > 0 && jobResult === "failure") jobResult = "explained";
    return { name, result: jobResult, url: runUrl };
  });
  const everyJobPassed = Object.values(needs).every((job) => job.result === "success") && result !== null;
  const report = renderReport({ findings, jobs: jobList }, standard, { root: resolve(prDir) });

  const ids = gh([
    "api", "--paginate", `repos/${repo}/issues/${pr}/comments`,
    "--jq", `.[] | select(.body | startswith("${REPORT_MARKER}")) | .id`
  ]).split(/\s+/).filter(Boolean);
  for (const id of ids) gh(["api", "-X", "DELETE", `repos/${repo}/issues/comments/${id}`]);

  const notices = noticesSection(result?.notices, standard);
  const comment = (body) => gh(["pr", "comment", String(pr), "--repo", repo, "--body-file", "-"], body + notices);
  if (report !== null) {
    comment(report);
    return "reported";
  }
  if (everyJobPassed && result.auto_merge === true) {
    const merge = ["pr", "merge", String(pr), "--repo", repo, "--squash"];
    if (headSha) merge.push("--match-head-commit", headSha);
    gh(merge);
    return "merged";
  }
  comment(waitingComment(everyJobPassed ? result.blocking_paths ?? [] : [], everyJobPassed));
  return "waiting";
}

// main's standard beside this file, the same one the gate judged the pull request by. A broken
// standard makes the gate fail; the comment must still be posted, so headings fall back to bare ids.
function standardBesideThis() {
  try {
    return loadStandard(join(dirname(fileURLToPath(import.meta.url)), "..", "standard"));
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(`a4e ci-result: ${err.message}; check headings show ids only`);
    return null;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      pr: { type: "string" },
      jobs: { type: "string" },
      "run-url": { type: "string" },
      "head-sha": { type: "string" },
      dir: { type: "string" },
      "pr-dir": { type: "string" }
    }
  });
  const outcome = runCiResult({
    pr: values.pr,
    jobs: values.jobs,
    runUrl: values["run-url"],
    headSha: values["head-sha"],
    repo: process.env.GITHUB_REPOSITORY,
    dir: values.dir,
    prDir: values["pr-dir"],
    standard: standardBesideThis()
  });
  console.log(`a4e ci-result: ${outcome}`);
}
