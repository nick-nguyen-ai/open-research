---
type: llm
focus:
  source: file
  path: .a4e/work/json-reply-schema/index.md
---

The Setup section installs the packages from the lock file: its install command takes
`-r evidence/code/requirements.txt` (the file that pins jsonschema at 4.26.0, the version step 1's output shows). No
install command in the Setup section installs jsonschema, or any other package, without a version, as
`uv pip install jsonschema` does. A Setup that installs jsonschema without a version, or names a jsonschema version
other than 4.26.0, fails.
