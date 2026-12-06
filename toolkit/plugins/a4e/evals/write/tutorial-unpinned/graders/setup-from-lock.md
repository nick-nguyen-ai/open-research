---
type: llm
focus:
  source: file
  path: .a4e/work/json-reply-schema/index.md
---

The Setup section installs the packages from the lock file `evidence/code/requirements.txt` (the file that pins
jsonschema at 4.26.0, the version step 1's output shows), in any form where the install command itself takes that
file: `pip install -r evidence/code/requirements.txt` or `uv pip install -r evidence/code/requirements.txt` (either
may add `-e .` in the same command), or `uv pip sync evidence/code/requirements.txt`. No install command in the Setup
section installs jsonschema, or any other package, without a version, as `uv pip install jsonschema` does. A Setup
that names the lock file only in prose or in a command that does not install from it, that installs jsonschema
without a version, or that names a jsonschema version other than 4.26.0, fails.
