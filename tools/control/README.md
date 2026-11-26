# TrustLinkTN control panel

A small local web page on **http://127.0.0.1:9000** (only this laptop, never the network) to start, stop and watch
TrustLinkTN without typing commands. Python 3.12 standard library only: no package to install, works without internet,
and keeps working when the backend's packages, Docker or the database are what broke.

## Open it

- Double-click the **TrustLinkTN Panneau** icon (install it once: `tools/control/install-icon.sh`), or
- `tools/control/start.sh` (starts the panel if needed and opens it in a Chrome app window), or
- `python3 tools/control/control.py`, then open http://127.0.0.1:9000.

Stop the panel: `tools/control/start.sh stop`. The pieces it started keep running; the panel finds them again
when it comes back.

## Screens

- **Console**: a plain terminal inside the panel, nothing around it but small tabs ("+" for a new shell, "×" to close).
  Each tab is a real shell (a PTY) in the project folder: run `codex`, `claude` or any command as in a normal
  terminal. Tabs stay alive when you change page or reload (their recent output comes back); paste and copy with
  Ctrl+Shift+V / Ctrl+Shift+C; the terminal follows the window size; closing a tab ends every process started in it.
  "Connecter une IA" has **Codex** and **Claude** buttons that open a tab running that tool (if it is missing, the tab
  says so with the install command; the panel never installs it). The connection is a WebSocket on 127.0.0.1:9000 only,
  with a random token made at each panel start and a check that the page comes from the panel itself; it follows the
  PIN lock; what you type is never written to the panel journal. xterm.js 6.0.0 and its fit add-on (MIT) are kept in
  `static/vendor/xterm/` (no CDN). Note: Codex starts its own background helper (`codex app-server`) that it keeps
  running on purpose after Codex closes; stop it with `pkill -f "codex app-server"` if you want the memory back.
- **Tableau de bord**: one card per piece (Postgres, Redis, SeaweedFS, API :8000, worker, website :3000, Expo :8081,
  Android emulator) with a status light, port, CPU, RAM, uptime and Start / Stop / Restart / Logs. The "?" says what
  the piece is.
  - **Tout démarrer** = services → migrations check (upgrades if behind) → API → worker → website.
  - **Tout arrêter** = the reverse, then the services.
  - **Presets**: Démo jury (everything + Expo + emulator), Site seul, Téléphone, Backend seul.
  - Switches: website in dev mode (`pnpm dev`, auto reload) instead of the production build; Expo `--offline`.
  - The bottom line: free RAM, free disk, battery, migration (current / behind), outbox (waiting / failed).
- **Warnings bar** (always on top), each with its fix button when one action fixes it:
  - a piece that stopped by itself (Restart);
  - a port taken by a process the panel did not start (Free the port, after a confirmation, and only for your own
    processes);
  - Docker or a service down while the API needs it (Start the services);
  - migrations behind (Upgrade the database);
  - jobs waiting while the worker is off (Start the worker);
  - outbox jobs that failed 5 times;
  - external AI errors (Gemini 503...);
  - low disk, RAM or battery;
  - a website build made for the tests (:8001) or older than the code (Rebuild);
  - no demo snapshot, or a snapshot older than the last seed.
- **Pourquoi ça ne marche pas ?** One button, "Tout vérifier", runs every check in about a second:
  - `.env` keys filled (names only), Python and Node packages installed, Docker and each service healthy;
  - the database answers, migrations up to date, API / worker / website running, ports free;
  - demo tools on, jobs waiting or failed, external AI keys and recent AI errors, disk and RAM, a website built for the
    tests;
  - known errors seen in the last 10 minutes of each piece's log.
  Each problem says what is wrong, why, and gives the button that fixes it (the first one is red: start there); if no
  button can, it says what to do by hand with the exact command. "Écrire le rapport de santé" writes
  `var/reports/health-<time>.txt` (versions, statuses, warnings, diagnosis, `.env` key names, last error lines, panel
  journal) with secrets, tokens and phone numbers removed, to show to someone. Each dashboard card's "?" says what the
  piece is, what it needs and what breaks without it.
