#!/usr/bin/env bash
# The whole tutorial "Publish your first Note with the a4e plugin", top to bottom.
# Run it with bash from a new, empty folder inside your clone of the platform repository,
# with this tutorial's files under evidence/code/ in that folder.
set -euo pipefail

# Setup: a fresh environment in this folder, so nothing reaches your own Claude Code or a4e settings
export HOME="$PWD/home"
export A4E_HOME="$HOME"
export CLAUDE_CONFIG_DIR="$HOME/.claude"
mkdir -p "$CLAUDE_CONFIG_DIR" out
CLONE="$(git rev-parse --show-toplevel)"

# Step 1: Add your clone's toolkit as a plugin marketplace
claude plugin marketplace add "$CLONE/toolkit" > out/step-1.txt

# Step 2: Install the a4e plugin
claude plugin install a4e@a4e > out/step-2.txt

# Step 3: Name the a4e command the plugin installed
A4E_CLI=("$CLAUDE_CONFIG_DIR"/plugins/cache/a4e/a4e/*/bin/a4e.mjs)
test "${#A4E_CLI[@]}" -eq 1 -a -f "${A4E_CLI[0]}"
a4e() { node "${A4E_CLI[0]}" "$@"; }

# Step 4: Tell a4e where your clone of the platform repository is
a4e config set platform "$CLONE" > out/step-4.txt

# Step 5: Make a small project folder
mkdir my-project

# Step 6: Create a Note work folder in the project folder
a4e work init my-project --id json-stringify-drops-undefined --type note > out/step-6.txt

# Step 7: Put the sample Note's draft files in the work folder
cp evidence/code/sample/index.md my-project/.a4e/work/json-stringify-drops-undefined/
cp evidence/code/sample/evidence/claims.yaml my-project/.a4e/work/json-stringify-drops-undefined/evidence/

# Step 8: Run the sample script, saving what it prints in the project folder
node evidence/code/sample/stringify-undefined.mjs > my-project/stringify-undefined.txt

# Step 9: Record the run, with the script and what it printed
a4e record --work-dir my-project/.a4e/work/json-stringify-drops-undefined --id other-01 --from evidence/code/sample/run-input.yaml --output evidence/code/sample/stringify-undefined.mjs --output my-project/stringify-undefined.txt > out/step-9.txt

# Step 10: Fingerprint the work folder
a4e fingerprint my-project/.a4e/work/json-stringify-drops-undefined > out/step-10.txt

# Verify: the work folder passes every script check
a4e check my-project/.a4e/work/json-stringify-drops-undefined --json > out/verify.txt
