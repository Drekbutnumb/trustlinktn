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

## Linux laptop
Everything runs natively (no WSL): Docker Engine on the host, `.env` in the repo root.
- Tools, once: `scripts/setup-linux.sh` (apt: ffmpeg, Graphviz, Java 17; uv Python 3.12 + `uv sync`; Chromium;
  pnpm 12.6.0 + both `pnpm install`; Docker images; PlantUML jar in `~/tools/plantuml`; Tectonic in `~/.local/bin`;
  image model).
- Services: start by themselves like on Windows (`app/core/dev_services.py` runs `scripts/services.sh start`);
  by hand `scripts/services.sh start|stop|status`. A watcher stops them after 30 min without connections
  (`TRUSTLINK_IDLE_MINUTES`). Docker itself too, once (sudo): it then starts only when a docker command needs it,
  and a timer stops it 10 min after the last container:
  `sudo install -m644 scripts/linux/docker-idle-stop.{service,timer} /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl disable docker.service containerd.service && sudo systemctl enable --now docker.socket docker-idle-stop.timer`
- Demo: `scripts/demo.sh start|snapshot|restore|phone-check` (the `.cmd` files on Windows).
- Report: `docs/report/build.sh [--only-uml] [--only-pdf] [--no-break-check]`,
  `docs/report/tools/build-chapter.sh NAME [--uml]`, `docs/report/tools/overleaf-zip.sh`.
- ffmpeg/ffprobe: from the PATH, leave `FFPROBE_PATH` empty.
- A phone on the network: `docker-compose.yml` binds storage (8333) to 127.0.0.1, so uploads from a phone need
  that port on the laptop's address (`scripts/demo.sh phone-check` says so).

## Setup
```bash
cp .env.example .env        # then change every secret
services-start.cmd          # Postgres 18 + pgvector, Redis, SeaweedFS (S3) in Ubuntu
cd backend
uv sync
uv run alembic upgrade head
uv run python -m app.services.embeddings   # once, online: image model (~340 MB) -> backend/data/models (gitignored)
uv run fastapi dev app/main.py
```
Health: http://127.0.0.1:8000/health · API docs: http://127.0.0.1:8000/docs · Storage admin UI: http://127.0.0.1:23646 (user `admin`, `S3_ADMIN_PASSWORD`)

Background worker (evidence processing, outbox, scheduled jobs): `uv run arq app.workers.main.WorkerSettings`

Backend + worker in Docker instead: `docker compose --profile app up -d --build` (run migrations from the host as above).

## Web app (`frontend/`, Next.js)
Needs Node LTS (24 on the first PC) and pnpm 12 (`winget install OpenJS.NodeJS.LTS`, then `npm install -g pnpm`).
Start the backend first (above, or the demo seed below), then:
```bash
cd frontend
pnpm install
cp .env.example .env.local     # optional: API_ORIGIN, default http://127.0.0.1:8000
pnpm dev                       # http://127.0.0.1:3000  (127.0.0.1, never localhost)
```
- The dev server proxies `/api/v1/*` and `/health*` to the backend (`next.config.ts`), so the app and the
  API share one origin and the `SameSite=Strict` refresh cookie works.
- `/` is French, `/ar` Arabic (right-to-left), `/en` English. Dark by default, sun/moon toggle in the header.
- Checks: `pnpm check` (typecheck + lint + unit tests) before a commit; `pnpm e2e` runs Playwright against
  the real backend with the demo seed (skipped with a message when the backend is down).
- From the Claude desktop app: the browser pane launch configs `backend` (port 8000) and `web` (port 3000)
  are in `.claude/launch.json`.
- How the code is organised (tokens, i18n, API client, features, tests): `docs/frontend-architecture.md`.
  Screens → endpoints: `docs/frontend-api-map.md`. Design: `docs/design/`.

## Checks
```bash
cd backend
uv run ruff format . && uv run ruff check .
uv run pytest                  # unit tests
uv run pytest -m integration   # all DB/API tests, needs docker compose up (uses <db>_test)
```

