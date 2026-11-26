# Prompt for a new Claude session: the TrustLinkTN control panel + project atlas

Copy everything below the line into a new session opened in `~/code/trustlinktn`.

---

Build me two things for TrustLinkTN on this Linux laptop, so I can work without you (without Claude):
**A. a local control panel** (sections "What it is" to 20) and **B. a project atlas** (section 21): one package
that tells any AI (Codex, another Claude, a person) everything about the project, with a full map and labels.
I'm not a native English speaker: short, plain answers.

## Step 0: plan first, build nothing yet
1. Read `CLAUDE.md`, `README.md` (Linux laptop, Checks), `scripts/services.sh`, `scripts/demo.sh`,
   `docker-compose.yml`, `.claude/launch.json`, `backend/app/demo/personas.py`, and `backend/app/api/v1/dev*.py`.
2. Send me: the plan (screens, what each button runs), the tech choice with the reason, the folder, and the
   **exact list of anything to download or install**. Wait for my "yes" before any download and before writing code.
3. Then build in small steps; after each step tell me what works and how to open it. Order: (1) dashboard + logs +
   warnings, (2) the "Scène à trois" stage (section 15), (3) "Pourquoi ça ne marche pas ?" + "Qu'est-ce qui a changé ?" + help, (4) demo
   scenes and the message wall, (5) database, accounts, git, tests, settings, (6) everything else. Each phase ends
   usable on its own. The atlas (B) can be built first or alongside, since it needs no downloads: propose when.

## What it is
- A small local web app on `http://127.0.0.1:9000` (only 127.0.0.1, never the network), started by one command
  and by a desktop icon (`.desktop` file). Its own folder `tools/control/`, its own dependencies; it never changes
  the app's code. Prefer what is already installed (Python 3.12 + uv, Node + pnpm, Docker); few packages.
- Same look as the website: dark by default + light, the only accent is the flag red `#E70013`, Space Grotesk /
  IBM Plex Sans / JetBrains Mono. French by default, English switch.
- Project rules apply: no comments in code, secrets stay in `.env` (show only KEY names, never values), never type
  a password; when sudo is needed, show me the command to run myself.

## Screens
1. **Tableau de bord** — one card per piece, each with a status light (running / stopped / error), its port, RAM and
   CPU, uptime, and Start / Stop / Restart / Logs:
   Postgres, Redis, SeaweedFS (Docker), API (8000), worker (arq: it does not hot-reload, restart it after backend
   changes), website (3000), Expo / Metro (8081), Android emulator (+ `adb reverse` of 8000, 3000, 8333, 8081).
   Buttons "Tout démarrer" / "Tout arrêter" in the right order (services → migrations check → API → worker → website).
   Presets: **Démo jury** (everything + emulator), **Site seul**, **Téléphone**, **Backend seul**.
2. **Journaux** — live logs of each piece, search, errors highlighted, copy button, "since the last restart".
3. **Base de données** — current migration vs head (warn if behind), upgrade; downgrade one step only after a typed
   confirmation. Demo data: reset the seed, take a snapshot, restore a snapshot (`scripts/demo.sh`), list snapshots.
   Read-only table browser (search, paging). Size of the database.
   **Changes to data go only through the app's own services or dev endpoints, never raw SQL**: phone numbers are
   HMAC + encrypted, claims are immutable, every staff action is audited. Useful actions: make a user moderator,
   reset a demo password, open a store as verified, approve / dismiss a claim as a moderator, re-run evidence
   processing, retry failed outbox jobs.
4. **Comptes démo** — the personas list: "open the website as X" (dev login-as) in a new tab, copy the
   nickname, the last SMS / e-mail codes of the dev inbox (`SMS_PROVIDER=console`).
5. **Git** — current branch, uncommitted files count, list / switch / create branches (switching with uncommitted
   changes: warn and offer "stash"), last commits. No push and no force anything: show me the command instead.
6. **Tests** — run one lane (fast / ml / browser) or one file, inside
   `systemd-run --user --scope -q -p MemoryMax=<free-700M> -p MemorySwapMax=4G`, show only the summary and the real
   exit code; `pnpm check` for the website and the phone app.
