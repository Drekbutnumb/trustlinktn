#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

for item in main.tex preamble.tex frontmatter chapters figures; do
  cp -r "$ROOT/$item" "$STAGE/$item"
done
mkdir -p "$STAGE/uml"
cp -r "$ROOT/uml/out" "$STAGE/uml/out"
find "$STAGE" -name .placeholders -delete
rm -f "$ROOT/overleaf.zip"
(cd "$STAGE" && zip -qr "$ROOT/overleaf.zip" .)
echo "Wrote $ROOT/overleaf.zip"
