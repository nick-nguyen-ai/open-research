#!/usr/bin/env node
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./a4e-checks.mjs";

const argv = process.argv.slice(2);
const here = dirname(fileURLToPath(import.meta.url));
const standardDir = join(here, "..", "standard");
const mergeRule = join(here, "auto-merge-paths.json");
// The standard ships with the plugin from a later task; pass it only once it exists.
if (!argv.includes("--standard") && existsSync(standardDir)) argv.push("--standard", standardDir);
// The automatic-merge path rule beside this file; without it nothing merges automatically.
if (!argv.includes("--auto-merge-paths") && existsSync(mergeRule)) argv.push("--auto-merge-paths", mergeRule);

process.exitCode = await main(argv, { stdout: process.stdout, stderr: process.stderr });
