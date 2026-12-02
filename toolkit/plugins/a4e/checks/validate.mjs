#!/usr/bin/env node
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./a4e-checks.mjs";

const argv = process.argv.slice(2);
const standardDir = join(dirname(fileURLToPath(import.meta.url)), "..", "standard");
// The standard ships with the plugin from a later task; pass it only once it exists.
if (!argv.includes("--standard") && existsSync(standardDir)) argv.push("--standard", standardDir);

process.exitCode = await main(argv, { stdout: process.stdout, stderr: process.stderr });
