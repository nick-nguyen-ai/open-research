# Notes for the JSON Schema tutorial

Setup: a fresh `.venv` made with uv, then the pinned packages from `evidence/code/requirements.txt`.

Step 1: print the Python and jsonschema versions.

Step 2: check the broken reply.

    python evidence/code/check_reply.py evidence/code/reply.schema.json evidence/code/bad-reply.json

It prints:

    evidence/code/bad-reply.json: /total: '120.50' is not of type 'number'

Verify: check the good reply; it prints the file name and "valid".
