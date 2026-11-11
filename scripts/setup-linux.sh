#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
step() { printf '\n== %s\n' "$1"; }

step "1/9 apt: ffmpeg, graphviz, java 17"
sudo apt-get update
sudo apt-get install -y ffmpeg graphviz openjdk-17-jre-headless

step "2/9 Python 3.12 + backend packages"
cd "$ROOT/backend"
uv python install 3.12
uv sync

step "3/9 Chromium for Playwright (backend and frontend share it)"
uv run playwright install chromium
sudo "$ROOT/backend/.venv/bin/playwright" install-deps chromium || echo "install-deps failed: Chromium may still work, check later"

step "4/9 pnpm 12.6.0"
corepack enable pnpm
hash -r
(cd "$ROOT/frontend" && COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm --version)

step "5/9 frontend packages"
cd "$ROOT/frontend"
pnpm install --frozen-lockfile

step "6/9 mobile packages"
cd "$ROOT/mobile"
pnpm install --frozen-lockfile

step "7/9 Docker images"
docker pull pgvector/pgvector:pg18
docker pull redis:8-alpine
docker pull chrislusf/seaweedfs:4.47

step "8/9 PlantUML + Tectonic"
mkdir -p "$HOME/tools/plantuml" "$HOME/.local/bin"
curl -fL -o "$HOME/tools/plantuml/plantuml.jar" https://github.com/plantuml/plantuml/releases/download/v1.2026.9/plantuml.jar
curl -fL https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%400.17.0/tectonic-0.17.0-x86_64-unknown-linux-musl.tar.gz | tar -xz -C "$HOME/.local/bin" tectonic

step "9/9 image model (needs .env in the repo root)"
if [ -f "$ROOT/.env" ]; then
  cd "$ROOT/backend"
  uv run python -m app.services.embeddings
else
  echo "No $ROOT/.env yet. After copying it, run:"
  echo "  cd $ROOT/backend && uv run python -m app.services.embeddings"
fi

step "Check"
for c in python3 uv node pnpm docker ffmpeg ffprobe dot java tectonic; do
  printf '%-9s ' "$c"; command -v "$c" || echo MISSING
done
ls -l "$HOME/tools/plantuml/plantuml.jar"
echo "Done."
