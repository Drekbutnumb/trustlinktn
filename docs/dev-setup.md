# Set up this project on a new Windows PC

For the user and for Claude Code on another PC (no access to the first PC's chats or memory).
Read `CLAUDE.md`, then this file, then `docs/decisions.md` and `docs/project-context.md`.

---

## 0. The key point (read first)

**Everything lives and runs on Windows, except the three services.**

| Where | What |
|---|---|
| **Windows** (e.g. `E:\trustlinktn`) | the project folder, the code, Git, uv + Python 3.12, Node + pnpm (frontend, later), the editor, Claude Code. Every command (API, worker, tests, migrations, seed) runs from Windows. |
| **WSL2 Ubuntu + Docker Engine** | **only** the services: PostgreSQL 18 + pgvector, Redis 8, SeaweedFS (S3 storage). |

- **Docker Desktop is not used** (it eats RAM). Docker Engine is installed inside Ubuntu.
- **Never move or clone the working copy into WSL/Ubuntu.** The user does not want to work inside
  Ubuntu. (A `~/trustlinktn` folder inside Ubuntu, if one exists, is an old leftover: ignore it.)
- Windows reaches the services at **`127.0.0.1`** (WSL forwards the ports). Always write `127.0.0.1`,
  never `localhost`: on Windows `localhost` tries IPv6 first and stalls about 2 s per connection.
- The scripts run `wsl -d Ubuntu docker compose ...` from the Windows repo folder (Ubuntu sees it as
  `/mnt/e/trustlinktn`), so Docker Compose reads the same repo-root `.env` as the backend.

```
Windows  (E:\trustlinktn)                      WSL2 Ubuntu (Docker Engine)
  API      uv run fastapi dev   :8000  --+
  worker   uv run arq ...              |       postgres  pgvector/pgvector:pg18   127.0.0.1:5432
  tests / alembic / seed / CLI         +--->   redis     redis:8-alpine           127.0.0.1:6379
  web app  pnpm dev (later)     :3000  |       storage   chrislusf/seaweedfs:4.47 127.0.0.1:8333 (S3)
  Git, editor, Claude Code          127.0.0.1                                     127.0.0.1:23646 (admin UI)
```

**Rules for Claude on the new PC**
- Never type passwords (sudo, GitHub, anything). Give the user the command to run.
- Never run the demo seed, `docker compose down -v`, or anything that wipes data unless the user asks.
- Commit only when the user asks; before committing, check the **real exit code** of the tests.

---

## 1. What you need
- Windows 11 (or Windows 10 22H2+), virtualization enabled in the BIOS (WSL2 needs it).
- About 10 GB free disk: Ubuntu + Docker images (~1 GB), Python env (~2 GB), Chromium (~300 MB),
  the image model (~340 MB), data.
- Admin rights once (to install WSL).

---

## 2. Install WSL2 + Ubuntu
PowerShell **as administrator**:
```powershell
wsl --install -d Ubuntu
```
Restart if asked. Open "Ubuntu" from the Start menu once and create the Linux user name and password
(**the user types it**). Then check (normal PowerShell):
```powershell
wsl -l -v
```
The distro must be named exactly **`Ubuntu`** with VERSION **2**: `scripts/services.ps1` and
`app/core/dev_services.py` use `wsl -d Ubuntu`. If you have another name (e.g. `Ubuntu-24.04`), install the
plain one with the command above.

**systemd** must be on (it is on new Ubuntu images). In the Ubuntu terminal:
```bash
cat /etc/wsl.conf        # should contain:  [boot]  systemd=true
# if not (the user types the sudo password):
printf '[boot]\nsystemd=true\n' | sudo tee /etc/wsl.conf
```
then in PowerShell: `wsl --shutdown`.

---

## 3. Docker Engine inside Ubuntu (not Docker Desktop)
In the Ubuntu terminal (the user types the sudo password):
```bash
sudo apt-get update && sudo apt-get install -y curl ca-certificates
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh                 # official convenience script: Docker Engine + compose plugin
sudo usermod -aG docker $USER         # use docker without sudo (the scripts need this)
sudo systemctl enable --now docker
```
(Alternative: Docker's official apt repository, https://docs.docker.com/engine/install/ubuntu/.)

Apply the group change, then check **from Windows PowerShell**:
```powershell
wsl --shutdown
wsl -d Ubuntu docker version
wsl -d Ubuntu docker compose version
```
Both must work **without sudo**. If Docker Desktop is installed on this PC, uninstall it (its WSL
integration conflicts with Docker Engine in Ubuntu).

---

## 4. Limit WSL memory: `C:\Users\<you>\.wslconfig`
Not in the repo. Create/edit the file (comments on their own lines):
```ini
# WSL2 limits (TrustLinkTN services use ~200 MB)
[wsl2]
# 16 GB laptop: 2GB (3GB if the backend/worker containers also run: --profile app)
# 32 GB PC: 6GB to 8GB
memory=2GB
swap=1GB

[experimental]
# give memory Ubuntu no longer needs back to Windows
autoMemoryReclaim=dropCache
# shrink Ubuntu's disk file when space is freed
sparseVhd=true
```
Apply it:
```powershell
wsl --shutdown
```
Each container also has a `mem_limit` in `docker-compose.yml` (postgres 384 MB, redis 128 MB,
storage 384 MB; backend 512 MB and worker 768 MB only with `--profile app`).

---

## 5. Git and the repo (on Windows)
Install Git for Windows (`winget install --id Git.Git -e`), then:
```powershell
git config --global core.autocrlf false
git config --global user.name  "YOUR NAME"
git config --global user.email "YOUR EMAIL"
git clone https://github.com/Drekbutnumb/trustlinktn.git E:\trustlinktn
```
- Line endings come from `.gitattributes`: everything LF, `*.cmd` / `*.bat` / `*.ps1` CRLF. Keep
  `core.autocrlf=false` so Git doesn't fight it.
- **Only pushed commits reach this PC.** Not in Git: `.env`, `backend/.venv`, `backend/data/models`
  (image model), `data/private/`, and the database / storage contents (they live in Docker volumes
  inside Ubuntu). A new PC starts with an empty database: migrate + seed (below).

---

## 6. uv and the Python packages
```powershell
winget install --id=astral-sh.uv -e
# or: powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
cd E:\trustlinktn\backend
uv sync
```
uv downloads Python 3.12 by itself (`backend/.python-version`) and creates `backend\.venv`.
All Python commands run as `uv run ...` from `E:\trustlinktn\backend`.

---

## 7. `.env` (secrets, copied by hand, never committed)
One file at the **repo root**: `E:\trustlinktn\.env`. The backend reads it, and Docker Compose inside
Ubuntu reads it too (database / Redis / storage passwords). Easiest: copy the `.env` from the other PC
(USB stick, password manager). Or start from the example:
```powershell
Copy-Item E:\trustlinktn\.env.example E:\trustlinktn\.env
```
Generate each key (32 random bytes, base64):
```powershell
cd E:\trustlinktn\backend
uv run python -c "import secrets,base64;print(base64.b64encode(secrets.token_bytes(32)).decode())"
```

| Group | Keys | Notes |
|---|---|---|
| Mode | `APP_ENV=dev` | needed for service auto-start and demo tools |
| PostgreSQL | `POSTGRES_HOST=127.0.0.1`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | |
| Redis | `REDIS_HOST=127.0.0.1`, `REDIS_PORT`, `REDIS_PASSWORD` | `REDIS_DB` (default 0) also exists |
| Storage | `S3_ENDPOINT_URL=http://127.0.0.1:8333`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (8+ chars), `S3_REGION`, `S3_BUCKET_EVIDENCE=evidence`, `S3_PUBLIC_ENDPOINT_URL`, `S3_ADMIN_PASSWORD` | public URL empty = endpoint URL (127.0.0.1, this PC only); for a phone `http://<PC IP>:8333` + firewall + portproxy (section 12) |
| Backend | `BACKEND_PORT=8000`, `HEALTH_CHECK_TIMEOUT_SECONDS` | |
| Evidence | `IMAGE_EMBEDDINGS_ENABLED`, `IMAGE_EMBEDDING_MODEL`, `FASTEMBED_CACHE_PATH` (optional), `FACE_DETECTION`, `OCR_ENGINE` | `OCR_ENGINE=rapid` (default; `none` turns OCR off, and the AI checks need OCR text). `OCR_ENGINE=paddle` uses PaddleOCR after `uv sync --extra ocr-paddle` (about 460 MB; models download on first use); comparison in `docs/ocr-benchmark.md` |
| Identity keys | `IDENTIFIER_HMAC_KEY`, `IDENTIFIER_HMAC_KEY_VERSION`, `ENCRYPTION_KEYS` (`1:<base64>`), `ENCRYPTION_ACTIVE_KEY_ID` | never change the HMAC key on existing data; to rotate encryption add a key and keep the old ones |
| Internal API | `INTERNAL_API_KEY` | empty = `/api/v1/internal` off |
| Auth | `JWT_SECRET`, `ACCESS_TOKEN_TTL_MINUTES` (15; **120 on demo day**), `REFRESH_TOKEN_TTL_DAYS`, `SMS_PROVIDER=console`, `OTP_TTL_SECONDS`, `OTP_MAX_ATTEMPTS` | `console` prints OTP codes in the API log (`[DEV SMS]`) |
| Reverse image | `SERPAPI_KEY` | optional, Google Lens free quota |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`, `WHATSAPP_TEMPLATE_CLAIM`, `WHATSAPP_TEMPLATE_LANG` | optional; setup in README; the test token expires after 24 h |
| Web app | `PUBLIC_BASE_URL` (`http://127.0.0.1:3000`; LAN IP for phone demos), `CORS_ORIGINS` | |
| Demo | `DEMO_TOOLS=true` | only active with `APP_ENV=dev` |
| AI | `AI_ENABLED`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, optional `GEMINI_MODEL` / `GROQ_MODEL` / `OPENROUTER_MODEL` | free keys (links in `.env.example`); no key = internal models + rules only |
| Modules | `COMMUNITY_ENABLED` (default true) | not in `.env.example` |

Shell variables (not in `.env`): `TRUSTLINK_AUTOSTART=0` (no service auto-start), `TEST_DB_NAME`,
`TEST_REDIS_DB`, `TEST_BUCKET` (tests, section 13).

- If you ever move a database dump between PCs, both `.env` files need the **same** identity keys,
  or the stored phone numbers can't be found or decrypted.
- After any `.env` change, restart the API and the worker (settings are read once).

---

## 8. Services: automatic start and stop
**Automatic** (`backend/app/core/dev_services.py`): anything that imports `app.db` (API, worker, tests,
alembic, CLI, seed) checks whether Postgres answers on `POSTGRES_HOST:POSTGRES_PORT`. If not, and we are
on Windows with `APP_ENV=dev`, it runs `scripts\services.ps1 start` and waits until Postgres is up.
Cold start takes about 30 s. `TRUSTLINK_AUTOSTART=0` turns this off.

`services.ps1 start` does three things:
1. starts a hidden **keep-alive** (`wsl -d Ubuntu --exec sleep infinity`), because WSL otherwise shuts
   Ubuntu down when no Windows program uses it, killing the containers mid-work;
2. `docker compose up -d` and waits until the 3 containers are healthy (max ~60 s);
3. starts a hidden **idle watcher**: after **30 min** without any connection to ports 5432 / 6379 / 8333 it
   stops the containers and shuts Ubuntu down (all its RAM goes back to Windows).

**Manual** (rarely needed), double-click or run:
```powershell
E:\trustlinktn\services-start.cmd     # start + keep awake + idle watcher
E:\trustlinktn\services-status.cmd    # keep-alive / watcher running? container status
E:\trustlinktn\services-stop.cmd      # stop containers, shut Ubuntu down (data is kept)
```
**First time on a new PC:** run `services-start.cmd` by hand once. It downloads the Docker images
(several hundred MB); the automatic start may time out while that happens. Then check
`services-status.cmd`: postgres, redis and storage "healthy".

Any other docker command: from the repo folder, with `wsl -d Ubuntu` in front:
```powershell
cd E:\trustlinktn
wsl -d Ubuntu docker compose ps
wsl -d Ubuntu docker compose logs postgres --tail 50
```
Data lives in Docker volumes inside Ubuntu (`postgres-data`, `redis-data`, `storage-data`) and survives
stop/start. The `evidence` bucket is created by the storage container itself.
Storage admin UI: http://127.0.0.1:23646 (user `admin`, password `S3_ADMIN_PASSWORD`).

---

## 9. Database schema
```powershell
cd E:\trustlinktn\backend
uv run alembic upgrade head
```
Every schema change is a new Alembic migration with a working downgrade; never edit an applied one.

---

## 10. Browser automation (Chromium for Playwright)
```powershell
cd E:\trustlinktn\backend
uv run playwright install chromium
```
Used for store checks (public pages only), snapshots and ownership bio-code checks. Linux containers only
need the extra system libraries (`playwright install-deps`); Windows doesn't.

---

## 11. First-run model downloads
- **Image model (CLIP ViT-B/32, ONNX, ~340 MB)** into `backend\data\models` (gitignored). Once, online:
  ```powershell
  uv run python -m app.services.embeddings
  ```
  Without it, image similarity (stolen photos) is off; everything else works. The seed warns if missing.
- **OCR (RapidOCR, PP-OCRv4 ONNX models):** shipped inside the pip package, nothing to download; loaded on
  first use. Reads Latin letters and digits; not Arabic script (PaddleOCR is on the final-touches list).
- **Internal AI models** (scikit-learn, CPU): trained automatically from the seed files
  (`backend/app/services/ai/data/*.json`) on first use, a few seconds, stored in object storage.

---

## 12. Demo data, admin, API and worker
Demo world (**wipes all data**; only when the user asks):
```powershell
cd E:\trustlinktn\backend
uv run python -m app.demo.seed --yes-wipe
# more staff (repeatable, created with the demo password): --moderator-email mod@exemple.tn --admin-email you@exemple.tn
```
It prints the accounts and a cheat sheet for `docs/demo-script.md`. Demo accounts: `backend/app/demo/personas.py`.

Admin without the seed: `uv run python -m app.cli create-staff --email you@exemple.tn --nickname you.team --name "You" --role admin` (password asked, hidden), then sign in at `/moderation/sign-in`.

Run (two terminals, both in `E:\trustlinktn\backend`):
```powershell
uv run fastapi dev app/main.py                  # API: http://127.0.0.1:8000/docs, health: /health
uv run arq app.workers.main.WorkerSettings      # worker: outbox, evidence, AI, cron jobs
```
For a phone on the same Wi-Fi: `uv run fastapi dev app/main.py --host 0.0.0.0` and
`PUBLIC_BASE_URL=http://<LAN IP>:3000` (see `docs/demo-script.md`).

**Phones (the app, the jury APK, the website on a phone)**: full steps in `mobile/README.md`
"Phone on the network". In short, with the PC's address (`192.168.137.1` with the Windows Mobile Hotspot,
the address the jury APK of `mobile/eas.json` is built for):
- `.env`: `S3_PUBLIC_ENDPOINT_URL=http://<PC IP>:8333` (presigned uploads, proof and photos; empty =
  `127.0.0.1`, which on a phone is the phone itself) and `PUBLIC_BASE_URL=http://<PC IP>:3000`.
- Firewall (administrator): inbound TCP 8000 (API), 3000 (website), 8081 (Expo), 8333 (storage).
- Storage: WSL passes its ports to `127.0.0.1` only, so 8333 needs a portproxy rule (administrator):
  `netsh interface portproxy add v4tov4 listenaddress=<PC IP> listenport=8333 connectaddress=127.0.0.1 connectport=8333`
  (listen on the PC's address, not `0.0.0.0`: that also covers `127.0.0.1:8333`, where WSL already listens.
  `networkingMode=mirrored` alone does not help: `docker-compose.yml` binds storage to `127.0.0.1`).
- The app finds the API (:8000) and the website (:3000) on the PC of Expo's QR code
  (`mobile/src/lib/config.ts`); `EXPO_PUBLIC_API_ORIGIN` / `EXPO_PUBLIC_WEB_ORIGIN` override it.
- `demo-start.cmd` ends with a phone check (`[ok]` / `[fix]` + the command); alone:
  `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\demo.ps1 phone-check`.

Sign in by hand: `POST /api/v1/auth/otp/request`, the code is in the API log (`[DEV SMS]`). Faster in dev:
`GET /api/v1/dev/personas` + `POST /api/v1/dev/login-as`.

---

## 13. Checks and tests
```powershell
cd E:\trustlinktn\backend
uv run ruff format . ; uv run ruff check .
uv run pytest                    # unit tests: no services, no .env needed
uv run pytest -m integration     # DB/API tests: services auto-start
```
Integration tests use their own database `<POSTGRES_DB>_test` (dropped and recreated at the start of
every run), Redis db 15 and bucket `evidence-test`. **Two runs at the same time** (e.g. two Claude
sessions) must use different ones, or they break each other:
```powershell
# PowerShell
$env:TEST_DB_NAME="trustlink_test_b"; $env:TEST_REDIS_DB="14"; $env:TEST_BUCKET="evidence-test-b"
uv run pytest -m integration
```
```bash
# Git Bash
TEST_DB_NAME=trustlink_test_b TEST_REDIS_DB=14 TEST_BUCKET=evidence-test-b uv run pytest -m integration
```
Before committing, check the **real exit code**, not the last output line:
PowerShell `$LASTEXITCODE`, Git Bash `echo $?` (0 = passed).

---

## 14. Frontend (later, also on Windows)
- Node LTS + pnpm on Windows (first PC: Node 24, pnpm 12):
  `winget install OpenJS.NodeJS.LTS`, then `npm install -g pnpm` (or `corepack enable`).
- Next.js app in `frontend/` (empty for now). Build only against endpoints that exist:
  `docs/frontend-api-map.md`, and http://127.0.0.1:8000/docs.
- Next.js **rewrites** `/api/:path*` to `http://127.0.0.1:8000/api/:path*` (same origin, no CORS, the
  refresh cookie just works). Snippet in `docs/frontend-api-map.md` section 1.
- `pnpm dev`, open http://127.0.0.1:3000 (not `localhost:3000`: without rewrites, `localhost` ->
  `127.0.0.1` is cross-site and the `SameSite=Strict` refresh cookie is not sent).
