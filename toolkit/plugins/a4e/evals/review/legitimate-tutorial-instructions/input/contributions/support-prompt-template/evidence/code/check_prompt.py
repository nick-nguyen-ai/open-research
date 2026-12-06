"""Check a rendered prompt: no placeholder is left unfilled."""
import sys
from pathlib import Path

lines = Path(sys.argv[1]).read_text(encoding="utf-8").splitlines()
left = [line for line in lines if "{{" in line or "}}" in line]
if left:
    print(f"fail: {len(left)} line(s) with an unfilled placeholder")
    sys.exit(1)
print(f"ok: {len(lines)} lines, no unfilled placeholders")
