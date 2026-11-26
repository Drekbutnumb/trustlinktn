# Contract: "Premiers pas", the guide of a new account (2026-10-16)

The user (2026-10-16): "when a user first signs up, of any kind, a full guide about the important things of the
website, extremely professional; users can get rid of it; synced and adapted to our platform, modern, advanced;
show it in the demo (I will turn it off)". Choices approved by the user: lit-up parts on the real pages; 6 key
steps first, then optional chapters; one guide replaces the home tour and the "Ma boutique" tour; "Plus tard"
comes back at the next sign-in, at most 3 times; the phone app has it too; demo accounts see it (a setting
turns it off).

Already written (the source of truth, do not change their meaning): the steps and pure logic
`frontend/src/features/guide/data.ts`, the words `frontend/src/features/guide/messages/guide.json` (fr, ar, en;
namespace `guide`). Facts only, never labels; the guide never shows a number, a score or anyone's data.

## 1. Backend

**Migration 0055** `user_guides` (downgrade drops it):
`user_id` (FK users, PK part), `guide` (String 32, PK part, today only "start"), `status` (String 16:
new | active | later | dismissed | finished), `track` (String 16, null: the track when the row last changed),
`chapter` (String 32, null), `step` (String 48, null), `chapters_done` (JSONB list of strings, default []),
`later_count` (int, default 0), `later_session_id` (String 64, null: the sign-in session "Plus tard" was
chosen in), `started_at`, `finished_at`, `dismissed_at` (null), `updated_at` (server default now).
No row = status `new` (rows are created on the first PUT).

**Settings** (a `DEFAULTS` dict merged into `app.services.settings.DEFAULTS`, like `services/proofs/settings.py`):
`guide_auto_start: True` (the guide opens by itself; the switch the user turns off for the demo, in
Système › Réglages), `guide_later_max: 3`.

**Track** (server-side, one function): `store` when the account has a verified store (`has_verified_store`);
`store_pending` when `account_type == "store"` without one; else `buyer`. `store_kind`: "social" | "native"
from `services/my_store.py` (the same kind `GET /me/store` gives), null for a buyer. `store_slug`: the store's
public page slug when its page is public (open, paused, closed), else null.

**Routes** (`api/v1/me.py` or a new `api/v1/me_guide.py`; thin, logic in `services/guide.py`):
- `GET /me/guide` (signed in, suspended accounts too) → `GuideOut`:
  `status`, `track`, `store_kind`, `store_slug`, `chapter`, `step`, `chapters_done`, `later_count`,
  `later_max`, `auto_open: bool`, `open_reason: "first" | "later" | "resume" | "track_changed" | null`.
  `auto_open` is false when `guide_auto_start` is false or the account is staff (role not `user`); else:
  `new` → first; `later` with `later_count < later_max` and the current session id ≠ `later_session_id`
  → later; `active` → resume; `finished` with the stored `track` ≠ the current track and the current track
  `store` → track_changed (a store that became verified gets its chapter once). `dismissed` → never.
  The current session id is the access token's `session_id` (see `api/deps.py`). GET never writes.
- `PUT /me/guide` body `{action, chapter?, step?}` → `GuideOut`. `action`:
  `start` (status active, chapter = given or "essentials", step = given or null, `started_at` if unset,
  track = current), `step` (needs chapter + step; status active), `chapter_done` (needs chapter; added once
  to `chapters_done`), `later` (status later, `later_count + 1`, `later_session_id` = current session,
  track = current), `dismiss` (status dismissed, `dismissed_at`), `finish` (status finished,
  `finished_at`, track = current), `restart` (status active, chapter "essentials", step null,
  `chapters_done` [], track = current; `later_count` kept). Keys: chapter `^[a-z]{1,32}$`, step
  `^[a-zA-Z]{1,48}$` (the server does not know the step list: the app owns it). Errors `422 invalid_input`.
- The older `/me/tours` routes stay (other hints may use them).