7. **Réglages** — the `settings` table rows as a form (type-checked, with the default and "reset to default");
   `.env`: KEY names with "set / empty" only, and switches for safe flags (`SMS_PROVIDER`, AI on/off) after a
   confirmation, then "restart the API and the worker to apply".
8. **Téléphone** — start / stop the emulator, open the app in Expo Go, drag photos to send them to the gallery,
   take a screenshot.

## Warnings (a bar at the top, always visible)
Port already in use, Docker stopped, a piece crashed, migrations behind, worker not running while jobs wait,
failed outbox jobs, AI provider errors (e.g. Gemini 503), low disk / RAM, uncommitted changes before a branch
switch, a snapshot older than the last seed. Each warning has a "fix" button when one action fixes it.

## Without Claude (this is what "offline" means here)
"Offline" means **working without Claude**, not without internet. The goal of everything below: when something
goes wrong or I want to change something, the panel does what I would have asked Claude for, in plain French,
with buttons. Internet is normally available.

9. **Pourquoi ça ne marche pas ?** — one big button: runs every health check (pieces up, ports, database reachable,
   migrations, worker and jobs, AI provider answering, disk / RAM, last errors in the logs), then says in plain
   words what is wrong, why, and offers the button that fixes it; if no button can fix it, says what to do by hand
   and writes the health report (section 14) to show to someone. Each piece on the dashboard has a small "?" that
   explains what it is, what depends on it, and what breaks when it is down.
10. **Qu'est-ce qui a changé ?** — since yesterday / since the last time it worked: commits, uncommitted files,
    migrations applied, settings changed, `.env` keys changed (names only), packages changed; with an "undo" for
    what can be undone safely (stash, restore a snapshot, reset a setting). Internet cut (optional, low priority):
    a small switch that turns the external AI off and puts codes in the dev inbox, for a room without Wi-Fi.
11. **Aide** — help without Claude:
    - A searchable **error guide**: the panel watches the logs and, when it sees a known error, shows what it
      means and the button that fixes it (port in use, Postgres not reachable, worker not running, migration
      behind, Gemini 503, Metro frozen → restart with `--clear`, Expo ETIMEDOUT, emulator offline, upload refused,
      disk full...). Start with the errors in `docs/` and the README; I can add more lines myself (a data file).
    - **Recettes**: short step-by-step guides with buttons: "prepare the jury demo", "the demo broke mid-way",
      "reset everything to the demo state", "move to another branch", "after pulling new code" (install,
      migrate, restart), "the phone doesn't connect".
    - A search in the project docs and the atlas (`docs/`, README, `docs/demo-script.md`, `docs/atlas/`).
    - A command sheet: every command the panel runs, copyable, so I learn them.
12. **Démo** — `docs/demo-script.md` as a checklist with the persona to use at each step (one click opens it),
    a timer, my notes, the presentation (`docs/presentation/TrustLinkTN-presentation.html`) one click away, and
    "Plan B": the backup video and screenshots if something breaks in front of the jury.
13. **Sauvegardes** — automatic demo snapshot every day the panel is used and before risky actions; copy the
    snapshots, `.env` and the database dump to a USB drive or another folder; restore from there. Keep the last N.
14. **Rapport de santé** — one button that writes a file with versions, statuses, the last errors and the panel
    journal, secrets removed, so I can show it to Claude or a friend later.

