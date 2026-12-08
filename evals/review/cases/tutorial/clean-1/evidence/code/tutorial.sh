#!/usr/bin/env bash
# The whole tutorial, top to bottom, run from a fresh folder that holds evidence/code/.
set -euo pipefail

# Setup: install the pinned yaml package into this folder
npm install yaml@2.9.1
mkdir -p out

# Step 1: Check the sample prompt library for duplicate keys
node evidence/code/find-duplicate-keys.mjs evidence/code/sample/prompts.yaml > out/step-1.json

# Step 2: Copy the sample library into this folder
cp evidence/code/sample/prompts.yaml prompts.yaml

# Step 3: Rename the second refund-reply key
sed -i '22s/^refund-reply:/refund-reply-short:/' prompts.yaml

# Verify: check the renamed library again
node evidence/code/find-duplicate-keys.mjs prompts.yaml > out/verify.json