**Demo seed:** by default every persona has no row (the jury sees the guide on each persona's first visit).
A flag `--guide-seen` writes a `dismissed` row for every persona (the e2e copy uses it, so the e2e specs are
not covered by the window). Print one cheat-sheet line: "Guide: opens on each account's first visit; turn
it off: Système › Réglages › guide_auto_start = false, or 'Ne plus afficher'".

**Tests:** `tests/.../test_guide.py`: tracks (buyer, store_pending social/native, store), every action, the
auto_open table above (later in the same session vs a new session, the later max, staff, the setting off,
track_changed once), key validation, a suspended account. OpenAPI export + `pnpm gen:api` in `frontend/` and
`mobile/`.

## 2. Website (`frontend/src/features/guide`)

Mounted once in `src/app/[locale]/(app)/layout.tsx` (`<GuideHost />` next to `AppFrame`): signed-in only,
never on `/checkout`, `/moderation/*`, `/setup?…` while a dialog of the page is open, nor before the page
settled. Public entry `src/features/guide/index.ts` exports `GuideHost`, `useGuide()` (open the welcome,
start a chapter: used by the account menu, Paramètres › Aide and "Ma boutique"'s "Visite guidée").

- **api.ts / hooks:** `getGuide()`, `putGuide(action, chapter?, step?)` through the typed client; one store
  (`createResource` or a small context) so every part sees the same state.
- **GuideWelcome** (dialog, `role="dialog" aria-modal`, focus trap, Esc = "Plus tard"): kicker
  `guide.welcome.k`, title with the nickname, the text by track, the essentials as a numbered list (mono
  number, the step's title; lines between rows, not fills), "L'ESSENTIEL · n ÉTAPES · m MIN", the note; footer
  "Ne plus afficher" (text button, start side), "Plus tard" (secondary), "Commencer" (primary: the flag red
  CTA, no gloss). `open_reason` `later` shows the same; `resume` shows `guide.resume` ("Reprendre" goes to the
  stored step, "Recommencer" restarts); `track_changed` shows `guide.storeReady` and starts the store's
  essentials.
- **GuideSpotlight**: the page dims (`--guide-dim` token; both themes) except the anchored part
  (`[data-guide="<anchor>"]`), cut out with an SVG mask, a rounded rect with `GUIDE_SPOTLIGHT_PAD`, a 1px red
  ring, one soft pulse on arrival (none with reduced motion). The lit part is not clickable (the overlay
  holds the clicks). The popover (about 360px; full width minus 16px under 640px) sits beside the part
  (bottom, top, end, start: the side with room; RTL flips start / end), with a small arrow. Content: kicker
  `guide.tour.k` (the chapter's name · n / total), title, text, a thin progress line in segments, the keys
  hint (desktop only), buttons "Quitter" (text, start side), "Retour" (secondary; hidden on the first step),
  "Suivant" (primary; "Terminer" on the last step of a chapter). Keyboard: → / Enter next, ← back (flipped in
  Arabic), Esc quit; focus inside the popover; an `aria-live="polite"` line announces `guide.tour.aria`.
  Moving between steps: if the step's page differs, `router.push` (the locale kept); the popover keeps the
  words of the step it shows, with `guide.tour.loading` under them, and takes the new step's words only
  together with its cut-out (changed 2026-11-15: the new words never come before the page and its highlight;
  at the start the popover stays hidden until the first step is found). While a step is shown, the next
  step's page is preloaded (`router.prefetch`; in development also fetched once, so the dev server compiles
  it before the click). Wait `GUIDE_SETTLE_MS`, then look for the anchor up to `GUIDE_ANCHOR_WAIT_MS`
  (MutationObserver); scroll it into view (smooth unless reduced motion), follow resize / scroll
  (ResizeObserver, rAF). Not found: the popover shows centered with no cut-out and `guide.tour.missing` under
  the text (never stuck). Each step change sends `PUT step` (fire and forget); a chapter's end sends
  `chapter_done`.
- **Quit** (inside the popover, replacing its body): `guide.quit` with "Reprendre plus tard" (`later`),
  "Ne plus afficher" (`dismiss`), "Continuer".
- **GuideEnd** (dialog after a chapter): `guide.end`: "Pour aller plus loin": the account's other chapters
  (`chaptersFor`), each a row: its icon, its name, "n étapes · m min", "Fait" (green check) or "Commencer ›";
  footer "Plus tard" (`later`) and "Terminer" (`finish`). All done: `guide.end.allDone`.
- **Entry points:** the account menu gets "Guide de démarrage" (`guide.menu`, before Paramètres;
  `ACCOUNT_ACTIONS` in `src/features/shell/data.ts` + its handler): it opens GuideWelcome (or GuideEnd when the
  essentials are done). Paramètres › Aide gets a row `guide.settings` with "Revoir le guide" (`restart`).
  "Ma boutique"'s "Visite guidée" button starts the chapter `dashboard` (or `essentials` for a store).
- **Anchors:** add `data-guide="<anchor>"` (the `anchor` of each step in data.ts) on the real parts, one per
  anchor per page: `check-box` (Vérifier's box), `feed` and `states` (home: the public disputes feed and the
  states legend in the side column), `claim-window` (the claim window's first part), `proofs` (Mes preuves'
  list or empty state), `privacy` (Paramètres › Confidentialité's main section), `today` (Ma boutique ›
  Aujourd'hui's tiles), `board` (Commandes board), `disputes-mine` (Mes litiges' list), `facts-record` (the
  store page's facts record), `store-accounts` (Paramètres › Boutique's pages elsewhere), `market` (the
  Marché's sorts and grid), `orders` (Mes commandes' list), `products` (Ma boutique › Produits' list),
  `messages` (Messages' conversation list), `reputation`, `delivery`, `analysis` (those tabs' first
  section), `communities` (Communautés' feed), `saved` (Enregistrés' list), `notifications` (Paramètres ›
  Notifications' groups), `help` (Paramètres › Aide's topics), `setup-verify` (/setup's verification part).
- **Replaces:** the home's "Bienvenue" card and its 5-step tour (`Welcome.tsx`, `HOME_TOUR*`), the profile's
  replay of it, and the "Ma boutique" tour (`DashboardFrame` `?tour=`): removed, with their words and tests;
  the drawing's welcome is now the guide's window.
- **Look:** tokens only (add `--guide-dim`, `--guide-ring` to `src/styles/tokens.css` for both themes), the
  fonts of the site (Space Grotesk titles, IBM Plex Sans text, JetBrains Mono kicker / numbers), little red
  (the CTA and the ring only), lines not fills, motion with the tokens' durations, `prefers-reduced-motion`
  respected; contrast ≥ 4.5:1 in both themes (check light mode); Arabic right to left; phone width (the
  popover docks at the bottom under 640px).
- **Tests:** Vitest for data.ts (every track and kind: the steps, chapters, paths with the slug, next /
  previous / position, minutes), the host's state machine and the popover's placement maths; Playwright
  `e2e/guide.spec.ts` against the e2e copy (seeded `--guide-seen`): open from the account menu → welcome →
  Commencer → the steps move across pages with the part lit → Quitter → "Reprendre plus tard"; replay from
  Paramètres › Aide; "Ne plus afficher" then a reload shows nothing; a store's chapter; Arabic; light theme;
  no label words; a fresh `restart` + reload shows `resume`. Update the specs that tested the removed tours.

## 3. Phone app (`mobile/src/features/guide`)

- `shared.json`: the website's `data.ts` (pure) and `api.ts` if it is free of browser code; words come with
  `pnpm sync`.
- `GuideHost` mounted in the app's root (allowed for this feature: `src/app/_layout.tsx` or the shell), the
  same state and rules (signed in, auto_open, never on the ordering screen).
- Anchors: `useGuideAnchor(anchor)` from the feature's `index.ts` returns props (`ref` + `onLayout`) a screen
  puts on the part; the host measures it (`measureInWindow`). Add them on the app's screens for every anchor
  above that the app has (the app's tabs: Accueil, Vérifier, Réclamer, Communautés, Profil).
- Spotlight: the screen dims in four rectangles around the part (or an SVG mask with react-native-svg,
  installed), a red ring, the card docked at the bottom (at the top when the part is in the lower half) with
  the same content and buttons; Android back = the quit question; a light haptic on Suivant; RTL; reduced
  motion; steps whose part is missing show the card without a cut-out.
- Welcome / resume / store ready / end: `Sheet`s with the same words and actions.
- Entry points: the Profil hub "Guide de démarrage", Paramètres › Aide "Revoir le guide", Ma boutique's tour
  button. The app's old tours (`src/features/dashboard/frame/Tour.tsx`, a home welcome if any) are replaced.
- Tests: jest for the host and anchors; an `e2e-web` spec (open from Profil, two steps, quit later).

## 4. Docs

`docs/decisions.md` "The guide 'Premiers pas'", `docs/demo-script.md` (a scene at the start: sign in as a
persona → the welcome; how to turn it off), `docs/frontend-architecture.md`, `mobile/CLAUDE.md` (the anchors
rule), README (the `--guide-seen` flag in the e2e re-seed command).
