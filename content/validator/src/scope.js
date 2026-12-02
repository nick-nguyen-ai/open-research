const CONTRIBUTION_PATH = /^content\/contributions\/([^/]+)\/.+/;

// The ids touched by a pull request, from its changed file paths.
// `records` stays empty until verification and run records are scoped (Task 51).
export function affectedIds(changedPaths) {
  const changed = new Set();
  for (const raw of changedPaths) {
    const path = raw.trim().replace(/[\\]/g, "/").replace(/^\.\//, "");
    const m = CONTRIBUTION_PATH.exec(path);
    if (m) changed.add(m[1]);
  }
  return { changed, records: new Set() };
}
