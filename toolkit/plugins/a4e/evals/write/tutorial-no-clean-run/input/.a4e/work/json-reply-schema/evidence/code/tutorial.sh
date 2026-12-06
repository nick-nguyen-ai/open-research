#!/usr/bin/env bash
# The whole tutorial, top to bottom, run from a fresh folder that holds evidence/code/.
set -euo pipefail

# Setup
uv venv .venv --python 3.12
uv pip install -r evidence/code/requirements.txt
. .venv/bin/activate

mkdir -p out

# Step 1: print the Python and jsonschema versions
python -c "import platform; from importlib.metadata import version; print('Python', platform.python_version()); print('jsonschema', version('jsonschema'))" > out/step-1.txt

# Step 2: check a reply that breaks the schema
python evidence/code/check_reply.py evidence/code/reply.schema.json evidence/code/bad-reply.json > out/step-2.txt

# Verify: check a reply that matches the schema
python evidence/code/check_reply.py evidence/code/reply.schema.json evidence/code/good-reply.json > out/verify.txt