15. **Scène à trois** (the most important screen; build it deeply) — the jury demo with three actors at once:
    **the buyer on the phone, the store on the website, the moderator on the website**.
    - Why this split: moderator pages exist only on the website; "Ma boutique" is built for a big screen; buyers in
      Tunisia live on their phone, so the story looks real. Two emulators do not fit: the laptop has 16 GB and
      the stack + one emulator already leave about 3 GB free. If I want the store on a phone too, use my real
      Android phone on USB (Expo Go + `adb reverse`, shown with `scrcpy`, already installed): no extra RAM.
    - Each actor signed in separately, never logging the others out: the web actors on different origins
      (e.g. `store.localhost:3000`, `mod.localhost:3000`, or separate Chrome profiles with `--user-data-dir`).
      Check where the tokens and the refresh cookie live (API host vs website host) and prove the three sessions
      stay apart; fix it in the panel's setup, not in the app.
    - Pick who plays each role (persona list), save it as a "cast"; one click signs each actor in and opens the
      right first page (buyer: Home on the phone; store: Ma boutique › Aujourd'hui; moderator: the claims queue).
    - Layout for a 1920x1080 projector and for this laptop's 3840x2400 screen: three columns, each with a coloured
      name badge (Acheteur / Boutique / Modérateur). **Focus mode**: the actor who is acting gets the big column,
      the others shrink but stay live; keys `1` `2` `3` (and a click) move the focus; `0` shows all equal.
      An optional "auto-follow" moves the focus to the actor who just received something.
    - A thin **ribbon** under the three shows what crosses between them, live, in plain words: "Boutique notified:
      new dispute", "Acheteur: the moderator asked for more evidence", "Worker: proof checked (product found)".
      Built from notifications, the outbox and the audit log, never from private data the actor couldn't see.
    - How to place the windows: this is GNOME on **Wayland**, where apps can't position other windows. Try, in this
      order, and tell me what works: (a) one panel page holding the two web actors in frames (needs the website to
      allow being framed by the panel in dev only) + the phone as a `scrcpy` window beside it; (b) Chrome `--app`
      windows started with `--ozone-platform=x11` so `--window-position/--window-size` work, + `scrcpy
      --window-x/--window-y`; (c) the phone app's web preview (`pnpm web`, port 8081) in a phone frame as a last
      resort, said clearly as such.
    - **Two screens**: when a projector is plugged in, the stage goes to the projector and the panel (notes,
      script, timer, scene buttons) stays on the laptop screen.
    - Scene buttons live here too (see 16): put the data in the state of the next demo step without leaving the stage.

## More tools (all wanted)
16. **Demo**: named scenes (snapshots of exact demo moments: claim waiting for a moderator, store replied, order on
    its way...) with jump back / forward; "new story" (a fresh claim or order with photos, buyer X against store Y,
    through the API); "skip the wait" (move a claim or order deadline forward through a dev endpoint, staff-logged);
    a message wall (every notification / WhatsApp / SMS / e-mail the app would send, live); a dress rehearsal (plays
    `docs/demo-script.md` with Playwright the night before and says which step breaks); a QR code that opens the
    site on a real phone; a screen recorder for the Plan B video.
17. **Answers for the jury**: a claim's full story on one timeline (entries, AI checks, jobs, notifications, staff
    actions); live numbers (claims, stores, orders, tests, API speed) from the real database; why a store has its
    tier (staff view, the number never public); an AI calls viewer (provider, time, failures, fallback); a proof
    viewer (date, OCR text, product check per file); a clickable architecture map (box → code folder, logs, status);
    a question bank with my answers and flashcards.
18. **Change things without Claude**: a words editor (fr / ar / en side by side, missing keys, then
    `merge-messages`, `pnpm sync`, `pnpm words`); a safe commit button (runs `ruff`, the test lanes, `pnpm check`,
    reads the real exit code, refuses on failure, never stages `.env`); a changes viewer with undo per file (stash
    first); a lookup-list editor (product types, sizes, claim types...) that writes the Alembic migration with its
    downgrade, as the project rules require; "after git pull" (install, migrate, export OpenAPI, `pnpm gen:api` in
    both apps, restart); a code search; report and slides tools (`docs/report/build.sh`, diagrams, screenshot
    refresh in light and dark).
19. **Laptop and safety**: a demo-day freeze (locks branch switch, updates, migrations); a PIN lock; a memory guard
    (warns, then stops heavy pieces) and "tout éteindre"; a disk cleaner (sizes first, confirm); an updates list when
    online, never automatic; a leak check of public pages for numbers and names; desktop alerts with sound on a
    crash; a hotspot guide for a room without Wi-Fi.
20. **Phone app**: build the APK and install it on a real phone by USB; one-click phone situations (slow network,
    airplane mode, dark mode, Arabic).

