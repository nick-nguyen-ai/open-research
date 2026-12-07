import { basename } from "node:path";
import { getValidator } from "./schemas.js";

// Editor rulings (spec 5.6, N20, N56, N57) and editor membership (B15).
//
// A Ruling here is one entry of `loadContent(root).rulings`: `{ file, seq, data }`, where `file` is the
// absolute path of `records/rulings/<contribution>--<seq>.yaml`, `seq` the number in its name (null when
// the name has none) and `data` the parsed YAML. Every function tolerates a ruling whose data is not
// valid, so callers may pass the loaded list as it is; only the records rule decides what is valid.

const EXTENSION = /\.ya?ml$/;

// The name another ruling's `supersedes` uses: the file name without its extension, `<contribution>--<seq>`.
export function rulingName(ruling) {
  return basename(String(ruling?.file ?? "")).replace(EXTENSION, "");
}

// The contribution-level form (misconduct) names no scorecard, fingerprint, role or round.
export function isContributionLevel(ruling) {
  return ruling?.data?.trigger === "misconduct";
}

// One active ruling per binding (N56): a bound ruling's contribution, scorecard file and item; a
// contribution-level ruling's contribution.
export function bindingKey(ruling) {
  const d = ruling?.data ?? {};
  if (isContributionLevel(ruling)) return `${d.contribution}|contribution`;
  return `${d.contribution}|${d.scorecard}|${d.item}`;
}

// The unit for editing stars (N57): a contribution, a fingerprint and an item, so rulings on the author
// round and the independent round of one version are one case. A contribution-level ruling has no
// fingerprint; its case is the contribution.
export function caseKey(ruling) {
  const d = ruling?.data ?? {};
  if (isContributionLevel(ruling)) return `${d.contribution}|contribution`;
  return `${d.contribution}|${d.fingerprint}|${d.item}`;
}

// Drops every ruling that another ruling names in `supersedes`. A ruling naming itself does not drop
// itself. Run it after the records rule has rejected bad chains: on a cycle it drops every member.
export function activeRulings(rulings) {
  const superseded = new Set();
  for (const r of rulings ?? []) {
    const target = r?.data?.supersedes;
    if (typeof target === "string" && target !== rulingName(r)) superseded.add(target);
  }
  return (rulings ?? []).filter((r) => !superseded.has(rulingName(r)));
}

// The rulings that can have an effect: those the ruling schema accepts, then `activeRulings` over them. Any other
// ruling has no effect; the records rule reports it.
export function validActiveRulings(rulings) {
  const validate = getValidator("ruling");
  return activeRulings((rulings ?? []).filter((r) => validate(r?.data)));
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// The editors-file entry for `handle` whose membership covers `date` (both ends inclusive: `since` is
// the first day, `until` the last), or null. A handle may have several entries, one per membership.
// Handles are compared without case, as GitHub logins are.
export function editorOn(editors, handle, date) {
  if (!Array.isArray(editors) || typeof handle !== "string" || typeof date !== "string" || !DATE.test(date)) return null;
  const wanted = handle.toLowerCase();
  for (const e of editors) {
    if (typeof e?.handle !== "string" || e.handle.toLowerCase() !== wanted || typeof e.since !== "string") continue;
    if (date < e.since) continue;
    if (e.until !== undefined && e.until !== null && !(typeof e.until === "string" && date <= e.until)) continue;
    return e;
  }
  return null;
}

export function editorValidOn(editors, handle, date) {
  return editorOn(editors, handle, date) !== null;
}
