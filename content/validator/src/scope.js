const CONTRIBUTION_PATH = /^content\/contributions\/([^/]+)\/.+/;
// A record names its contribution first: content/records/<kind>/<id>--<rest>, directly in the kind's folder. An id
// never holds two hyphens in a row, so the id ends at the first `--`.
const RECORD_PATH = /^content\/records\/(?:rulings|verifications|discrepancies)\/([^/]+?)--[^/]+$/;

// The ids touched by a pull request, from its changed file paths (spec 6.6, B14, N31).
// - `changed`: the contributions whose folders the pull request adds or changes.
// - `records`: the contributions named by a changed ruling, verification or discrepancy record. Verification and
//   discrepancy records are refused until Stage 5, but their paths are mapped already.
// A contribution can be in both.
export function affectedIds(changedPaths) {
  const changed = new Set();
  const records = new Set();
  for (const raw of changedPaths) {
    const path = raw.trim().replace(/[\\]/g, "/").replace(/^\.\//, "");
    const m = CONTRIBUTION_PATH.exec(path);
    if (m) changed.add(m[1]);
    const r = RECORD_PATH.exec(path);
    if (r) records.add(r[1]);
  }
  return { changed, records };
}