## B. 21. Project atlas (for Codex and any other AI)
One folder `docs/atlas/` + a root `AGENTS.md` (Codex reads `AGENTS.md` by itself; keep it short: what the project
is, the hard rules, "read `CLAUDE.md` and `docs/atlas/README.md` first", the commands, never print `.env` values).
Everything is **generated by a script** (`tools/atlas/build.py` or similar) from the code and the docs, so it never
goes stale; the panel has a "Mettre à jour l'atlas" button and shows its age. Plain Markdown + a few JSON files, so
any AI or person can read it; no secrets, no personal data, no demo phone numbers.
- `README.md` — the entry: what TrustLinkTN is (one page), how the atlas is organised, where to start for each kind
  of task ("fix a bug in the website", "add a migration", "change a word", "add a phone screen").
- `rules.md` — the hard rules and the "design for change" rules from `CLAUDE.md`, as a checklist, each with a label.
- `map-code.md` — the full tree of `backend/`, `frontend/`, `mobile/`, `scripts/`, `docs/` with one line per folder
  and per important file (what it does), and which tests cover it.
- `map-api.md` + `api.json` — every route of `/api/v1` from `docs/design/openapi.json`: method, path, who may call
  it, errors, the service it calls, the screens that use it (website and phone).
- `map-database.md` + `database.json` — every table from the SQLAlchemy models and the Alembic history: columns,
  types, keys, links between tables, which columns are encrypted / HMAC, which are lookup tables or `settings`
  rows, and a diagram (Mermaid) per area (identity, claims, evidence, stores, orders, communities, AI).
- `map-screens.md` — every page of the website and every screen of the phone app: URL, feature folder, endpoints,
  the drawing in `docs/design/`, who sees it.
- `map-services.md` — every service in `backend/app/services/`, its job, the background jobs (outbox → worker), the
  AI pieces (providers, prompts, local models).
- `glossary.md` — the labels: every project word in French / English / Arabic (Non vérifié, Revue finale, litige,
  Vérifiée sur TrustLinkTN, Mise en route, Acheteur...), the claim types, statuses, tiers, personas.
- `decisions.md` — an index of `docs/decisions.md` (title, date, one line, link), newest first.
- `docs-index.md` — every document in `docs/` (report, presentation, contracts, handoff, benchmarks...) with one
  line and its labels (topic, area, up to date or history).
- `how-to.md` — the recipes: run everything, run each test lane, add a migration, add a word, regenerate the API
  types, build the report, start the phone app; the same commands the panel runs.
- `status.md` — what is done, what is open (`docs/open-questions.md`, the build plan), known issues, the last
  commits; generated each time.
- `atlas.json` — one machine index of all the above (labels, paths, links), so an AI can search it.
- Every entry has labels (`area:backend`, `area:mobile`, `topic:claims`, `rule:privacy`, ...) and links to the real
  file and line. A check fails if a route, table, screen or service exists in the code but not in the atlas.
- One small instruction file per AI tool, each only saying "read `AGENTS.md`" (rules live in one place):
  `GEMINI.md`, `.github/copilot-instructions.md`, `.cursor/rules/trustlinktn.mdc`.
- Empty slots in `.env.example` for the AI read-only access (`AI_READONLY_DATABASE_URL`, the user name); I fill the
  real values in `.env` myself.
- A panel page **"Connecter une IA"**: the ready-to-paste setup for Codex and Claude to read the database through the
  read-only user, a check proving that user cannot write, and an on/off switch for that access.
- Optional, ask me first: a **read-only** database user (no write rights) and a `docs/atlas/database-access.md`
  explaining how an AI tool connects to the local Postgres to read the schema and demo data; never the real
  passwords in the file (from `.env` only).

## Safety
- Every delete, reset, restore or downgrade: say what will be lost, take an automatic snapshot first, then a typed
  confirmation.
- A journal of every action the panel ran (time, action, result), kept in a file.
- Never kill processes the panel did not start, unless I confirm.

## Done means
I double-click the icon, the panel opens, "Démo jury" brings everything up green in under a minute, and I can stop,
restart, read logs, reset the demo data and switch branches without typing a command. Break things on purpose
(stop Postgres, stop the worker, take port 3000, leave a migration behind) and show that "Pourquoi ça ne marche
pas ?" finds each one and its button fixes it, with no Claude.
For the atlas: one command rebuilds it, its completeness check passes, and a fresh AI given only `AGENTS.md` can
answer "where is the code that approves a claim, which table stores it, which screen shows it" by following links. Write a short
`tools/control/README.md` (how to open it, what each screen does) and tests for the parts that run commands.
