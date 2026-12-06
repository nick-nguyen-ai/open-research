#!/usr/bin/env node
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./a4e-checks.mjs";

const argv = process.argv.slice(2);
const here = dirname(fileURLToPath(import.meta.url));
const standardDir = join(here, "..", "standard");
const mergeRule = join(here, "auto-merge-paths.json");
const given = (flag) => argv.some((a) => a === flag || a.startsWith(`${flag}=`));
// The plugin's own standard, always; a missing one is a configuration error (exit 2).
if (!given("--standard")) argv.push("--standard", standardDir);
// The automatic-merge path rule beside this file; without it nothing merges automatically.
if (!given("--auto-merge-paths") && existsSync(mergeRule)) argv.push("--auto-merge-paths", mergeRule);

process.exitCode = await main(argv, { stdout: process.stdout, stderr: process.stderr });