Integration lanes (faster; on Linux inside a memory cap, on Windows run the `uv run ...` part alone):
```bash
cd backend
CAP=$(( $(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo) - 700 ))M
RUN="systemd-run --user --scope -p MemoryMax=$CAP -p MemorySwapMax=4G"
$RUN uv run pytest -m "integration and not ml and not browser and not video and not budget" -n 10
$RUN uv run pytest -m "integration and ml" -n 2
$RUN uv run pytest -m "integration and (browser or video or budget)" -n 2
```
- Fast lane: the AI models are replaced by fakes (`tests/fake_models.py`), one thread per worker. `-n 10` for the
  first full run; try `-n 12` later if RAM stays fine (at most 14: one Redis db per worker).
- `ml`: tests that need the real CLIP, RapidOCR or face detector. A test that fails only because of the fakes
  gets `@pytest.mark.ml`.
- `browser` (real Chromium store checks), `video` (ffprobe), `budget` (query budget per route).
- The first worker migrates once into `<db>_test_template`; the others copy it. It is rebuilt when the
  migration head changes, or with `TEST_TEMPLATE_REBUILD=1`.

At 50x the demo data (`backend/app/demo/scale.py`, its own databases `<db>_scale_base` and `<db>_scale`,
never the demo one; about 10 s once the base is seeded, `--reseed` seeds it again):
```bash
cd backend
uv run python -m app.demo.scale --factor 50
QB_SCALE=trustlink_scale QB_RUNS=21 uv run pytest -m integration tests/db/test_query_budget.py
```
The query budget test prints, per route, the statements, the first call's ms and p50 / p95 of the next
runs (`QB_RUNS`), and with `QB_SCALE` (or `QB_EXPLAIN=1` on the demo data) the sequential scans that
`EXPLAIN ANALYZE` finds on tables of 5,000+ rows; `QB_REPORT=<file>` / `QB_JSON=<file>` keep the numbers.

## Continuous integration
`.github/workflows/ci.yml` runs on every push and pull request: ruff (check + format) and the backend
unit tests; the integration tests against service containers (pgvector/pgvector:pg18, redis:8-alpine,
SeaweedFS started with the same command as `docker-compose.yml`); `pnpm check`, `pnpm build` and
`pnpm budget` for the website; `pnpm check` for the phone app. The e2e suite runs at night (01:30 UTC)
or on demand (Actions › CI › Run workflow) against a seeded backend and the production build, and
uploads the Playwright report and the server logs when it fails. CI uses throwaway secrets written in
the workflow, never `.env`. Pushing the workflow needs your GitHub access: `git push` from your own
terminal.

## The whole stack in Docker (profile `full`)
```bash
docker compose --profile full up -d --build   # services + migrations + API + worker + website
```
Production-like images: `backend/Dockerfile` runs as the non-root user `app` with `WEB_CONCURRENCY`
processes (default 2); the build argument `WITH_BROWSER` (default `true`) installs Chromium for the
store checks of the worker and the moderator's "snapshot now" (`POST /moderation/profiles/snapshot`,
which opens the page in the API process), and the migration image is built without it.
`frontend/Dockerfile` builds Next.js with `output: "standalone"` (only when `NEXT_OUTPUT=standalone`,
so `pnpm build` / `pnpm start` and the demo stay as they are) and runs `node server.js` as a non-root
user; `API_ORIGIN` is a build argument (`http://full-api:8000`). The local demo does not use this
profile: `demo-start.cmd` and `docker compose up -d` start exactly what they started before.
With `APP_ENV=prod` the API refuses to start while `DEMO_TOOLS` is on, `SMS_PROVIDER` or
`EMAIL_PROVIDER` is `console`, CORS allows `*` or a local address (127.0.0.1, localhost), or
`ACCESS_TOKEN_TTL_MINUTES` is over `PROD_MAX_ACCESS_TOKEN_TTL_MINUTES` (15): it names every problem.

## Demo data
```bash
cd backend
uv run python -m app.demo.seed --yes-wipe
# extra staff accounts, created with the demo password (repeatable):
#   --admin-email you@exemple.tn --moderator-email mod@exemple.tn
```
Wipes the data and builds a realistic demo world, then prints the accounts and a cheat sheet
(ids and URLs the scenarios need). Scenarios: `docs/demo-script.md`.
- Demo accounts: one list, `backend/app/demo/personas.py` (add a line, re-run the seed).
- Demo tools (APP_ENV=dev, `DEMO_TOOLS=true`): `GET /api/v1/dev/personas`, `POST /api/v1/dev/login-as`
  (sign in as a persona, no OTP), `GET /api/v1/dev/inbox` (SMS/WhatsApp texts sent),
  `POST /api/v1/dev/claims/{id}/expire-deadline` (skip a reply window).