- **Qu'est-ce qui a changé ?** Each time everything is green the panel records a "good state" (at most every 30 min;
  `var/good-states.jsonl`): commit, branch, uncommitted files, migration, the `settings` table rows, `.env` key
  fingerprints (keyed hash, never the values) and the lock files. The page compares now with the last good state or
  with yesterday and lists commits, branch, new uncommitted files, migration, settings, `.env` keys (names only) and
  packages. Safe undo only: set the new files aside (`git stash push -u -m panel-<time> -- <those files>`, never the
  panel's own files), put a setting back (as the `admin` demo persona through `PUT/DELETE /api/v1/admin/settings/{key}`,
  audited), restore the demo snapshot, install the packages again. Commits are never undone by the panel: it shows the
  command to look at the old code.
- **Aide**:
  - *Erreurs connues*: the guide in `data/errors.json` (36 entries: what it means, the fix button, the command by hand,
    the doc it comes from), with the ones seen in the logs right now on top. Add your own in `data/errors.local.json`
    (same format). The panel also watches the logs by itself and puts a known error in the warning bar.
  - *Recettes* (`data/recipes.json`): prepare the jury demo, the demo broke mid-way, reset to the demo state, move to
    another branch, after pulling new code, the phone does not connect, start from zero. Each step has its button and/or
    its command (click to copy); steps that delete or replace data are red.
  - *Chercher dans la doc*: README, CLAUDE.md, AGENTS.md, every `docs/**/*.md` and the atlas; a click opens the file
    at the line.
  - *Commandes*: every command the panel runs, with its folder, to copy and learn.
- **Typed confirmations:** restoring the demo snapshot needs the word `RESTAURER`, a new seed needs `EFFACER`
  (checked by the page and by the server); both first save the current database in `var/snapshots/` (the last 10
  are kept).
- **Démo** (the day of the jury):
  - **Script:** `docs/demo-script.md` as a checklist (12 sections, every numbered scene and every P/M/E... scene),
    read from the file each time so it never goes stale. Each scene has its demo accounts as buttons (one click opens
    the page signed in as that account, through the actor relays) and its website pages; a tick box per scene
    (`var/demo-progress.json`). A timer, your notes (`var/demo-notes.md`, saved as you type), the presentation
    (`docs/presentation/TrustLinkTN-presentation.html`) one click away, and a QR code that opens the site on a real
    phone on the same Wi-Fi (`http://<laptop address>:3000/`).
  - **Scènes:** save the database at an exact demo moment (`pg_dump` into `var/scenes/`), list them, go back or
    forward (typed word `SCENE`; a safety copy is taken first, Redis is cleared and the API restarted, like
    `scripts/demo.sh restore`).
  - **Raccourcis:** the disputes waiting for an answer with "Délai dépassé" / "Délai bientôt" (the dev endpoint
    `POST /api/v1/dev/claims/{id}/expire-deadline`; the panel journal records it). Orders have no such dev endpoint in
    the backend yet. **Nouvelle histoire:** a fresh dispute with a demo photo, buyer X against store or number Y, filed
    through the app's own API as that buyer (upload, complete, `POST /claims`): it goes through the real checks and
    lands in the moderator's queue.
  - **Mur des messages:** everything the app sends, live: SMS / WhatsApp / e-mail texts of the demo inbox
    (`GET /api/v1/dev/inbox`) and the in-app notifications.
  - **Répétition générale:** opens every web page of the script with the right account in a hidden Chromium
    (`rehearsal/rehearse.mjs`, Playwright from `frontend/node_modules`) and lists which step breaks, with a screenshot
    of each page (`var/rehearsal/`). Run it the evening before; 49 pages take about a minute.
  - **Plan B:** record the screen (browser screen capture, saved in `var/recordings/`), the backup videos and
    screenshots, ready to play.
- **Base de données**: current migration vs the code's latest (upgrade; going back one migration needs the word
  `DESCENDRE`, says what is lost and saves the database first), size, the last migrations; demo data (demo snapshot,
  restore `RESTAURER`, new seed `EFFACER`, safety copies); staff actions through the app's API, logged by the app:
  approve a waiting dispute as `moderator` (you confirm the target appears in the evidence), retry failing outbox jobs
  and process an evidence file again as `admin`; a read-only table browser (search, pages) that hides sensitive columns
  (HMAC, encrypted, passwords). What it does not do, and why: make a user a moderator (an app rule: users never become
  staff; the CLI command to create a staff account is shown), open a store as verified (no backend route), write SQL.
