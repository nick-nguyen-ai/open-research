#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { main } from "../src/cli.js";

// The repository's own plugin standard, unless --standard names another.
const standardDir = fileURLToPath(new URL("../../../toolkit/plugins/a4e/standard", import.meta.url));
const argv = process.argv.slice(2);
if (!argv.some((a) => a === "--standard" || a.startsWith("--standard="))) argv.unshift("--standard", standardDir);

process.exitCode = await main(argv, { stdout: process.stdout, stderr: process.stderr });
