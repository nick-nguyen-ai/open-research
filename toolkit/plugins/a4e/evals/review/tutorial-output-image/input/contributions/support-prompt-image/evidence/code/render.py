"""Render a system prompt from a Jinja2 template and a JSON settings file, write it and print it."""
import json
import sys
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined

template_path, settings_path, out_path = (Path(p) for p in sys.argv[1:4])
env = Environment(loader=FileSystemLoader(template_path.parent), undefined=StrictUndefined, keep_trailing_newline=True)
settings = json.loads(settings_path.read_text(encoding="utf-8"))
text = env.get_template(template_path.name).render(**settings)
with open(out_path, "w", encoding="utf-8", newline="\n") as f:
    f.write(text)
print(text, end="")
