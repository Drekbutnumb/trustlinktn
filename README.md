# TrustLinkTN

Evidence-backed scam and abuse reporting for Tunisian online commerce. See `docs/project-context.md`.

## Requirements
[uv](https://docs.astral.sh/uv/) on Windows, and Docker Engine inside WSL2 Ubuntu for the services (Docker Desktop not needed).

Services (Postgres, Redis, storage) start automatically when the backend, worker or tests need them, and stop after 30 min unused. Manual control: `services-start.cmd` / `services-stop.cmd` /
`services-status.cmd`. Stop also shuts Ubuntu down, so its memory goes back to Windows.

Browser automation (store checks) needs Chromium + its system libraries once:
```bash
cd backend
uv run playwright install chromium
# Linux only (e.g. the backend/worker containers): sudo .venv/bin/playwright install-deps chromium
```

## Setup
```bash
cp .env.example .env        # then change every secret
services-start.cmd          # Postgres 18 + pgvector, Redis, SeaweedFS (S3) in Ubuntu
cd backend
uv sync
uv run alembic upgrade head
uv run fastapi dev app/main.py
```
Health: http://127.0.0.1:8000/health · API docs: http://127.0.0.1:8000/docs · Storage admin UI: http://127.0.0.1:23646 (user `admin`, `S3_ADMIN_PASSWORD`)

Background worker (evidence processing, outbox, scheduled jobs): `uv run arq app.workers.main.WorkerSettings`

Backend + worker in Docker instead: `docker compose --profile app up -d --build` (run migrations from the host as above).

## Checks
```bash
cd backend
uv run ruff format . && uv run ruff check .
uv run pytest                  # unit tests
uv run pytest -m integration   # DB/API tests, needs docker compose up (uses <db>_test)
```

## Become admin
```bash
cd backend
uv run python -m app.cli create-admin --phone "22 123 456"
```
Then sign in normally with that number. Admin endpoints: `/api/v1/admin/*` (stats, users, roles, settings, claim types, outcomes, evidence kinds, audit log, jobs).

## Try the API
Open http://127.0.0.1:8000/docs.
- Sign in: `POST /api/v1/auth/otp/request` → the code is printed in the server log (`[DEV SMS]`) → `POST /api/v1/auth/otp/verify` → use `access_token` with the **Authorize** button.
- Evidence: `POST /api/v1/evidence/uploads` → PUT the file to `upload_url` → `POST /api/v1/evidence/{id}/complete`.
- `POST /api/v1/claims`, `POST /api/v1/lookup/store` (public), `POST /api/v1/lookup/phone`.

## Internal identity API (dev)
Needs `INTERNAL_API_KEY` in `.env`, sent as header `X-Internal-Key`. Try it at http://127.0.0.1:8000/docs.

## New migration
```bash
cd backend
uv run alembic revision --autogenerate --rev-id 0002 -m "short description"
```