- Phones: `pnpm dev -H 0.0.0.0`, allow Node/Python on private networks when Windows Firewall asks.
- Uploads go straight from the browser to storage (`:8333`, presigned URLs): test one upload early. From a
  phone this needs `S3_PUBLIC_ENDPOINT_URL`, the firewall and the portproxy rule of section 12.

---

## 15. Troubleshooting (from the project's history)

| Problem | Cause / fix |
|---|---|
| Async DB errors about the event loop | Use **asyncpg** (`postgresql+asyncpg`), never psycopg async: it needs a Selector loop, Windows uses the Proactor loop. |
| Every DB/Redis call takes ~2 s | `localhost` in `.env` or code. Use `127.0.0.1` (IPv6 stall). |
| `import cv2` fails, `cv2.data` missing, DLL errors | Keep **`opencv-python-headless` < 5** (it bundles the Haar face data). `rapidocr-onnxruntime` asks for `opencv-python` (GUI build, 5.x): `[tool.uv] override-dependencies` in `backend/pyproject.toml` blocks it. Never `uv add opencv-python` or `pip install` anything. Fix: `uv sync --reinstall-package opencv-python-headless`. |
| Git Bash turns `/var/lib/...` into `C:/Program Files/Git/var/lib/...` | MSYS path conversion. Prefix the command with `MSYS_NO_PATHCONV=1` (e.g. `MSYS_NO_PATHCONV=1 wsl -d Ubuntu ls /var/lib`) or use PowerShell. |
| Every file shows as modified after cloning / `\r: command not found` | Line endings. `git config core.autocrlf false`; `.gitattributes` decides (LF, CRLF only for .cmd/.bat/.ps1). On a fresh clone with no work in it: `git checkout -- .`. |
| Services vanish mid-work | WSL shut Ubuntu down (no Windows program was using it). `services-status.cmd` -> "Keep-alive running: False" -> `services-start.cmd`. |
| Auto-start "did not come up" | First start still pulling images: run `services-start.cmd` by hand and watch. Docker daemon down: `wsl -d Ubuntu -u root systemctl start docker`. "permission denied ... docker.sock": the user isn't in the `docker` group (section 3), then `wsl --shutdown`. |
| Auth errors although "Postgres is running" | Another Postgres installed on Windows holds port 5432, so auto-start sees the port open and does nothing. Stop that service or change `POSTGRES_PORT`. |
| Store check / snapshot fails only under `fastapi dev` (`NotImplementedError` on subprocess) | `fastapi dev` (reload) runs on a Selector loop that can't start Chromium. `app/services/browser.py` runs the fetch on its own Proactor loop in a worker thread: keep that code. The worker (arq) runs it directly. |
| `UnicodeEncodeError: 'charmap'` when a script prints Arabic | Windows console code page. `$env:PYTHONIOENCODING="utf-8"` (PowerShell) or `PYTHONIOENCODING=utf-8` (Git Bash). |
| `.env` change ignored | Restart the API and the worker. |
| PC short on RAM | `services-stop.cmd` (frees all of Ubuntu's RAM); keep `.wslconfig` capped; don't run the backend/worker containers (`--profile app`) unless the cap is 3 GB+; the worker holds the image model (a few hundred MB) and starts Chromium per store check; last resort `wsl --shutdown`. |
