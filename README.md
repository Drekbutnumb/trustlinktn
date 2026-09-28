# TrustLinkTN

Evidence-backed scam and abuse reporting for Tunisian online commerce. See `docs/project-context.md`.

## Requirements
Docker Desktop, [uv](https://docs.astral.sh/uv/).

## Setup
```bash
cp .env.example .env        # then change every secret
docker compose up -d        # Postgres 18 + pgvector, Redis, SeaweedFS (S3)
cd backend
uv sync
uv run alembic upgrade head
uv run fastapi dev app/main.py
```
Health: http://127.0.0.1:8000/health · API docs: http://127.0.0.1:8000/docs · Storage admin UI: http://127.0.0.1:23646 (user `admin`, `S3_ADMIN_PASSWORD`)

Backend in Docker instead: `docker compose --profile app up -d --build` (run migrations from the host as above).

## Checks
```bash
cd backend
uv run ruff format . && uv run ruff check .
uv run pytest                  # unit tests
uv run pytest -m integration   # DB/API tests, needs docker compose up (uses <db>_test)
```

## Internal identity API (dev)
Needs `INTERNAL_API_KEY` in `.env`, sent as header `X-Internal-Key`. Try it at http://127.0.0.1:8000/docs.

## New migration
```bash
cd backend
uv run alembic revision --autogenerate --rev-id 0002 -m "short description"
```
