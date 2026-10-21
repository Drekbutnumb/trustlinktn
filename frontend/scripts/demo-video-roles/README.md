# Demo film by roles

A new demo film of TrustLinkTN, recorded from the running product with Playwright and built with ffmpeg. It is
organised by the three roles (BUYER, STORE, MODERATOR), runs 6 to 8 minutes (target 6:55) and is watched alone,
with no voice-over: every scene carries English labels. The plan, scene by scene, is `docs/demo-video-roles.md`
(storyboard, selectors, seeded data each scene uses). This folder is the framework; it reuses `Stage`, `ffmpeg`,
`apiAs` and friends from `../demo-video/lib.mjs` and never edits that folder.

Output (git-ignored): `data/demo-video/roles/`

- `trustlinktn-roles.mp4`: the film, 1440x900, H.264, 30 fps, no audio, chapters inside
- `chapters.txt`: start of every card and scene
- `clips/<id>-<slug>.mp4` and `.json`: the raw clip of each scene and its labels with times
- `_work/`: recordings, burned clips, cards, `state.json` (accounts one scene hands to the next); safe to delete

## What it needs

The same running stack as the e2e runs (nothing here starts a server): website production build on
`http://127.0.0.1:3100` (`DEMO_BASE_URL`), the API on `:8001` with its worker, the phone app's web build on
`http://localhost:8081` (`DEMO_APP_URL`), ffmpeg (PATH, `FFMPEG_PATH`, or `~/tools/ffmpeg/bin`). The ffmpeg build
needs libass; the captions use the Windows font Segoe UI, found by libass without any setting.
`record-all` checks the stack first and says what is down.

Seed the e2e database freshly, with the guide closed for the 40 demo accounts (fresh accounts get their guide
closed by the framework):

```bash
cd backend
wsl -d Ubuntu docker exec trustlinktn-redis-1 redis-cli -n 7 FLUSHDB
POSTGRES_DB=trustlink_e2e REDIS_DB=7 S3_BUCKET_EVIDENCE=trustlink-e2e PUBLIC_BASE_URL=http://127.0.0.1:3100 \
  TRUSTLINK_AUTOSTART=0 uv run python -m app.demo.seed --yes-wipe --guide-seen
```

Seed again right before a full recording: the seed's `À confirmer` order of Chic Store cancels itself at its
deadline (scene S4 reads the board at run time, but needs one order still waiting).

## Commands

```bash
cd frontend
node scripts/demo-video-roles/record-all.mjs                  # every scene, then the film
node scripts/demo-video-roles/record-all.mjs --only B3,S1     # some scenes (ids), then the film from the clips that exist
node scripts/demo-video-roles/record-all.mjs --no-assemble    # clips only
node scripts/demo-video-roles/record-all.mjs --list           # the recording order, persona and data effect of each scene
node scripts/demo-video-roles/scenes/B1-check-store.mjs       # one scene alone (clip and JSON, no film)
node scripts/demo-video-roles/assemble.mjs                    # the film from the clips on disk
node scripts/demo-video-roles/assemble.mjs --only B1,B2       # a partial film
node scripts/demo-video-roles/assemble.mjs --strict           # exit code 1 if anything is missing or noted
node scripts/demo-video-roles/record-all.mjs --example        # the two example scenes (X1, X2) and an example film
```

`record-all` records the read-only scenes first, then the scenes that change data, in storyboard order; a scene
with `after: ["B3"]` goes after B3. A full run starts with an empty `state.json`; `--only` keeps it. A scene that
changes data cannot be taken twice on one seed (see section 3 of the storyboard): seed again, then re-run it.
`assemble` leaves out a scene whose recording failed and lists missing scenes under "Notes".

## A scene file

Scenes live in `scenes/`, named `<id>-<slug>.mjs` (`B1-check-store.mjs`). Ids: `B1`..`B7` buyer, `S1`..`S6` store,
`M1`, `M2` moderator, `X1`.. examples (never in the real film). The id decides the part, the badge, the order.

```js
import { defineScene, runIfMain } from "../roles-lib.mjs";

export const scene = defineScene({
  id: "B1",
  slug: "check-store",
  title: "Check a store before paying",
  target: 25,
  persona: null,
  async run(s) {
    const box = s.page.getByLabel("Lien de boutique ou numéro");
    await s.goto("/", { ready: box });
    s.label(
      "Check before you pay",
      "No account needed: the level describes the evidence, never the person.",
    );
    await s.type(box, "tiktok.com/@bestdeals.tn.demo");
    await s.press("Enter");
    await s.waitFor(s.page.getByText("Signalements corroborés"), { factor: 4 });
    await s.hold(2500);
  },
});

await runIfMain(import.meta.url, scene);
```

`defineScene` fields: `id`, `slug`, `title`, `run(s)` (required); `target` (seconds in the film, for the report);
`persona` (a persona key: signed in through `/dev/login-as` before the first page; `null` is a guest);
`account` (a remembered account, see below); `mode` (`"web"` default, or `"phone"`); `changesData`; `after`
(ids that must be recorded first); `locale` (default `fr-FR`).

## The API of `s` (roles-lib.mjs, `RoleStage`)

Everything of `Stage` in `../demo-video/lib.mjs` is available (`page`, `context`, `mark`, `adopt`, `api(persona)`,
`switchTo(persona)`, `signOut`, `reveal`, `scrollUntil`, `moveTo`, `boxOf`, `locator`, `waitText`). Pacing methods
are redefined faster (below). Targets are a Playwright `Locator`, a selector string, or a point `{x, y}`.

