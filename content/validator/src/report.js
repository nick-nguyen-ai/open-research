import { isAbsolute, relative, sep } from "node:path";

// The first line of every comment CI posts, so the next run can find and replace it.
export const REPORT_MARKER = "<!-- a4e-ci-report -->";

// The local command that reproduces each CI job's failure.
const JOB_FIXES = {
  gate: "run `npm run validate` locally",
  "pr-tests": "run `npm test` locally",
  "site-build": "run `npm run site:build` locally",
  "link-check": "run `node site/scripts/check-links.mjs site/dist` locally",
  "secrets-scan": "run gitleaks locally"
};
const JOB_WHAT = { failure: "the job failed", cancelled: "the job was cancelled" };

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const byId = (a, b) => a.localeCompare(b, "en", { numeric: true });

function checkText(standard, id) {
  if (!standard) return null;
  const checks = [...(standard.common ?? []), ...Object.values(standard.types ?? {}).flatMap((t) => t.checks ?? [])];
  return checks.find((c) => c.id === id)?.text ?? null;
}

// Shows a path relative to `root` (the repository the content sits in) when it lies inside it.
function displayPath(file, root) {
  if (!root || !isAbsolute(file)) return file;
  const rel = relative(root, file);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return file;
  return rel.split(sep).join("/");
}

function section(heading, items) {
  const lines = [`#### ${heading}`, ""];
  for (const { what, where, fix } of items) lines.push(`- **What:** ${what}`, `- **Where:** ${where}`, `- **Fix:** ${fix}`, "");
  return lines;
}

// Renders the comment CI posts on a pull request, or null when there are no findings and no job
// failed. `jobs` is [{ name, result, url }] with GitHub's job results; a skipped job is not a failure
// (it only follows another job's failure). `standard` supplies each check's text, or is null.
// `options.root` makes finding paths relative to the repository they were found in.
export function renderReport({ findings = [], jobs = [] }, standard, { root } = {}) {
  const failedJobs = jobs.filter((j) => j.result in JOB_WHAT);
  if (findings.length === 0 && failedJobs.length === 0) return null;

  const groups = new Map();
  for (const f of findings) {
    const key = f.check ? `check:${f.check}` : `rule:${f.rule}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }
  const checkIds = [...groups.keys()].filter((k) => k.startsWith("check:")).map((k) => k.slice(6)).sort(byId);
  const rules = [...groups.keys()].filter((k) => k.startsWith("rule:")).map((k) => k.slice(5)).sort(byId);

  const asItem = (f) => ({
    what: f.message,
    where: `\`${displayPath(f.file, root)}\`${f.line ? ` line ${f.line}` : ""}`,
    fix: f.fix
  });
  const problems = findings.length + failedJobs.length;
  const sections = checkIds.length + rules.length + failedJobs.length;

  const lines = [
    REPORT_MARKER,
    "### A4E checks failed: merge blocked",
    "",
    `${plural(problems, "problem")} in ${plural(sections, "check")}. Fix them and push; this comment is replaced.`,
    ""
  ];
  for (const id of checkIds) {
    const text = checkText(standard, id);
    lines.push(...section(text ? `${id}: ${text}` : id, groups.get(`check:${id}`).map(asItem)));
  }
  for (const rule of rules) lines.push(...section(rule, groups.get(`rule:${rule}`).map(asItem)));
  for (const job of failedJobs) {
    const fix = JOB_FIXES[job.name] ?? "re-run the job and read its log";
    lines.push(...section(job.name, [{ what: JOB_WHAT[job.result], where: job.url, fix }]));
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

// One glob to a regular expression: `*` is any text within one path segment, a `**` segment is any
// number of segments (one or more when it ends the pattern, so `dir/**` means "inside dir").
function globToRegExp(glob) {
  const parts = glob.split("/");
  const body = parts.map((part, i) => {
    const last = i === parts.length - 1;
    if (part === "**") return last ? "[^/]+(?:/[^/]+)*" : "(?:[^/]+/)*";
    const seg = part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*");
    return last ? seg : `${seg}/`;
  });
  return new RegExp(`^${body.join("")}$`);
}

// The automatic-merge path rule. A pull request merges automatically only when it changes at least
// one path, every changed path matches `allow` or `also_allow`, and none matches `deny`. With no
// rule nothing merges. Returns { auto_merge, blocking_paths } with the paths that prevent it.
export function autoMerge(changedPaths, rule) {
  const paths = changedPaths ?? [];
  const compile = (list) => (rule?.[list] ?? []).map(globToRegExp);
  const allow = [...compile("allow"), ...compile("also_allow")];
  const deny = compile("deny");
  const mergeable = (p) => allow.some((re) => re.test(p)) && !deny.some((re) => re.test(p));
  const blocking_paths = paths.filter((p) => !mergeable(p));
  return { auto_merge: paths.length > 0 && blocking_paths.length === 0, blocking_paths };
}
