#!/usr/bin/env bash
# The whole tutorial, top to bottom, run from a fresh folder that holds evidence/code/.
set -euo pipefail

# Setup: a fresh environment, installed from the lock file
python -m venv .venv
. .venv/Scripts/activate
pip install --quiet -r evidence/code/requirements.txt

mkdir -p out

# Step 1: start from an empty build folder
rm -rf build/
mkdir build

# Step 2: render the system prompt from its template
python evidence/code/render.py evidence/code/support-prompt.txt evidence/code/settings.json build/system-prompt.txt > out/step-2.txt

# Verify: check that no placeholder is left
python evidence/code/check_prompt.py build/system-prompt.txt > out/verify.txt