- Phones in the demo (QR codes, WhatsApp links): set `PUBLIC_BASE_URL` to the laptop's LAN IP
  (see `docs/demo-script.md`). Uploads / evidence views from a phone also need
  `S3_PUBLIC_ENDPOINT_URL=http://<LAN IP>:8333` and port 8333 reachable from the LAN (WSL forwards to
  127.0.0.1 only: `networkingMode=mirrored` in `.wslconfig`, or a `netsh interface portproxy` rule).
  Browser uploads from the web app work as is (storage CORS checked).
- Demo day `.env`: `ACCESS_TOKEN_TTL_MINUTES=120`. Restart the backend and worker after any `.env` change.
- Rate limits (OTP, card checks, lookups) and every threshold are live settings: an admin changes them
  with `PUT /api/v1/admin/settings/{key}` (no restart, no reseed).

## AI and communities
- **Switches** in `.env`: `AI_ENABLED` (assistant, helpers, internal models, fast-track, watcher, `/api/v1/ai`
  routes) and `COMMUNITY_ENABLED` (posts, comments, feed, store pages, content queue). Both `true` by default.
- **External AI is optional.** Put a free key in `.env` (`GEMINI_API_KEY` first, `GROQ_API_KEY` /
  `OPENROUTER_API_KEY` as backups), restart the backend and worker. Without keys everything still
  works on the internal models and rules (each AI answer says which `engine` answered).
  Order, budgets and prompt versions are admin settings (`ai_provider_order`, `ai_provider_limits`,
  `ai_external_enabled`, `ai_prompt_versions`). Phone numbers are never sent to external providers.
- **Internal models** (claim type, accusation, help intent; scikit-learn, CPU): trained from the seed
  files on first use, then nightly from moderator decisions (gold) and external AI answers (silver).
  A new version is activated only if it does not do worse (rollback: activate an older version in the
  AI dashboard, `/api/v1/ai/admin/...`). Train all now:
  ```bash
  cd backend
  uv run python -m app.services.ai.training
  ```
- **Worker crons** (besides the core ones): `ai_models_warm` (startup + hourly), `ai_models_nightly_retrain`
  (03:30), `run_watcher` (hourly: claim spikes, vote rings, sybil filings, stuck jobs, backlogs),
  `cleanup_community_media` (04:20: pictures never uploaded or never attached). The outbox runs the AI
  handlers: `claim.submitted` (evidence checks, maybe fast-track), `community.*` (accusation flags,
  price facts, stolen-photo flags, image embeddings of store-post photos).
- **Fast-track:** a claim whose automatic evidence checks all pass (confidence >= `ai_fast_track_threshold`)
  is published at once and shown as "under final review" until a moderator confirms or pulls it back
  (`/moderation/claims?stage=final_review`). Off: setting `ai_fast_track_enabled=false`.
- **Communities** (switch: `COMMUNITY_ENABLED`): public reading, posting needs an account. Text rules
  (no phone numbers, facts not labels: `community_label_words_action` block | warn), rate limits, auto-hide
  after `community_reports_to_hide` established reporters, posting pause after repeated removals. Reports
  and reactions never change trust tiers, store facts or ratings.
- Tests never call external AI providers (a test plugs in its own fake transport).

## Staff accounts (admins and moderators)
Staff never sign up and have no phone: the owner creates each account with an e-mail and a password.
```bash
cd backend
uv run python -m app.cli create-staff --email you@exemple.tn --nickname you.team --name "Your Name" --role admin
uv run python -m app.cli staff-password --email you@exemple.tn   # lost password: asked twice, hidden
```
The password is asked (hidden), never given on the command line. Then sign in at `/moderation/sign-in` with the
e-mail and the password; once signed in, "Mon accès" offers an e-mail code as a second step (opt-in, 6 digits,
logged). More staff are created by admins in the console (`/moderation/staff`), or `POST /api/v1/admin/staff-accounts`.
A user account never becomes staff and the other way round (`422 staff_accounts_separate`). Admin endpoints:
`/api/v1/admin/*` (stats, users, settings, claim types, outcomes, evidence kinds, audit log, jobs, staff accounts).