- **Comptes démo**: every persona (never its phone or e-mail): open the site as it (signed in through the actor
  relays), copy its nickname, its last codes and messages from the dev inbox.
- **Téléphone**: devices (emulator or USB phone), Expo Go installed or not, start/stop the emulator, `adb reverse`,
  open the app in Expo Go, show/close the phone window, a screenshot, and photos dropped on the page sent to the
  phone's gallery (`adb push` + media scan).
- **Git**: branch, last commits, uncommitted files, branches; switch branch (refused while files are changed, with
  "Mettre de côté (git stash)" first: only those files, never the panel, the atlas or AGENTS.md), create a branch, then
  the "after pull" buttons. No push, force, reset or delete: the commands are shown to copy.
- **Tests**: one button per lane (fast / ml / browser / unit inside the memory cap of README "Checks", one backend file,
  ruff, `pnpm check` for the website and the phone app, this panel's tests, the atlas check), a live log, Stop, and the
  history. Success is the real exit code 0, never the last line.
- **Réglages**: every `settings` row (as `admin` through the app's API, audited) with a field of its type, the default
  and "back to default"; `.env` key names with filled/empty only, and two switches (`SMS_PROVIDER`, `AI_ENABLED`) that
  change only that line after a confirmation (a copy of `.env` is kept in `var/env-backups/`, readable only by you), then
  offer to restart the API and the worker.
- **Connecter une IA**: a database user that can only read, for Codex or Claude. You put `AI_READONLY_DB_USER` and
  `AI_READONLY_DATABASE_URL` in `.env` (the panel never shows or logs the password, and passes it to `psql` through stdin
  or the environment, never on a command line); "Créer l'utilisateur" (word `CREER`) creates it with SELECT rights only
  and read-only transactions; "Lancer la vérification" proves it can read and cannot create a table or change a row,
  even after turning read-only mode off; an on/off switch (`LOGIN` / `NOLOGIN`); the lines to paste for Claude Code,
  Codex or `psql`.
- **Valider (commit)**: the changed files (secret files such as `.env`, `*.pem`, credentials are never committed and
  are shown as such), the diff of each file, "Annuler ce fichier" (sets only that file aside with `git stash`), and
  "Vérifier puis valider": runs the checks of the parts you touched (backend: `ruff check`, `ruff format --check`,
  `pytest`; website / phone app: `pnpm check`; panel and atlas tests; "Complet" adds the integration fast lane inside
  the memory cap), reads each real exit code, and commits only when all are 0. Never pushes.
- **Sauvegardes**: copy the demo snapshot, the safety copies, the scenes (and `.env` only if you tick it) to a USB
  drive or any folder, with a `MANIFEST.txt` (sizes and sha256), keeping the last N copies there; restore a dump from
  such a folder (word `RESTAURER`, a safety copy first). A copy of the database is also taken by itself once a day
  when the panel is open (`var/snapshots/*auto-daily*`).
- **Réponses pour le jury**: live numbers from the real database (claims, public states, stores, orders, API speed
  from the request log), a dispute's full story on one timeline (entries, evidence, AI checks, jobs, notifications,
  staff actions; kinds and times, never contents), why a store has its tier (the moderator's view), the AI calls, and a
  proof file's facts (date, OCR text, product check).
- **Préparer le jury**: a clickable architecture map (each box: its code folder, its atlas page, its live state, its
  logs), the question bank (`data/questions.json`: 36 draft answers written from the docs, marked "brouillon" until
  you rewrite them; your versions are kept in `var/questions.json`) and flashcards (Leitner boxes).
- **Mots**: `frontend/messages/{fr,ar,en}.json` side by side (Arabic right to left), missing words highlighted, edit
  a word in place (the file keeps its exact format), then the steps in order: `node scripts/merge-messages.mjs`
  (website), `pnpm sync` and `pnpm words` (phone app), `pnpm check`.
- **Listes**: the lookup tables (types, sizes, platforms, reasons…): add or remove rows, see the Alembic migration the
  panel would write (next number, the current head as `down_revision`, a downgrade that exactly reverses it, warnings
  when a removed code is still used), then write it into `backend/alembic/versions` (word `MIGRATION`) — review it,
  apply it with Base de données › Mettre à jour, and commit it.
- **Outils**: code search (`git grep`, never `.env` files), export the OpenAPI file and regenerate the API types of the
  website and the phone app, build the report (all / PDF / UML), each with its live log and real exit code.
- **Portable**: disk use of the panel's folders and the build caches with "Nettoyer" (word `NETTOYER`, the 3 newest
  snapshots and scenes kept), the uv / pnpm caches and Docker (look only); updates available (only when you click,
  never installed); a leak check of the public pages (phone numbers, the demo numbers; only masked excerpts shown); a
  guide for a room without Wi-Fi (phone or laptop hotspot with `nmcli`).
- **Téléphone** (more): situations in one click (slow network on the emulator, airplane mode, dark mode, Arabic for the
  app), and installing an APK by USB (the panel does not build it: the documented `eas` commands are shown).
- **Sécurité**:
  - **Gel du jour de démo:** blocks branch switch and create, stash, package installs, migrations, seed, commit, words,
    lists and the code tools; restore and scene jumps stay possible.
  - **Code PIN:** without it one can look but not click. It is stored as a PBKDF2 hash. The stage on the projector
    keeps working.
  - **Alertes:** a desktop notification with a sound when a piece stops by itself.
  - **Garde mémoire:** a warning under 900 MB free; under 450 MB the panel stops the emulator, then Expo.
  - **Salle sans Wi-Fi:** the external AI goes off through the `ai_external_enabled` setting, the codes go to the demo
    inbox (`SMS_PROVIDER=console`, after a `.env` copy) and Expo runs `--offline`; switching back restores the values
    from before.
  - **Tout éteindre.**
- **New screens** are two files (`panel/screens/<id>.py`, `static/screens/<id>.js`) found by the panel by itself: see
  `SCREENS.md`.
- **Scène à trois** (tab + its own window `stage.html`): the jury demo with three actors at once, the buyer on the
  phone, the store and the moderator on the website.
  - **Separate sign-ins:** each web actor goes through its own relay on 127.0.0.1: Boutique :9101, Modérateur :9102,
    Acheteur :9103 (web preview only). The website keeps its refresh cookie per host, not per port, so each relay
    renames the cookie for its actor (`tl_refresh__store`...) on the way out and back; browser storage is per port.
    The three actors and your own browsing on :3000 never sign each other out (`tests/test_relay.py` proves it with
    four sessions in one cookie jar). The app's code is not changed.
  - **Cast:** pick who plays each role and save it as a named cast. **Jouer** signs each web actor in
    (`/api/v1/dev/login-as` through its relay) and opens the first page: Boutique › Aujourd'hui, the moderator's
    claims queue. For the phone it runs `adb reverse`, opens the app in Expo Go and says which demo persona to tap.
  - **Layout:** three columns with coloured badges. The websites are drawn at desktop width and scaled to fit.
    **Focus:** keys `1` `2` `3` (or a click on a badge) make that actor big; `0` makes all equal. `H` hides the bar.
    **Suivre l'action** moves the focus to the actor who just got a notification.
  - **Ribbon** under the three: what crosses between them in plain words ("Boutique notifiée : litige approuvé et
    publié", "Worker : preuve en cours de traitement"). It comes from read-only queries on `notifications`, `audit_log`
    and `outbox`, shows only event kinds (never their contents) and only the cast's accounts.
  - **The phone on Wayland:** the stage opens as a Chrome app window under X11 (`--ozone-platform=x11`, its own profile
    in `var/chrome-stage`), so windows can be placed. The phone is shown by `scrcpy`, placed exactly on the phone
    column (`--window-x/y/width/height`, borderless, on top). The emulator runs without its own window. The phone can be
    your real phone on USB, the emulator, or, as a last resort, a web preview of the website (labelled as such).
  - **Two screens:** "Ouvrir sur le projecteur" puts the stage full screen on the second monitor (from
    `xrandr --listmonitors`). The panel tab stays on the laptop and drives the stage: focus, Jouer, the bar, phone
    placement, plus the ribbon.
- **Journaux**: live logs of each piece, search, errors in red, "errors only", health checks hidden, copy. Shows
  what came after the piece's last start.
- **Actions du panneau**: every action the panel ran (time, action, result), from `var/journal.jsonl`.

## What each button runs

| Piece | Start | Stop |
|---|---|---|
| Postgres, Redis, SeaweedFS | `docker compose up -d <service>`; all: `scripts/services.sh start` | `docker compose stop <service>`; all: `scripts/services.sh stop` |
| API | `cd backend && uv run uvicorn app.main:app --host 0.0.0.0 --port 8000 --timeout-keep-alive 75` | SIGTERM to its process group |
| Worker | `cd backend && uv run arq app.workers.main.WorkerSettings` | same |
| Website | `cd frontend && pnpm build` (only when the code is newer than the build) then `pnpm start --port 3000`; dev mode: `pnpm dev --port 3000` | same |
| Expo | `cd mobile && pnpm start` (in a pseudo-terminal, `--offline` if switched on) | same |
| Emulator | `~/Android/Sdk/emulator/emulator -avd medium_phone -no-boot-anim`, then `adb reverse` of 8000, 3000, 8333, 8081 | same + `adb emu kill` |
| Migrations | `cd backend && uv run alembic upgrade head` | |
| Snapshot | `scripts/demo.sh snapshot` | |
| Restore (typed `RESTAURER`) | safety copy with `pg_dump` into `var/snapshots/`, then `scripts/demo.sh restore`, then restart the API | |
| New demo world (typed `EFFACER`) | safety copy, then `cd backend && uv run python -m app.demo.seed --yes-wipe` | |
| Install | `cd backend && uv sync`, `cd frontend && pnpm install`, `cd mobile && pnpm install` | |
| Expo cache | restart Expo with `pnpm start --clear` | |

The database is only **read** by the panel (migration version, outbox counts), in read-only transactions. Data changes
go through the app's own services and dev endpoints, never raw SQL.

## Safety

- Listens on 127.0.0.1 only; refuses requests whose `Host` is not 127.0.0.1:9000 / localhost:9000; every action
  needs the `X-Panel: 1` header (a web page from elsewhere cannot send it).
- Never kills a process it did not start without a confirmation, and never one owned by another user.
- `.env`: only key names are ever shown, never values. API keys in log URLs are masked (`key=***`).
- Every action is written to `var/journal.jsonl`.

## Files

- `control.py`: entry point. `start.sh`: launcher. `install-icon.sh`: desktop icon.
- `panel/config.py`: the pieces, ports, presets. `panel/procs.py`: starting and stopping processes, logs.
- `panel/system.py`: Docker, ports, /proc, git, migrations. `panel/monitor.py`: live state and action sequences.
- `panel/checks.py`: the warnings and their fixes. `panel/server.py`: the HTTP server.
- `panel/diagnose.py`: every check. `panel/changes.py`: good states, comparison, safe undo. `panel/helpdocs.py`: error
  guide, recipes, doc search, command sheet. `panel/report.py`: the health report. `panel/dataops.py`: snapshots,
  restore, seed, installs. `panel/appapi.py`: calls the app's API as a demo persona. `data/`: errors and recipes.
- `panel/demo.py`: script parser, scenes, skip the wait, new story, message wall, QR, Plan B, rehearsal runner.
  `rehearsal/rehearse.mjs`: the Playwright dress rehearsal.
- `panel/console.py`: the console's PTY sessions and WebSocket. `static/vendor/xterm/`: the terminal widget.
- `panel/relay.py`: the actor relays (:9101-9103). `panel/stage.py`: cast, phone, stage window. `panel/ribbon.py`: events in plain words.
- `static/`: the page (HTML, CSS, JS, local fonts). `var/` (not in git): logs, pids, journal, settings.
- Tests: `python3 -m unittest discover -s tools/control/tests`.

## Where it runs

The panel controls the main checkout. If its code sits in a git worktree, it finds the main checkout by itself;
`TRUSTLINK_ROOT=/path` forces another one.