| Call                                                   | What it does                                                                                                                                                                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `label(title, text, { at })`                           | Marks a caption at this moment of the clip (`at`: `"bottom"` default, or `"top"`). Warns over 6 title words or 16 line words; throws on a label word (scam, fraud, guilty...). Call it just before the action it explains |
| `role(name)`                                           | The badge shows `name` from now on (`null` hides it). It starts as the part's role                                                                                                                                        |
| `hold(ms)`                                             | Waits on screen                                                                                                                                                                                                           |
| `timelapse(factor, fn)`                                | Runs `fn`; the film plays that stretch `factor` times faster                                                                                                                                                              |
| `waitFor(target, { state, timeout, factor })`          | Waits for an element inside a time-lapse (default 6x, 40 s ceiling); returns true or false, never throws                                                                                                                  |
| `goto(path, { settle, ready })`                        | Opens a page (settle 350 ms); `ready` waits for an element                                                                                                                                                                |
| `click`, `hover`, `type`, `press`, `scroll`, `reveal`  | Gliding cursor (180-450 ms), click within 110 ms, typing 30 ms per key, scroll bursts of 50 px steps                                                                                                                      |
| `chooseFile(target, files)`                            | Clicks a button that opens a file chooser and fills it                                                                                                                                                                    |
| `newTab(trigger)`                                      | Runs `trigger` (a click that opens a tab), adopts the new tab and returns it; `adopt(page)` goes back to a tab                                                                                                            |
| `card(title, line, ms)`                                | Shows a full-page card inside the recording (badge and captions hidden meanwhile)                                                                                                                                         |
| `changePersona(persona, title, line)`                  | Card, then `switchTo(persona)`; follow with `goto`                                                                                                                                                                        |
| `freshIdentity(kind, overrides)`                       | A new buyer or store identity: number `2` + 7 digits of the clock, nickname `nadia.<base36>` or `zitouna.<base36>`, e-mail, password, names                                                                               |
| `signUpPhone(identity)`                                | Opens `/sign-up`, types the number, reads the SMS code in the dev inbox, types it, waits for _Votre profil_                                                                                                               |
| `fillProfile(identity, { onAvailable })`               | Types name, nickname (waits for _Disponible_, then calls `onAvailable`, a good place for a label), e-mail, passwords                                                                                                      |
| `smsCode(digits)`, `emailCode(address, { notBefore })` | Read a code from `GET /api/v1/dev/inbox`                                                                                                                                                                                  |
| `remember(key, value)`, `recall(key)`                  | Hand data to a later scene through `_work/state.json` (S1 remembers the fresh store; S2 and S3 open with `account: "freshStore"`)                                                                                         |
| `closeGuide(account)`, `dismissGuide()`                | Close the welcome guide silently through the API / with a visible click. A watcher also closes it if it opens on a web page                                                                                               |
| `clipTime()`                                           | Seconds since the clip began                                                                                                                                                                                              |

A remembered account must have `{ email, password }`. `account: key` signs it in through `POST /auth/login` before
the first page, with its guide closed. A re-take on the same seed needs a new store name: a name close to a verified
store's is refused, so pass `freshIdentity("store", { storeName })`.

## Pacing, compared with the old film

|                      | old film                   | this film                      |
| -------------------- | -------------------------- | ------------------------------ |
| cursor glide         | 350-900 ms                 | 180-450 ms                     |
| typing               | 35-60 ms per key           | 30 ms                          |
| click pause / after  | 220 / 450 ms               | 110 / 260 ms                   |
| page settle          | 700 ms + networkidle 2.5 s | 350 ms + networkidle 1.2 s     |
| scroll burst         | 40 px every 24 ms          | 50 px every 16 ms              |
| scene cards          | 2.5 s before every scene   | none; a 4 s role card per part |
| waits for the worker | real time                  | `waitFor` / `timelapse`        |

Hold 2.5 s on what the viewer must read, 1 s on intermediate states, nothing else. Wait on the element that proves
a step, never on a fixed sleep.

## What assemble does

For each clip: reads its JSON, plays the time-lapse stretches faster, maps every label time to film time,
schedules the labels, writes an ASS file and burns it with ffmpeg's `ass` filter (Segoe UI), dips to white for
0.22 s at both ends. Then joins opening card (10 s), role card (4 s) before each part, the scenes, closing card (8 s)
with a concat copy (every piece has the same encoding), writes `chapters.txt` and the chapters inside the mp4, and
decodes the whole film once to check it. It prints each scene's raw and film seconds against its target, the total
against 6 to 8 minutes, and "Notes" (labels that cannot get 3 s, missing or failed scenes).

Captions: a dark bar with a red edge, title and line, bottom left (or top left with `at: "top"`); in phone scenes the
phone is drawn on a light-grey canvas and the bar sits beside it. The role badge is a small white pill with red text
at the top-left corner. Each label stays at least 3 s (about 1.2 s + 0.24 s per word, at most 7 s), labels never
overlap (0.2 s gap, short fades), and a label asked for too soon after the previous one is pushed later with a note
saying to ask for it earlier. Labels and the badge are hidden on cards. Time-lapse compresses the gaps between labels:
count film seconds, not raw seconds, when placing labels around one.

Cards (`cards.html`): white page, flag red `#E70013` as the only accent, Space Grotesk, IBM Plex Sans and JetBrains
Mono from `frontend/public/fonts`. The opening, role and closing texts are the `OPENING_CARD`, `PARTS` and
`CLOSING_CARD` constants of `roles-lib.mjs`.

## For whoever edits this

- No comments in any code here (repository rule); explanations go in this file.
- The scene files are plain Node ESM like the rest of `scripts/`; `pnpm check` only looks at `src/`.
- The website's `DÉMO` box and the app's persona switcher are hidden by CSS in every recording; nothing else about
  the product is changed. The light theme is forced before load.
- Product bugs seen while recording are never fixed here: the scene takes the closest true path and the bug goes in
  the recording report.
