The commands the control panel runs, so a person or an AI can run them by hand. Linux laptop paths. Run from the repo root unless a `cd` is shown. Never print `.env` values.

## Run everything

```bash
scripts/services.sh start          # Postgres, Redis, SeaweedFS (Docker) + idle watcher
cd backend && uv run alembic upgrade head
cd backend && uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --timeout-keep-alive 75   # API
cd backend && uv run arq app.workers.main.WorkerSettings                                       # worker (no hot reload: restart after backend changes)
cd frontend && pnpm build && pnpm start                                                        # website :3000 (production build)
cd frontend && pnpm dev                                                                        # website :3000 (dev, hot reload)
cd mobile && pnpm start                                                                        # Expo / Metro :8081
```

All at once, each in its own log: `scripts/demo.sh start`. Status: `scripts/services.sh status`. Stop: `scripts/services.sh stop`.

Health: http://127.0.0.1:8000/health · API docs: http://127.0.0.1:8000/docs · website: http://127.0.0.1:3000 (use 127.0.0.1, not localhost).

## Demo data

```bash
cd backend && uv run python -m app.demo.seed --yes-wipe   # wipe and build the demo world
scripts/demo.sh snapshot                                  # save it (data/demo-snapshot.dump)
scripts/demo.sh restore                                   # put it back (Redis cleared too)
```

Sign in as a demo persona without a code: `POST /api/v1/dev/login-as {"key": "buyer_amira"}` (needs `APP_ENV=dev` and `DEMO_TOOLS=true`). Codes and messages the app sent: `GET /api/v1/dev/inbox`. Personas: `glossary.md`.

## Run the tests

```bash
cd backend && uv run ruff format . && uv run ruff check .
cd backend && uv run pytest                                # unit tests
```

Integration lanes (inside a memory cap; read the real exit code, not the last line):

```bash
cd backend
CAP=$(( $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) - 700 ))M
RUN="systemd-run --user --scope -q -p MemoryMax=$CAP -p MemorySwapMax=4G"
$RUN uv run pytest -m "integration and not ml and not browser and not video and not budget" -n 10; echo "exit $?"
$RUN uv run pytest -m "integration and ml" -n 2; echo "exit $?"
$RUN uv run pytest -m "integration and (browser or video or budget)" -n 2; echo "exit $?"
```

Website and phone app: `cd frontend && pnpm check` (typecheck + lint + unit), `cd frontend && pnpm e2e` (Playwright, needs the backend and the seed), `cd mobile && pnpm check`.

A test that fails only because of the fake AI models gets `@pytest.mark.ml`.

## Add a migration

```bash
cd backend && uv run alembic revision --autogenerate --rev-id 0070 -m "short description"
cd backend && uv run alembic upgrade head
cd backend && uv run alembic downgrade -1 && uv run alembic upgrade head   # prove the downgrade works
```

Use the next free number (see `map-database.md` 'Migrations'). Lists the user may change are lookup tables or `settings` rows, never DB enums. Never edit an applied migration.

## Change a word

1. Edit `frontend/messages/fr.json`, `ar.json`, `en.json` (same key in all three; French is the default).
2. Phone app: `cd mobile && pnpm sync` copies words, tokens and helpers from the website.
3. `cd frontend && pnpm check`.

Words never label people ("scammer", "fraud", "guilty"): facts only.

## Regenerate the API types

```bash
cd backend && PYTHONPATH=. uv run python scripts/export_openapi.py     # writes docs/design/openapi.json
cd frontend && pnpm gen:api
cd mobile && pnpm gen:api
```

Then rebuild the atlas (`python3 tools/atlas/build.py`).

## After pulling new code

```bash
cd backend && uv sync && uv run alembic upgrade head
cd frontend && pnpm install
cd mobile && pnpm install
```

Then restart the API and the worker, and rebuild the website.

## Build the report

```bash
docs/report/build.sh                 # all (UML + PDF)
docs/report/build.sh --only-pdf
docs/report/tools/build-chapter.sh NAME --uml
```

## Start the phone app

```bash
cd mobile && pnpm start              # then open in Expo Go (QR code)
adb reverse tcp:8000 tcp:8000 && adb reverse tcp:3000 tcp:3000 && adb reverse tcp:8333 tcp:8333 && adb reverse tcp:8081 tcp:8081   # phone on USB or emulator
scripts/demo.sh phone-check          # what a phone on Wi-Fi needs
```

Rules for the phone app: `mobile/CLAUDE.md`, `mobile/README.md`.

## Staff accounts

```bash
cd backend && uv run python -m app.cli create-staff --email you@example.tn --nickname you.team --name "Your Name" --role admin
```

The password is asked (hidden). Never put a password on the command line.

## Rebuild this atlas

```bash
python3 tools/atlas/build.py           # rebuild docs/atlas
python3 tools/atlas/build.py --check   # fails if a route, table, screen or service is missing, a link is broken or a secret leaked
python3 -m unittest discover -s tools/atlas/tests
```

## The control panel

```bash
tools/control/start.sh                 # start the panel (if needed) and open http://127.0.0.1:9000
tools/control/start.sh stop            # stop the panel (the pieces it started keep running)
tools/control/install-icon.sh          # desktop icon, once
python3 -m unittest discover -s tools/control/tests
```

What each panel button runs: `tools/control/README.md`.
