# Backup video of the jury demo

Scripted screen recordings of the **real running product** (no mock-ups, no edited pixels), made with Playwright,
for the case where the live demo breaks. Each scene is one file; `record-all.mjs` records them all and
`assemble.mjs` builds the film.

Output (ignored by git, made again after each seed): `data/demo-video/`

- `NN-slug.mp4`: one clip per scene (a 2.5 s title card, then the recording)
- `trustlinktn-demo.mp4`: the full film (opening card, the scenes in story order, closing card), chapters inside
- `chapters.txt`: the start time of each scene in the film (to jump to one during the defence)
- `_work/`: raw recordings, cards and per-scene notes (safe to delete)

## What it needs

The same set-up as the e2e runs (nothing here starts a server):

| What | Where (default) | Override |
|---|---|---|
| the website, production build | `http://127.0.0.1:3100` | `DEMO_BASE_URL` |
| the backend and its worker | `:8001`, database `trustlink_e2e`, Redis db 7, bucket `trustlink-e2e` | |
| the phone app (Expo web) | `http://localhost:8081` | `DEMO_APP_URL`, `DEMO_APP_API` |
| ffmpeg | on the PATH, or `~/tools/ffmpeg/bin/ffmpeg.exe` | `FFMPEG_PATH` |

The database must be **freshly seeded with `--guide-seen`** (the guide "Premiers pas" is closed for every
persona; scene 3 opens it from the account menu). Seed the e2e copy, never another database:

```bash
cd backend
wsl -d Ubuntu docker exec trustlinktn-redis-1 redis-cli -n 7 FLUSHDB
POSTGRES_DB=trustlink_e2e REDIS_DB=7 S3_BUCKET_EVIDENCE=trustlink-e2e PUBLIC_BASE_URL=http://127.0.0.1:3100 \
  TRUSTLINK_AUTOSTART=0 uv run python -m app.demo.seed --yes-wipe --guide-seen
```

Scenes read every id **at run time** (the API, or by clicking through the UI), never from a pasted cheat sheet,
so a new seed needs no edit. The only fixed inputs are the demo's own: persona keys (`personas.py`), the seed's
store links (`tiktok.com/@bestdeals.tn.demo`, `instagram.com/chic.store.demo`), and the live-claim kit.

## Run

```bash
cd frontend
node scripts/demo-video/record-all.mjs                 # every scene, then the film (about 20 min)
node scripts/demo-video/record-all.mjs --only 1,2,9    # some scenes (numbers), then the film from what exists
node scripts/demo-video/record-all.mjs --no-assemble   # clips only
node scripts/demo-video/07-store-answers-appeal.mjs    # one scene alone
node scripts/demo-video/assemble.mjs                   # rebuild the film and chapters.txt
```

`record-all` records the read-only scenes first and the ones that change data last (5, 6, 7, 11, 12, 13), so a
re-take of a read-only scene never needs a new seed. A scene that changes data cannot be taken twice on one seed:
seed again (about 1.5 min), then re-run it (some of them depend on the previous ones, see below).

## Look of every clip

Website: 1440x900, scale 1, French, light theme forced before load (`localStorage` `tl-theme`), recorded with
`recordVideo`. A visible cursor is injected (a dark arrow, a ring on every press) and the real mouse glides to every
target in 15-40 steps; typing is done key by key (35-60 ms); a scene holds 1.5-3 s on what must be read; scrolling
is a wheel in small steps. Phone: 375x812 in the app's browser build, scaled to 397x860 and centred on a light-grey
1440x900 canvas (Playwright's recorder delivers the screencast at CSS pixels, so a 750x1624 recording would only be
padding). Encoded H.264, yuv420p, CRF 20, 30 fps, no audio.

Files: `lib.mjs` (browser, sign-in, cursor, pacing, title cards, ffmpeg), `card.html` (the cards: white page, the
flag red as the only accent, Space Grotesk and IBM Plex Sans from `frontend/public/fonts`), one `NN-slug.mjs` per scene,
`record-all.mjs`, `assemble.mjs`. Sign-in is `POST /dev/login-as` (as `e2e/fixtures.ts signInAs()`); personas are
switched inside a scene with a short mid-scene card.

## Scenes

