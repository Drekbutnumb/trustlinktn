"""Checks docs/build-map.md: every `METHOD /path` it names must exist in the live API (or in
docs/design/openapi.json with --saved), and every gap id it uses must be defined in its gap tables."""

import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
text = (ROOT / "docs/build-map.md").read_text(encoding="utf-8")
if "--saved" in sys.argv:
    spec = json.loads((ROOT / "docs/design/openapi.json").read_text(encoding="utf-8"))
else:
    sys.path.insert(0, str(ROOT / "backend"))
    import os

    os.environ.setdefault("TRUSTLINK_AUTOSTART", "0")
    from app.main import app  # noqa: E402

    spec = app.openapi()
ops = {(m.upper(), p) for p, o in spec["paths"].items() for m in o}
named = set(re.findall(r"`(GET|POST|PUT|PATCH|DELETE) (/[^`\s]*)`", text))
bad = []
for m, p in sorted(named):
    full = p if p.startswith("/health") else "/api/v1" + p
    if (m, full) not in ops:
        bad.append(f"{m} {p}")
# short forms like `.../accept` are allowed only right after a full path
defined = set(re.findall(r"^\| ([A-Z]{3}-\d+) \|", text, re.M))
used = set(re.findall(r"\b([A-Z]{3}-\d+)\b", text))
ranges = re.findall(r"\b([A-Z]{3})-(\d+)…(\d+)\b", text)
for pre, a, b in ranges:
    for i in range(int(a), int(b) + 1):
        used.add(f"{pre}-{i}")
undef = sorted(u for u in used - defined if not u.startswith(("SEE", "API")))
print(f"endpoints named: {len(named)}, missing in the API: {len(bad)}")
for b in bad:
    print("  MISSING", b)
print(f"gap ids defined: {len(defined)}, used but not defined: {len(undef)}")
for u in undef:
    print("  UNDEFINED", u)
sys.exit(1 if bad or undef else 0)
