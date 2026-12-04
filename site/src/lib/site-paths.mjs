// Where the site reads its content and writes what it derives from it. Both are set by environment
// variables so a build can run on another content root (a test fixture, a deployment's own content)
// without touching the repository's files. A relative value is resolved against the repository root,
// never against the working folder, so `A4E_CONTENT_ROOT=site/test/fixtures/note-v1` means the same
// thing from the repository root, from site/ and inside Astro.
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

const fromEnv = (env, name, fallback) => {
  const value = typeof env[name] === "string" ? env[name].trim() : "";
  if (!value) return resolve(REPO_ROOT, fallback);
  return isAbsolute(value) ? resolve(value) : resolve(REPO_ROOT, value);
};

// The content root: the folder holding contributions/, benchmarks/ and watchlist/. Default content/.
export const contentRoot = (env = process.env) => fromEnv(env, "A4E_CONTENT_ROOT", "content");

// The folder the derive and digest scripts write to and the pages import from. Default site/src/data.
export const siteDataDir = (env = process.env) => fromEnv(env, "A4E_SITE_DATA", "site/src/data");