| # | File | Persona | What it shows | Reads (demo-script, cheat sheet) |
|---|---|---|---|---|
| 1 | `01-store-check` | signed out | the scanner on the landing page, BestDeals' report, then the full report in Vérifier | steps 1, 21 |
| 2 | `02-public-dispute` | signed out | the home's three public states, a Mode Sfax dispute: band, masked parts, a proof, the store's answer, the moderator's decision | step 19, 20; `GET /public/disputes` for the case number |
| 3 | `03-home-and-guide` | buyer_amira | her home, the guide "Premiers pas" from the account menu (two lit steps), "Quitter" then "Ne plus afficher" | steps 20, 0 |
| 4 | `04-phone-and-buyer-check` | buyer_amira, chic_owner | a number's private report, then a store checks a buyer before shipping | steps 2, 4 |
| 5 | `05-file-claim` | buyer_amira | store link, story, title, date, amount, type, two screenshots from `data/demo-live/`, the public card, send, the dispute | step 23 (the cheat sheet's "live claim" line: store `bijoux.hammamet.demo`, 71 DT, order day = 6 days before the seed) |
| 6 | `06-moderation` | moderator | that claim in the "Revue finale" queue, the automatic checks as facts, confirm with proofs and target ticked, then the masking tool | steps 5, 14, M1, M18 |
| 7 | `07-store-answers-appeal` | chic_owner, moderator2 | the store answers a "Non vérifié" dispute with a photo (preview, publish), then an appeal in another moderator's queue | step 7, 19, M7 |
| 8 | `08-stolen-photos-facts` | moderator, chic_owner, signed out | where a registered photo was reused, the store's notification, the store page's facts record | steps 6, 34; `GET /me/notifications` for the copied image |
| 9 | `09-delivery` | signed out, chic_owner, buyer_amira | ColisExpress's public report; the agent number: private report for a verified store, nothing for a buyer | step 11 |
| 10 | `10-communities` | signed out, buyer_karim | tabs, a question with an accepted answer; an accusation and a phone number refused | steps 12, 13, 24 |
| 11 | `11-market-order` | buyer_amira, chic_owner | the Marché, the basket, the product window, the ordering page in its own tab, confirm; the store's board, confirm, tracking number, "Afficher le numéro" | steps 25, 28, 30, 47 |
| 12 | `12-messages` | buyer_youssef, buyer_amira, chic_owner | the pay-first warning; a number masked and a label held back; a ready reply | steps 31, 32 |
| 13 | `13-ma-boutique` | chic_owner | Aujourd'hui, Analyse, Marché prices, Stock (a reception tells the readers who wait) | steps 40, 43-45 |
| 14 | `14-ai-staff` | admin | the model versions, taught examples, the watcher's alert, the assistant in Derja, the moderator's buttons | steps 14-17 |
| 15 | `15-phone-app` | buyer_amira | the app: home, Marché, Vérifier, Mes commandes, Mes preuves, then Arabic right to left | P1, P7 |
| 16 | `16-arabic` | buyer_amira | `/ar/home` and `/ar/check`, right to left | |

Dependencies: scene 6 finds scene 5's claim by its title (and falls back to the first claim of the queue); scene 11's
board finds the order by the reference it read on the slip; the others stand alone.

## Re-taking a scene

Read-only scenes (1-4, 8-10, 14-16): run the file again. Data-changing scenes (5, 6, 7, 11, 12, 13): re-seed, then run
`record-all.mjs --only 5,6,7,11,12,13` (the order matters for 5 then 6).

## Notes for whoever edits this

- A scene file exports `scene` (`num`, `slug`, `title`, `line`, `persona`, `mode`, `run(stage)`) and calls
  `runIfMain(import.meta.url, scene)` so it also runs alone. `stage` (lib.mjs `Stage`) has `goto`, `click`, `type`,
  `hover`, `scroll`, `reveal`, `hold`, `card`, `switchTo`, `signOut`, `adopt` (a second tab), `api(persona)`.
- Product bugs seen while recording are never fixed here: the scene takes the closest true path and the bug goes in the
  recording report.
- The tests (`pnpm check`) only look at `src/`; this folder is plain Node ESM, like `scripts/screenshots.mjs`.

## Product issues seen while recording (not fixed here)

- **Claim window (`/disputes/new`): the big drop zone "Glissez vos captures ici, ou cliquez".** A real mouse click on it
  opened the file picker and also pulled the whole dialog up by about 343 px. The focused hidden input scrolled the
  frame, and the frame stayed that way until it was closed. **Fixed 2026-10-17:** window frames now use `overflow: clip`
  and the drop zone contains its input; the e2e test is "a click on the drop zone… stays in place". Scene 5 still adds its
  files with the "Ajouter" buttons of "Ce qui est demandé".
- Scene 7, 14: a page change shows a skeleton or an empty frame for about a third of a second (normal loading, not a bug).
