"""Write docs/design/openapi.json from the FastAPI app and list what changed.

Run from backend/: `TRUSTLINK_AUTOSTART=0 PYTHONPATH=. uv run python scripts/export_openapi.py`,
then in frontend/: `pnpm gen:api` (regenerates src/lib/api/schema.d.ts).
"""

import json
from pathlib import Path

from app.main import app

new = app.openapi()
path = Path("../docs/design/openapi.json")
old = json.loads(path.read_text(encoding="utf-8"))
added = sorted(set(new["paths"]) - set(old["paths"]))
removed = sorted(set(old["paths"]) - set(new["paths"]))
print("paths before", len(old["paths"]), "after", len(new["paths"]))
print("added", added)
print("removed", removed)
path.write_text(json.dumps(new, ensure_ascii=False, indent=1), encoding="utf-8")