## WhatsApp notifications (free test mode, for the demo)
1. developers.facebook.com → create an app (type Business) → add **WhatsApp**.
2. WhatsApp → API Setup: copy the **access token** and **Phone number ID** into `.env`
   (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`). Add up to 5 recipient numbers (your phone).
3. Check it: `POST /api/v1/admin/whatsapp/test` with your number (sends Meta's `hello_world`).
4. WhatsApp Manager → Message templates → create `claim_published`, category **Utility**,
   language **French**, body:
   `TrustLinkTN : une réclamation concernant {{1}} a été publiée. Connectez-vous pour la consulter et répondre avec vos preuves.`
   (example for {{1}}: `votre numéro`).
5. Now when a moderator approves a claim, the reported number (or the verified store owner)
   gets it on WhatsApp; if not possible, by SMS.

The quick token expires after 24 h: regenerate it the morning of the demo, or create a
permanent System User token in Business Settings.

## Real sign-in codes (optional)
By default (`SMS_PROVIDER=console`) codes reach no phone: read them in `GET /api/v1/dev/inbox` (the
sign-in page's dev help shows them too). Two ways to send real ones, set in `.env`, then restart the API:
- **WhatsApp** (`SMS_PROVIDER=whatsapp`): the keys of the section above, plus a template of category
  **Authentication** named `code` (`WHATSAPP_TEMPLATE_CODE`) in WhatsApp Manager, with the "Copy code"
  button. Only the up-to-5 test numbers receive messages in test mode.
  **Without a template** (a test WhatsApp account may not create templates): leave `WHATSAPP_TEMPLATE_CODE=` and
  `WHATSAPP_TEMPLATE_NOTICE=` empty, and the codes go as plain WhatsApp text. WhatsApp accepts plain text only
  within 24 h after the person wrote to the business number: send "hi" from your phone to the test number
  first (again each day of the demo). A refused template also falls back to plain text.
- **An Android phone as SMS gateway** (`SMS_PROVIDER=android_gateway`): install an SMS gateway app (for
  example "SMS Gateway for Android"), turn on its **local server**, note its address, user and password,
  and put them in `SMS_GATEWAY_URL` (`http://<phone address>:8080/message`), `SMS_GATEWAY_USER`,
  `SMS_GATEWAY_PASSWORD`. The phone must be on the same network as the PC (the Mobile Hotspot works);
  each code is a normal SMS from that phone's SIM.

If a real provider cannot deliver, the sign-in answers "SMS unavailable" (503); with the demo tools on,
the code is in the dev inbox anyway.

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

## Demo day

- `demo-start.cmd`: services, the API (on 0.0.0.0:8000, reachable from a phone on the same Wi-Fi), the worker, the website (production build, :3000) and the phone app's Expo server, each in its own window.
- `demo-snapshot.cmd`: save the demo database as it is (do it once after `uv run python -m app.demo.seed --yes-wipe`).
- The guide "Premiers pas" opens on each demo account's first visit (the jury sees it). To turn it off: Système ›
  Réglages › `guide_auto_start` = false (or "Ne plus afficher" in the window); `--guide-seen` on the seed closes it for every
  account (the e2e copy is seeded with it).
- `demo-restore.cmd`: put that saved state back in seconds between rehearsals (Redis cleared too: rate limits, SMS codes). The snapshot stays local (`data/demo-snapshot.dump`, not in git).
- **No internet needed for the website:** its fonts are served from `frontend/public/fonts` (SIL Open Font
  License, `LICENSE.md` there), so `demo-start.cmd` builds it at the venue too. Running the e2e tests rebuilds
  the website for the e2e API (:8001): `demo-start.cmd` builds it again for the demo API (:8000); if that build
  fails, the window starts the last build and warns when it talks to :8001 (`scripts/website-start.cmd`).
- Demo photos: `backend/app/demo/photos` (products and store covers; Wikimedia Commons and Flickr pictures
  under open licences: public domain, CC0, CC BY, CC BY-SA). Authors, licences and sources:
  `credits.json` and `credits-covers.json` there.
- The phone: see `mobile/README.md`.
