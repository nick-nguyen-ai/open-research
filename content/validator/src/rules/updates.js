import { fingerprint, FingerprintError } from "../fingerprint.js";
import { activeRulings, rulingName } from "../rulings.js";
import { getValidator } from "../schemas.js";

// Updates and lifecycle (spec 5.6, 6.6 step 2, 6.8, 9.10; O4, M31, M38, N59). It compares a pull request's
// frontmatter with main's, so it runs only with a scope and a base, which only CI gives (`--changed-files` with
// `--base-root`). With `ctx.scope` null (a push to main, `npm run validate`), with a lone contribution folder
// (`a4e check`, `review prepare`, `submit`) or with no `ctx.baseContent`, there is nothing to compare and it reports
// nothing. It is a publication rule: the runner gives it only the contributions in `scope.changed`.
// For each changed contribution that is on main:
// - A changed `type`, or a changed set of author handles (compared without case, as GitHub logins are; order, names
//   and teams do not count), needs an editor's update ruling for that item: one the ruling schema accepts, active
//   (`activeRulings`), naming the contribution, with `trigger: update`, `item: type` or `item: authors`, and the
//   contribution's current fingerprint. The change is authorised when there is such a ruling and every one says
//   `decision: pass` (N59); a fail ruling blocks it until a later ruling supersedes it.
// - A contribution that is `superseded` on main cannot return to `published` (M38).
// For each changed contribution, on main or new, `lifecycle: superseded` needs `superseded_by` naming another
// contribution in the pull request's tree (its absence is the schema rule's finding).
// What it does NOT check again: that the ruling's scorecard is in the contribution with the same fingerprint, role and
// round, and that its editor is listed on its date and is not an author. Those are the invariant records rule's
// findings, which fail the same gate. Findings carry `rule: "updates"` and no `check`.
export const CHECKS = [];
export const KIND = "publication";

const RULE = "updates";
const finding = (file, message, fix) => ({ file, rule: RULE, message, fix });

const handles = (fm) => (Array.isArray(fm?.authors) ? fm.authors.map((a) => a?.handle).filter((h) => typeof h === "string").map((h) => h.toLowerCase()) : null);

// What changed in one item between main and the pull request, as text, or null when it did not change (or the
// frontmatter is too broken to compare; the schema rule reports that).
function typeChange(was, now) {
  if (typeof was?.type !== "string" || typeof now?.type !== "string" || was.type === now.type) return null;
  return `its type changed from ${was.type} on main to ${now.type}`;
}
function authorsChange(was, now) {
  const before = handles(was);
  const after = handles(now);
  if (!before || !after) return null;
  const added = [...new Set(after)].filter((h) => !before.includes(h));
  const removed = [...new Set(before)].filter((h) => !after.includes(h));
  if (!added.length && !removed.length) return null;
  const parts = [];
  if (added.length) parts.push(`adds ${added.join(", ")}`);
  if (removed.length) parts.push(`removes ${removed.join(", ")}`);
  return `its author list changed from main: it ${parts.join(" and ")}`;
}

// How to ask for the ruling. The ruling must come from an editor who is not an author (the records rule checks it).
function askEditor(c, item, supersedes) {
  return `ask an editor who is not an author of the contribution for an update ruling: a file content/records/rulings/${c.dirName}--<seq>.yaml with trigger: update, item: ${item}, decision: pass${supersedes ? ` and supersedes: ${supersedes}` : ""}, bound to the new version's latest scorecard (scorecard, fingerprint, role and round copied from it)`;
}

// The finding for one changed item, or null when an update ruling authorises it.
function authorise(content, c, item, change, current) {
  const validate = getValidator("ruling");
  const all = activeRulings((content.rulings ?? []).filter((r) => validate(r.data)))
    .filter((r) => r.data.contribution === c.dirName && r.data.trigger === "update" && r.data.item === item);
  const bound = all.filter((r) => r.data.fingerprint === current);
  const failed = bound.filter((r) => r.data.decision !== "pass");
  if (bound.length && !failed.length) return null;
  const at = `the contribution "${c.dirName}" is an update: ${change}`;
  if (failed.length) {
    return finding(c.file, `${at}, and the update ruling ${failed.map(rulingName).join(", ")} on item ${item} has decision fail`,
      `revert the change: an editor's fail ruling stands until a later ruling names it in supersedes. If there are new grounds, ${askEditor(c, item, rulingName(failed[0]))}`);
  }
  const older = all.length ? ` (the update ruling ${all.map(rulingName).join(", ")} is for another version: its fingerprint is not the contribution's current one)` : "";
  return finding(c.file, `${at}, and there is no active update ruling on item ${item} for its current content${older}`, `${askEditor(c, item)}; or revert the change`);
}

function updates(content, c, was, findings) {
  const now = c.frontmatter;
  const changes = [["type", typeChange(was, now)], ["authors", authorsChange(was, now)]].filter(([, change]) => change);
  if (!changes.length) return;
  let current;
  try {
    current = fingerprint(c.dir);
  } catch (err) {
    if (!(err instanceof FingerprintError)) throw err;
    for (const [item, change] of changes) {
      findings.push(finding(c.file, `the contribution "${c.dirName}" is an update (${change}), but its fingerprint, which an update ruling on item ${item} must name, cannot be computed: ${err.message}`, "remove the file the message names, then review again and ask an editor for the update ruling"));
    }
    return;
  }
  for (const [item, change] of changes) {
    const f = authorise(content, c, item, change, current);
    if (f) findings.push(f);
  }
}

function lifecycle(c, was, existing, findings) {
  const now = c.frontmatter;
  if (now?.lifecycle === "superseded" && typeof now.superseded_by === "string") {
    if (now.superseded_by === c.dirName) {
      findings.push(finding(c.file, `the contribution "${c.dirName}" is superseded_by itself`, "set superseded_by to the id of the existing contribution that replaces this one, which is another contribution"));
    } else if (!existing.has(now.superseded_by)) {
      findings.push(finding(c.file, `the contribution "${c.dirName}" is superseded_by "${now.superseded_by}", but there is no contribution with that id`, "set superseded_by to the id of an existing contribution, the folder name under content/contributions/ of the contribution that replaces this one"));
    }
  }
  if (was?.lifecycle === "superseded" && now?.lifecycle === "published") {
    findings.push(finding(c.file, `the contribution "${c.dirName}" is superseded on main and this pull request sets it back to published`,
      `this is not allowed: a superseded contribution stays superseded; restore lifecycle: superseded and superseded_by from main${typeof was.superseded_by === "string" ? ` (${was.superseded_by})` : ""}, and put new work in the contribution that replaces it`));
  }
}

export function check(content, ctx) {
  const findings = [];
  const scope = ctx?.scope;
  if (!scope || ctx.contributionDir || !ctx.baseContent || content.partial) return findings;
  if (!(scope.changed instanceof Set) || !(scope.records instanceof Set)) {
    throw new Error("the updates rule needs ctx.scope to be null or { changed: Set, records: Set }");
  }
  const existing = new Set((ctx.allContributions ?? content.contributions).map((c) => c.dirName));
  const base = new Map(ctx.baseContent.contributions.map((c) => [c.dirName, c]));
  for (const c of content.contributions) {
    if (!scope.changed.has(c.dirName)) continue;
    const was = base.get(c.dirName)?.frontmatter;
    lifecycle(c, was, existing, findings);
    if (was) updates(content, c, was, findings);
  }
  return findings;
}
