# Build plan — how the whole build runs (2026-10-02)

`docs/build-map.md` says **what** to build (every screen part, every gap, the order of slices). This file says
**how**: who builds what (Opus, helper agents), the quality gates every piece must pass, and the checkpoints
with the user. Goal set by the user: the **frontend is the most important** (exactly like the drawings), the
**backend precise, working, with no visible bugs**, and the work fast (helper agents in parallel) without
losing accuracy when work moves between agents.

---

## 1. Roles

| Who | Does | Never does |
|---|---|---|
| **Lead (Opus, the main session)** | per slice: the database migration and models, the **contract** (every endpoint's inputs, outputs, error codes, written as code), the typed client, the briefs; reviews every agent's work; joins everything; runs all checks; demo data; browser flows; notes; talks to the user | hands a vague job to an agent; skips a gate |
| **Backend agent** | one service area from the contract: service + route + tests, in its own files | edits the migration, the contract or another agent's files |
| **Frontend agent** | one page (or one shared piece) from its drawing, against the typed client and the demo data | invents a design detail; adds a package; edits another feature |
| **User** | looks at each finished slice (dark, light, Arabic), answers the open questions of the next slice, says "commit" | — |

**Model per job (chosen by risk):** Opus for privacy, security and money-free-order logic, and for every page
where the looks matter; Sonnet for clear data jobs (lists, settings, lookups, aggregates) and for screens that
copy an existing pattern. **Zero risk (user, 2026-10-03):** the lead confirms every agent result
(diff read, tests run with exit codes, visual comparison) before it is joined; a Sonnet result that fails
review **once** is redone on Opus (a second Sonnet try would waste tokens). **No waste in any form:**
tokens may be spent, never wasted (see `docs/decisions.md`, "Models and waste").

---

## 2. One slice, step by step

1. **Ask** the user the open questions of this slice (`docs/HANDOFF.md` section 9, `docs/build-map.md` ASK
   marks). Nothing is built on a guess.
2. **Contract first (lead):** migration with a working downgrade, models, lookup rows, settings defaults,
   Pydantic schemas and route stubs that answer `501`; save the API's `/openapi.json` to
   `docs/design/openapi.json`; `pnpm gen:api`. From here backend and frontend agents work **at the same time**
   against the same contract.
3. **Demo data first (lead):** the seed rows each page needs to show every state of its drawing (so a
   frontend agent can see its page with real data as soon as the endpoint answers).
4. **Agents in parallel:** each gets a brief (section 4), owns a list of files, runs only its own tests.
   Parallel agents that touch the same folder work in their own copy of the repo (worktree).
5. **Review (lead), one round:** the gates of section 3, in order. Findings go back to the same agent, once.
6. **Join (lead):** merge, full backend tests, `alembic check`, `pnpm check`, all browser flows, the visual
   comparison of every page with its drawing, `map_check.py`, a run of the demo seed.
7. **Notes (lead):** tick the gap ids in `docs/build-map.md`, add decisions, update `CLAUDE.md` "Current
   step" and `docs/frontend-architecture.md` if the structure changed.
8. **Checkpoint (user):** a short report (what works, how to see it, what is not done), the links to look at.
   Commit and push when the user says so.

---

## 3. Quality gates (nothing passes with one red line)

### Backend (precise, working, no visible bugs)
- `uv run ruff format --check . && uv run ruff check .` clean; **real exit codes read**.
- Unit tests + integration tests (`-m integration`) green; every new service has tests for: the normal case,
  each permission case (guest, buyer, unverified store, verified store, staff, the other party), each
  validation error, and each error code of the contract.
- **Guarantee tests** for every hard rule the slice touches (e.g. an unverified store gets `403` on every store
  action; no public endpoint returns an original file, a buyer's identity, an agent or a seller→buyer claim;
  a phone number is never in a public answer).
- `alembic upgrade head`, `downgrade -1`, `upgrade head` again, `alembic check` = no changes.
- The routes match the contract exactly (the saved `openapi.json` does not change after the agents' work,
  except where the lead changed the contract).
- No mock, no `TODO` left in a code path, no hard-coded list or threshold (lookups and settings), every
  background job through the outbox, every time in UTC, every error in the `{error: {code, message}}` shape.
- The demo seed runs from empty without an error and shows the new data.

### Frontend (exactly like the drawing)
- `pnpm check` (typecheck + lint + unit) green; the browser flow of the page green against the real backend
  and the seed.
- **Visual comparison with the drawing** (`scripts/visual-compare`, section 5) at 1440 px: dark, light, and
  each drawn state; the lead looks at every pair and lists the differences; the agent fixes them once.
- Every colour, radius, shadow and timing from `src/styles/tokens.css`; contrast checked in light mode
  (text ≥ 4.5:1); `prefers-reduced-motion` shows the finished still state; no content hidden behind motion.
- Every string in `messages/{fr,ar,en}.json` (French from the drawing word for word; Arabic and English
  written and checked); `/ar` right-to-left looked at.
- Real controls only: real upload, real data, real states (empty, loading, locked, error) from the API;
  nothing faked, no placeholder text left.
- Feature rules of `docs/frontend-architecture.md`: one folder per feature, no import of another feature's
  internals, lists as data arrays, the typed client only, errors and `401` handled in the shared client.

---

## 4. The brief every agent gets (short, always the same shape)

```
GOAL      one sentence: what the user will be able to do
OWN       the files this agent creates or edits (nothing else)
CONTRACT  the endpoints / schemas / error codes it uses or implements (paths in openapi.json)
DRAWING   the drawing and the variants to match (preview URLs), its outline (outline.py), the blocks to build
RULES     only the hard rules this job touches, copied in one line each
REUSE     shared pieces that already exist (components, services, filters) — use, don't copy
TESTS     the tests it must add and run (names of the cases), the browser flow if any
DONE      the gates of section 3 that apply, and "report: files changed, tests run with exit codes,
          anything you could not do"
NOT       no new package, no change outside OWN, no design idea of your own, no mock
```

Conventions every brief points to (no pasting): `CLAUDE.md`, `docs/frontend-architecture.md`, the contract,
the outline. Agents read the full drawing only for the block they build (the outline is enough to find it).

---

## 5. Tools that keep it accurate and cheap

- **Contract-first** (section 2): the main protection against drift between agents.
- **`docs/design/generators/outline.py`**: one-page outline of a drawing (seconds, few tokens).
- **`docs/design/generators/map_check.py`**: every endpoint named in the map exists; every gap id defined.
- **`scripts/visual-compare`** (to write in slice 0, small): opens a drawing variant (preview server) and the
  matching app page (with the seed) at the same size and theme, saves both screenshots side by side and a
  difference picture that marks where they differ. The lead reviews pictures, not guesses.
- **Seeded personas** (`/dev/login-as`): every state of every page reachable in one click, for the agents, the
  browser flows and the user's checks.
- **One review round, no reviewer agents** (the earlier lesson: reviews cost 75 % of a night's run).

---

## 6. The sections, one after the other

**Decided with the user (2026-10-02):** we go **section by section** (one slice of `docs/build-map.md` at a
time, with a checkpoint after each). In every section the **lead builds the major screen(s) itself**, while
helper agents build the backend services and the other pages **at the same time**. So the lead is never idle
and no single page holds the rest back.

Model: **O** = Opus, **S** = Sonnet. "Ask first" = questions settled at step 1 of the section.

| # | Section | Lead builds (contract, demo data, **major screen**, review, join) | Backend agents (parallel) | Other pages, by agents (parallel) | Ask first |
|---|---|---|---|---|---|
| 0 | **Frame** | **the app frame** (left menu, top bar, account menu, guard), counters endpoint, `visual-compare` | — | — | route names |
| 1 | **Store verification** | **`/start`** (verification window, lock, Mise en route, open screen) | Store born here + e-mail code + verification (O) · Gate + status + set-up + open (O) · Details, hashtags, real shop, categories, governorates, zones (S) | Sign-up extended (S) | a store born here never expires? |
| 2 | **Public disputes** | **dispute thread** | Public projection + masking + states (O) · Turns + deadlines + follow (O) · Public feed + thread + store list (S) | — | turns per side |
| 3 | **Home** | **home** (Litiges + Communautés views, right column) | "À vous" + 7 days + week counters (S) · Communities extras (S) | — | "À vous" version, filter row |
| 4 | **Vérifier** | **Vérifier** | Report rows, timeline, recent checks, share link (S) | — | — |
| 5 | **Claims** | **claim window** | Duplicate allowed, drafts, reporter masking, helper, counters (S) · Shared dispute post, follow post, attachments, mentions (S) | Mes litiges (S) · Post page (O) | drafts on device or account |
| 6 | **Catalogue** | **Marché view + product window** | Categories + products + variants + jobs (O) · Listing + search + by photo (O) · Comments, "comme sur la photo", restock (S) | Product editor window (O) · Mise en route step 4 (S) | — |
| 7 | **Orders** | **ordering steps** | Basket + order + states + timers + consent + limits (O) · Conversations (O) · Reviews + "how it went" + carrier adapter (S) | Mes commandes (O) · Messages (O) · Dashboard › Commandes / Préparation (S) | missed delivery, delays, `orders` table, review criteria, carrier adapter |
| 8 | **Pages** | **store page** | Store page + facts record (O) · Buyer profile + record (O) · Settings + sessions + export (S) · Tickets (S) · Saved (S) | Buyer profile (O) · Settings incl. › Boutique + ticket window (S) · Enregistrés (S) | pins, settings rules, profile switch, "Remplir depuis ma page" |
| 9 | **Dashboard** | **dashboard frame + Aujourd'hui** | Queue of the day + search (S) · Analysis + audience (S) · Market + watch + stock (S) | Analyse, Marché (O) · Produits list, Livraison, Réputation, Réglages (S) | — |
| 10 | **Moderation** | draw the screens with the user first; contracts; review | per queue (S) | moderator screens (S) | the whole section |
| 11 | **Demo** | full seed, demo script, final run | — | phone versions (S; O for the home) | demo storyline |

**Major screens built by the lead (10):** frame, `/start`, dispute thread, home, Vérifier, claim window,
Marché + product window, ordering steps, store page, dashboard frame + Aujourd'hui.
**Built by agents (and reviewed by the lead with the same gates):** sign-up extension, Mes litiges, post page,
product editor, Mes commandes, Messages, buyer profile, settings + ticket window, Enregistrés, the other
dashboard tabs, moderator screens, phone versions.

## 7. Checkpoints and cost

- After every slice the lead stops, reports in a few plain lines, gives the links (dark / light / Arabic),
  and waits. Nothing of the next slice starts before the user's word.
- Commits: at each checkpoint, when the user says "commit" (and "push").
- Rough cost: small slices (0, 4) a few hundred thousand tokens; large slices (1, 2, 6, 7, 8) about 1.5–2.5
  million each with agents. The lead tells the user the estimate before each slice and checks the usage
  limit first.

## 8. If something goes wrong

- A gate fails after one fix round → the lead fixes it or reassigns it (Opus), and says so in the report.
- A drawing turns out to be unclear or impossible as drawn → stop that part, ask the user with a short
  choice; never improvise a design.
- A hard rule and a drawing disagree → the hard rule wins; tell the user.
- The usage limit is close → finish the current agent's job, stop new ones, report what is done and what is
  left.

## 9. Progress (update at every stop)

**2026-11-03 — the staff console finished.** The console e2e runs green on the isolated copy (3 passed, a new
test for the administrator's "Comptes staff"); checked in Arabic and in light mode by screenshots: the avatars of
the other members used a gradient token as a colour and vanished in light mode (now a background image), the
e-mail line is isolated left-to-right, an account without a nickname shows only its e-mail, the sign-in card is
420 px. `pnpm check`: typecheck and lint clean, 2,765 unit tests passed, one sign-up test timed out under load and
passes alone (26/26).

**2026-10-17 — the internship report (`docs/report/`).** A LaTeX report that copies the look of the school's
reference report rule by rule (`docs/report/STYLE.md`: Times 12 pt, A4, the cover, the signature page, the chapter
pages, the running heads, the tables). It has 5 chapters and six sprints, 34 UML diagrams from PlantUML
(`uml/src/`), 86 references and screenshots of the real demo (`screens/c*.md`). It is built with Tectonic
(`build.ps1`, Linux `build.sh`), and `tools/overleaf-zip.ps1` (Linux `.sh`) packs it for Overleaf. Red placeholders wait for the user: the company,
the supervisors, the dates and the dedication names. Questions are in `docs/report/QUESTIONS.md`.
- **The defence slides** are `docs/defence/index.html`: 22 slides that work offline, with a PDF copy made by
  `export-pdf.mjs`.
- **The backup demo film** is recorded by `frontend/scripts/demo-video/`: 16 scenes, 16:47, chapters in
  `data/demo-video/chapters.txt`. Re-run it after the demo-day seed (README there).
- **A bug the recording found, fixed:** a click on the claim window's drop zone pulled the window up by about 340 px.
  Window frames now use `overflow: clip`, and a new e2e test covers it.

**2026-10-16 night — rehearsal, the guide, motion (pushed 9bca032).** A rehearsal of the whole demo script by six
helpers (Sonnet) in a real browser found 4 blockers, 34 visible and 66 small problems and 20 out-of-date script lines;
all were fixed or answered (the review on an order-book order, the late answer and a store-filed claim's roles, photo
facts on posts, the product window's order bar, a label word on Vérifier, proxy 500s, profiles with a dot, right-to-left
isolation, counts, wordings, real photos instead of drawn ones, masked spans in public disputes, ready files for a live
claim in `data/demo-live/`) and `docs/demo-script.md` was brought up to date. Built at the user's request: the guide
"Premiers pas" on backend, website and app (`docs/contracts/guide.md`, decision "The guide 'Premiers pas'", migrations
0055-0056; demo personas see it, `guide_auto_start` turns it off) and one motion language for every page change and
every window on the website and in the app; the website's fonts are served by the site (no internet needed to build).
Checks: backend 3420, website 2411 + e2e 422, app 911 + flows 28. **Left for the user:** as before (Android SDK licence,
WhatsApp / gateway credentials, EAS + Firebase), a Gemini key when there is one.

**2026-10-16 — the phone app and every hole, done and pushed (fbfd5ca).** The phone app `mobile/` (Expo SDK 57,
rules in `mobile/CLAUDE.md`, choices in `docs/phone-app-choices.md`) has every website feature. The holes found that
day were decided (`docs/decisions.md` "The holes' product decisions": stores born here and stores with pages
elsewhere get the same tools and the same weight of facts) and built on the backend, the website and the app:
evidence strength levels, a store's linked pages, the store Safa Créations born here, real demo photos, more posts and
public disputes, Mes preuves + the in-app recorder (`/proofs`), staff "Identités" and "Rapports acheteurs" (watermark
tracing), the directory `/stores`, the footer pages `/rules` `/privacy` `/help`, the message box in an order, the
Tayara listing's seller, ffprobe video metadata, real sign-in codes (WhatsApp / Android gateway, credentials empty),
the app's push / files / screenshot blocking / shares. Migrations 0047-0054; the demo database and the e2e copy at 0054,
re-seeded, snapshot retaken. Checks: backend 3379 passed; website `pnpm check` 2266, e2e 411; app jest 846, flows 27.
**Left for the user:** the Android SDK licence (`mobile\scripts\android-setup.cmd`), WhatsApp / gateway credentials in
`.env` for real codes, the EAS project id + Firebase for push (`mobile/README.md`). Open: iPhone `.mov` recordings
(`docs/open-questions.md` "Phone app").

**2026-10-07 — slice 10 (the moderator pages) done.** No drawing: built in the look of "Ma boutique" at the user's
request. `/moderation` with twelve sections in `src/features/mod-*` (overview, claims, evidence, appeals, tickets,
accounts, communities, Marché, reviews, stores, AI, system), every staff route of the API reachable; the frame
`ModerationFrame`; demo data in every queue (`app/demo/moderation.py`) and an `admin` persona. Also the night's
backend: fewer SQL statements per route (settings read once per session, batched parties / reply times / photo
matches; budget test), indexes (migration 0043), the AI reasoning brief with its rules fallback, name boxes on OCR
words. Built by helper agents (11 builders, then 11 finishers, one area each), shared parts by the lead. Choices and
what the backend still owes: `docs/open-questions.md` "Slice 10". **Next:** the phone versions, the backend notes of
slice 10.

**2026-10-07 — section 9c (what the drawings show and the build had left out) done, waiting for the user's
checkpoint.** Contract: `docs/contracts/section-9c-drawn-gaps.md`. Schema by the lead (migrations 0041: product delivery
terms, view totals, parcel photo, order channels; 0042: reviews as drawn + the evidence kind `conversation_record`),
backend by nine Sonnet helpers (A commerce, B numbers, C small gaps, D more drawn gaps, E reviews, F older items, G
the demo, H video evidence, I the Avis tab), the screens by the lead: the Commandes board (five columns, filters, bulk
bar, packing mode with the parcel photo, "+ Commande hors Marché", "Relancer sur WhatsApp"), the guided tour, "Vous et
votre catégorie" (and the Marché median on the reply tile), the store-wide default preparation delay, products
shared in community posts (big / mini), the Marché's photo search, "Suivies" and right column, "Pour vous" and the
subjects filter, "Suivis" in Mes litiges with who each dispute is about, the store's facts and the thread inside an
order, last message + unread, the tracking fix, "Je ne serai pas là", the store's cancel and "Refusé par l'acheteur",
FAQ proposals, reviews as drawn (form, filters, utile) on the store page and Réputation, the owner's tiles and preview,
"Afficher le numéro", "Retirer tout ce qui n'est plus en vente", the saved page's grid / list. Choices taken:
`docs/open-questions.md` "Section 9c" (some need the user: notices now going outside the app, a freed number, the
older ratings). Checks: backend full run 2794 passed + the 2 fixed tests (9 passed in their file), ruff clean;
`pnpm check` 1597 unit tests, exit 0; e2e on the isolated copy 166 passed, 37 skipped, 3 flaky passed on retry, the 4
failures were test-side and pass now (27 passed in their files). Visual compare: Commandes board 39 % (data), Marché ›
Prix 28 %, Réglages 21 %, store page 52 % (the header: cover height fixed after). **Then the same night:** part J (one inbox in Ma boutique › Messages, `/dashboard/inbox`, DSH-3) and part K (the
proposed delivery day, the store sets the expected day), the set-up's editors in place (OQ 55 / 65), settings rows
(motion, per-channel switches, SMS code), the saved page grid / list, the store cover. **Next:** the moderator screens
(draw first, with the user), the phone versions.

**2026-10-06 — section 9b ("Ma boutique": Analyse, Audience, Marché, Veille, Stock, Sorties) done, waiting for the user's
checkpoint.** Schema by the lead (migration 0040), backend by two Sonnet helpers, the screens by the lead, each compared
with the drawing (Analyse and Marché › Prix rebuilt to the drawn layout). "Ma boutique" now has all nine tabs. Checks:
backend full run 2558 passed, exit 0; `pnpm check` 1594 unit tests, exit 0; e2e on the isolated copy 153 passed, 37 skipped, exit 0; visual compare: Analyse 25 %, Marché › Prix rebuilt to the drawing. Decisions: "Build section 9b"; questions 71-77. Next: slice 10 (moderator screens: draw first).

**2026-10-06 — section 9a ("Ma boutique": Aujourd'hui, Livraison, Réputation, Réglages) done, waiting for the user's
checkpoint.** Schema by the lead (migration 0039), backend by two Sonnet helpers (A: the queue of the day, the search
bar, the automatic rules and their effects, the Monday summary; B: the delivery board, "payé" / "revenu", reputation by
month). The screens by the lead: one shared frame for every tab (`DashboardFrame` in the shell; Produits and Commandes
moved to it), `src/features/dashboard` (Aujourd'hui, Livraison, Réputation, Réglages). At the join: "confirmer toute
seule" kept off in the demo seed (the order e2e confirms by hand), a flaky sign-up countdown test made tolerant.
Checks: backend full run 2392 passed, exit 0; `pnpm check` 1594 unit tests, exit 0; e2e on the isolated copy 151 passed, 37 skipped, exit 0. Then Aujourd'hui reworked to the drawing (the user: "not finished"): glance + tab counts routes and their tests (6), visual compare from 28 % to 15 % different, the dashboard / orders / catalogue e2e 15 passed, `pnpm check` 1594, exit 0. Decisions: "Build section 9a"; questions 60-67. Next: 9b (Analyse, Audience, Marché, Veille, Stock).

**2026-10-06 — section 8b-2 (hidden accounts, data, deletion, a store's settings) done, waiting for the user's
checkpoint.** Helper A's missing parts finished by the lead: the deletion tests (`tests/db/test_account_data_deletion.py`:
the request, a sign-in cancels it by password or SMS, past the date no sign-in, the nightly job deletes and keeps what
must stay, the number cannot sign up again, a store owner closes first), the export test fixed (it ran the job inside the
open dispatch and hung), the demo scene "Step 30" (`app/demo/account_data.py`: Amira hides the promo store's owner) with
its seed check. Screens: a paused / closed store in the basket and on the ordering page, the store page's state band and
business number, "Votre compte est revenu" after a sign-in that cancels a deletion; a flaky sign-up unit test made to wait.
Checks: backend full run 2279 passed, 1 failed (test pollution: `test_dev_reference` switched a claim type off and never back; fixed, the two files pass together in one worker); `pnpm check` 1589 unit tests, exit 0; e2e on the isolated copy 141 passed, 37 skipped, 2 flaky (the Marché's delivery total, the phone sign-up), exit 0. Decisions: "Build section 8b-2"; questions 52-59. Next: slice 9 ("Ma boutique": the other tabs).

**2026-10-05 — stopped by the user in the middle of section 8b-2 (finished on 2026-10-06, see the entry above).** Sections 2 → 8c are
done, checked and committed (see their notes below). Section 8b-2 (ACC-7 hidden accounts / data export / account
deletion, ACC-8 a store's settings; contract `docs/contracts/section-8b2-settings.md`) is about 80 % built. The lead's
raw notes of the whole run: `docs/build-notes/2026-10-05-run/` (`settings2_notes.md` = this section).

*State of 8b-2 when stopped:*
- **Schema (lead), done:** migration 0038 (`user_hides`, `data_exports`, `users.deletion_requested_at` /
  `deletion_due_at` / `deleted_at`, `store_details.show_phone_without_click` / `public_questions` / `daily_summary`),
  tested up / down / up, `alembic check` clean. The e2e database `trustlink_e2e` is at 0038; **the dev database is not
  migrated** (run `uv run alembic upgrade head` in `backend/` when you want it).
- **Part B, a store's settings (helper B), done** (63 tests): `GET|PATCH /me/store/settings`, `POST /me/store/pause`,
  `/resume`, `/close/start`, `/close` (SMS code + typed name), `/reopen` (30 days); paused stores stay on the Marché but
  basket and order answer `409 store_paused` (`store_closed` once closed: off the Marché, basket lines removed, the
  store page stays public with facts, reviews, disputes); `orderable` on cards and the product window,
  `public_questions` (off → `403 public_questions_off`), `business_phone` on the public store page when the switch is
  on; the morning summary `store.daily_summary` (hourly job at :05, sends at the Tunis hour of
  `store_daily_summary_hour` 8); seed scene "Step 31" (`app/demo/store_settings.py`). Its six own choices are in
  `docs/build-notes/2026-10-05-run/settings2_notes.md`.
- **Part A, account data (helper A), mostly done, stopped mid-way:** `GET|POST /me/hidden-accounts`,
  `DELETE /me/hidden-accounts/{nickname}`, `GET|POST /me/data-export`, `POST /me/deletion`; services in
  `app/services/account_data/`; the hide filter in the community feed, comments, search, "for you", product comments
  and the bell; a sign-in during the 14 days cancels the deletion (`TokenOut.deletion_cancelled`); sign-up with a
  deleted account's number → `409 phone_account_deleted`; worker jobs registered. `account.data_export_ready` is bell-only (in `OUTSIDE` of `test_preferences.py`). **Missing:** (2) the demo seed "Step 30" (Amira
  hides one community member); (3) tests of the deletion (request, cancel on sign-in, the daily job that finishes it,
  `401` after) — `tests/db/test_account_data_export.py` and `test_account_data_hides.py` exist, check they pass;
  (4) read the export and deletion jobs once (the helper was writing the export tests when stopped).
- **Frontend (lead), built:** the settings page per audience (`sectionsFor("buyer" | "store")`: a store gets
  "Boutique" and "Vente et livraison"), `PrivacyExtras.tsx` (hidden accounts, "Mes données" with polling, the
  sensitive zone: delete the account / close the store with an SMS code / reopen), `StoreSections.tsx` (Boutique with
  the business-number change, pause; Vente et livraison; the store's privacy lines; the morning summary row), the
  Marché (`orderable` false → no basket, a line instead; public questions off → "Écrire à la boutique"), words in
  `src/features/settings/messages/settings-2.json` (+ 16 error codes). Client regenerated. e2e
  `e2e/settings-store.spec.ts` written, **not run yet**.

*Checks at the stop:* `pnpm check` 1588 unit tests, exit 0; ruff clean; backend full run 2270 passed, 2 failed, 2 errors — all four in Part A, fixed right after (the export test helper ran the job inside the open dispatch transaction and hung; two URLs in its setup; the kind below): `test_account_data_export.py` + `test_account_data_hides.py` 18 passed, `test_preferences.py` 57 passed (no second full run).

*To finish 8b-2 (in this order):*
1. Finish Part A (the "missing" points above), its tests in lane l2, then one full backend run.
2. Basket and checkout: show a group blocked by `store_paused` / `store_closed` (`market/components/BasketPanel.tsx`,
   `checkout/components/CheckoutScreen.tsx`, like `first_order_pending`), words from `errors.codes`.
3. Store page: show `business_phone` (a card in `store/components/StoreSide.tsx`) and the closed state ("Fermée", no
   shop part). There is no public "show the number on a click" route: the number shows only when the switch is on.
4. Sign-in: when the answer has `deletion_cancelled`, say "Votre compte est revenu" on the welcome screen
   (`signin/components/card/PasswordTab.tsx`, `sms/SmsTab.tsx` → `onSignedIn`).
5. Re-seed the e2e copy, rebuild web-e2e, run all e2e (incl. `settings-store.spec.ts`), one full backend run,
   `pnpm check`, live look at `/settings/*` as `buyer_amira` and `chic_owner` (light mode too).
6. Docs: build-map ACC-7 / ACC-8 ticks and the settings rows, decisions "Build section 8b-2", open questions 52+
   (sign-up with a deleted account's number → 409 and a moderator frees it; the export is JSON only, no files; no
   public number-on-click route; delay / rules / ready replies stay in "Ma boutique › Réglages" (slice 9); helper B's
   six choices), demo-script steps 38-39 (+ seed steps 30 / 31), the `settings` row of frontend-architecture,
   CLAUDE.md.

Then slice 9 ("Ma boutique": the other tabs) per `docs/build-map.md`.

**2026-10-05 — section 8c (saved page) done, waiting for the user's checkpoint.** Schema by the lead (migration 0037),
backend by two Sonnet helpers (A: the saved things of every kind, lists, notes, "seen", the menu counter; B: price and
search alerts, saved searches, a store's "Prix à suivre" and weekly saves). The page by the lead: `/saved`
(`src/features/saved`), plus the dispute page's "Suivre" / bookmark (one follow row) and the Marché's "Enregistrer la
recherche". Checks: backend full run 2193 passed, exit 0; `pnpm check` 1587 unit tests, exit 0; e2e on the isolated
copy 137 passed, 35 skipped, exit 0. Decisions: "Build section 8c"; questions 47-51. Next: 8b-2 (store settings, export,
deletion), then slice 9.

**2026-10-05 — section 8b (settings page) done, waiting for the user's checkpoint.** Schema by the lead (migration 0036),
backend by two Sonnet helpers (A: account changes, sessions, the sign-in alert; B: notification groups applied by
`notify_user` and the senders, quiet hours, saved addresses). The page by the lead: `/settings/[section]`
(`src/features/settings`) with seven sections, "Mes tickets" included. Join fixes by the lead: a test that left a
lookup row switched off (polluted other tests), types, the e-mail code step and the link's auto-confirm, a short name
shown unmasked, the known groups as data. Checks: backend full run 2046 passed, exit 0; `pnpm check` 1587 unit tests, exit 0; e2e on the isolated copy 128 passed, 34 skipped, exit 0. Decisions: "Build section 8b"; questions
43-46. Next: 8b-2 (store settings, export, deletion), 8c (saved).

**2026-10-05 — section 8a (store page and buyer profile) done, waiting for the user's checkpoint.** Schema by the lead
(migration 0035), backend by two Sonnet helpers (A: the store page SPG-1…6 with the facts record, the showcase, search,
reviews, disputes, notify-me, the owner's display; B: the buyer profile ACC-1, ACC-2 with her record shared with 7a's,
who looked, a store's watermarked view). Every page by the lead: `/stores/[slug]` (`src/features/store`),
`/profile/[nickname]` (`src/features/profile`), links from Messages and orders, VER-5 in Vérifier. Join fixes by the
lead: names in three languages, the session awaited before loading (a reader saw "Suivre" when following), explicit
"now" for relative times, the phone layout of the profile's bar (`lib/use-narrow`), a split plural. Checks: backend full run 1846 passed and 1 OpenAPI guard failure (two new names clashed: fixed, the touched tests rerun 143 passed); `pnpm check` 1581 unit tests, exit 0; e2e on the isolated copy 121 passed, 32 skipped, the frame spec fixed (its regex lost an escape) then 7 passed. Decisions: "Build section 8a"; questions 36-42. Next: 8b (settings + Mes tickets), 8c (saved).

**2026-10-05 — section 7b (messages and tickets) done, waiting for the user's checkpoint.** Schema by the lead
(migration 0034), backend by two Sonnet helpers (A: conversations MSG-1…6, the closing timer, reply time, the
conversation in the order record; B: tickets TKT-1 with "which one", proofs, linked content reports, the staff queue
and message removal). Every page by the lead: Messages `/messages` (`src/features/messages`), the ticket window
(`src/features/shell/tickets`, account menu + "Signaler"), "Écrire à la boutique" in the product window, "Messages
avec …" on the order page. Join fixes by the lead: a schema name clash (OpenAPI), ticket proofs never reusable in a
claim, buyers shown as "@nickname", the frame's height, text typed during a send kept. Checks: backend full run 1707 passed, exit 0; `pnpm check` 1570 unit tests, exit 0; e2e on the isolated copy 110 passed, 31 skipped, 1 flaky (phone sign-up, passed on retry). Decisions: "Build section 7b"; questions 29-35. Next: slice 8 (store page, buyer profile, settings,
saved).

**2026-10-05 — section 7a (orders on the Marché) done, waiting for the user's checkpoint.** Section 7 split: 7a orders,
7b messages + tickets. Schema by the lead (migration 0033: order states as a lookup, `orders.source` book / market,
delivery + encrypted contact + consent + timestamps, order lines, basket lines, contact views, `order_record`
evidence; `services/order_flow.py`, one state machine for both kinds), backend by two Sonnet helpers (A: basket,
ordering, buyer's orders, order record PDF; B: store's orders, contact, packing, timers, demo orders). Every page by
the lead: the basket panel and "Commander" in the product window (`src/features/market`), the ordering page
`/checkout` (`src/features/checkout`, bare page in its own tab), Mes commandes `/orders`, one order `/orders/[id]`
(both sides) and "Ma boutique › Commandes" `/dashboard/orders` (`src/features/orders`); bell words for order and
product notifications. Live checks against the drawings found and fixed: the steps moved by themselves while typing,
options in stock per value but not per combination, the popup blocked after an await, "how it went" shown too
early, the list's missing counts / tracking box / quick answer. Checks: backend full run 1566 passed, exit 0; `pnpm
check` 1559 unit tests, exit 0; e2e on the isolated copy 103 passed, 28 skipped, 1 flaky (phone sign-up, passed on
retry). Decisions: "Build section 7a"; questions 22-28. Next: section 7b (messages, tickets).

**2026-10-05 — section 6 (catalogue and Marché) done, waiting for the user's checkpoint.** Schema by the lead
(migration 0031 + 0032: a draft may have no price), the shared hashtag key and the product test factory; backend
by two Sonnet helpers (A: the store's catalogue CAT-1…5, CAT-10, step 4, the parcel supplement; B: the Marché
CAT-6…9, COM-4, Marché moderation queue, the demo seed with 16 products in 6 stores); at the join the lead wired the
parcel size into the totals, the catalogue's cron, product photos in the image embedding. Every page by the lead:
the Marché `/market` + product window (`src/features/market`), "Ma boutique › Produits" `/dashboard/products` +
the product window (`src/features/catalogue`), "Créer mon premier produit" in set-up, the home's switch gains
"Marché"; shared `PriceTag`, `ProductPhoto` (tint + category icon), `lib/money`, `lib/governorates`,
`uploadMedia`. Live checks against the drawings found and fixed: the window's scroll, the price history order,
the editor's autosave of the stock (now flushed before publishing or closing), phones (steps as a row, publish
and close reachable). Checks: backend full run 1437 passed, exit 0; ruff clean; `pnpm check` 1552 unit tests, exit
0; e2e on the isolated copy 64 passed, 4 skipped (desktop + phone). Decisions: "Build section 6"; questions 18-21.
Next: section 7 (orders, messages).

**2026-10-05 — section 5 (claims) done, waiting for the user's checkpoint.** Schema by the lead (migrations
0029: drafts, views, dispute follows, reporter masks, shared-dispute posts, post follows, comment mentions;
0030: one open claim per incident), backend by two Sonnet helpers (A: CLM-1…5 + THR-5; B: COM-3, COM-6), the
three pages by the lead: Mes litiges `/disputes` (`src/features/my-disputes`), the claim window
`/disputes/new` (`src/features/claim`), the post page `/posts/[id]` (`src/features/post`). Checks: backend
full run 1243 passed, exit 0; ruff clean; `pnpm check` 1536 unit tests, exit 0; e2e claims + post + dispute +
home + verify + frame: 46 passed, 4 skipped (desktop + phone) on the isolated copy; visual compare with
disputes-desktop, claim-desktop (the drawing is a window over the page, the app a page) and post-desktop
(question) close. Decisions: `docs/decisions.md` "Build section 5"; questions 12, 14-17 in
`docs/open-questions.md`. Next: section 6 (build map slices).

**2026-10-05 — section 4 (Vérifier) done, waiting for the user's checkpoint.** One helper (VER-1…4, migration
0028: report rows, timeline, my checks with "what changed", share codes; the store's `profile_id` and `name`);
at the join the follow rule (a verified owner, no page needed). The page `/check` (`src/features/verify`) by the
lead. Checks: `pnpm check` 1525 unit tests, exit 0; e2e `verify.spec.ts` + home + dispute + frame: 38 passed,
4 skipped (desktop + phone) on the isolated copy; full backend run 1178 passed, exit 0; ruff clean. Next: section 5.

**2026-10-05 — section 3 (home) done, waiting for the user's checkpoint.** Schema by the lead (migration
0027), backend by two Sonnet helpers (HOME-1…7: À vous, agenda, week, store news, store brief, not
interested / why, tours; COM-1, COM-2, COM-5: proposals, animateurs, a community's week, subjects, for you),
at the join the feed card's extras (first proofs, the store's first words, `mine`); the page `/home`
(`src/features/home`) by the lead: both views and both right columns. Also: a claim needs a photo
(`claim_min_photos`, user's note). Checks: backend full run 1155 passed, exit 0; `pnpm check` 1521 unit
tests, exit 0; e2e `home.spec.ts` 12/12 + `dispute.spec.ts` + `frame.spec.ts` on the isolated copy; visual
compare with home-desktop close. Questions collected in `docs/open-questions.md`. Next: section 4 (Vérifier).

**2026-10-05 — section 2 (public disputes) done, waiting for the user's checkpoint.** Backend: the
three public states, one projection (masked text, moderator-confirmed masked files), the public feed /
thread / proof / store and company endpoints, case numbers, the author's preview (2a); thread turns with
deadlines, the ajout, caps, the overdue job, settlement rights (2b); at the join: the store and the appeal
window on the parties' claim, the turn's clock on the public thread, migration 0026 (answer window 10 days
for claim types), the seed's entries back-dated. Frontend: `/disputes/[id]` (`src/features/dispute`):
band + folded card, thread, composer with public preview, ending + appeal, outside reader, proof viewer;
claim id → originals, case number → public. Checks: backend full run 1046 passed + the 2 tests whose
expectations the new rules changed, fixed and re-run green; `pnpm check` green (1509 unit tests); e2e
`e2e/dispute.spec.ts` 8/8 (desktop + phone) on the isolated copy; visual compare with dispute-desktop
(guest, contested) close. Decisions: `docs/decisions.md` "Build section 2". Next: section 3 (home).

**2026-10-05 — section 2 (public disputes) started.** Contract: `docs/contracts/section-2-public-disputes.md`
(public states replace "established reporters": Non vérifié when every required automatic check passed,
Revue finale, Vérifié par un modérateur; one projection service; masked text and masked file copies;
public feed / thread / evidence / store-disputes endpoints; case numbers). Run in order, one helper at a
time (usage): 2a public side (backend, one Opus helper) → 2b thread rules (turns, deadlines, follows) →
2c the page `/disputes/[id]`. Turns per side: 3 (setting, the user may change it). Full test runs only
at the join (user, 2026-10-05: no full run now).

**2026-10-03 — section 1 (store verification after sign-up) done, waiting for the user's checkpoint.**
Backend: stores born here (profile on `trustlinktn`, e-mail link or 6-digit code = verification, never
re-checked, name guard, order cap), verification kind on every store answer, `GET /me/store` (where the
store stands, what is locked), details + delivery + quote + store lists, skip the first product, open, the
QR code, the moderator's decision in the bell. Frontend: the sign-up's two kinds of store with the real
screenshot upload; `/setup` (stations, lock, verification window, Mise en route with the live copy of the
page, open screen). Demo seed: open stores have their details, two new demo stores (scenario 18). Checks:
backend unit + integration green, `pnpm check` green, e2e green on an isolated database (`docs/decisions.md`
"Build section 1"), visual compare vs start-desktop (locked, review, set-up dark + light, open). How it ran:
six helper agents (four Opus, two Sonnet: details/delivery, sign-up), every report reviewed; found at the
join: logos deleted by the nightly media cleanup, rename bypassing the name rule, the window unmounting on
success, saves arriving out of order, a production prefetch storm; all fixed with tests. **Open:** the
user's re-seed of the dev database; the words to review (decisions "Build section 1"). **Next: section 2.**

**2026-10-03 — section 0 (app frame) done.** Backend `GET /me/counters`
(NTF-1, 12 tests); frontend route groups `(site)` / `(app)`, `src/features/shell` (AppFrame, Rail,
AccountButton, Bell, AppPage, AppTabBar), the URL names, `/home` (frame + title), `e2e/frame.spec.ts`;
`scripts/visual-compare.mjs` (by a helper agent, reviewed and used: frame vs home-desktop buyer / store /
light, guest vs dispute-desktop guest). **Open:** the dev database still has the old demo seed (no
nicknames, no account types): re-seed with the user's admin number, then the sign-up e2e "taken nickname"
passes again. **Next: section 1 (store verification).**

*History — 2026-10-02, evening:* the build had not started; everything before it was committed.

What section 0 must do first (found while reading the code, nothing changed yet):
1. **Split the frontend into two route groups.** Today `src/app/[locale]/layout.tsx` mounts the landing's
   chrome (SiteHeader, SiteFooter, MobileTabBar, AssistantBubble) around **every** page. Keep the providers
   (html, fonts, theme, auth, messages, motion, toaster) in that root layout; move the chrome into
   `src/app/[locale]/(site)/layout.tsx` for the landing, `/sign-in` and `/sign-up`; create
   `src/app/[locale]/(app)/layout.tsx` with the new AppFrame and the sign-in guard for every signed-in page.
   Then fix what lists pages: `src/test/app-pages.ts` (route groups must be stripped from paths),
   `src/lib/routes.ts` `BUILT_ROUTES` + `__tests__/routes.test.ts`, the e2e "unknown paths" scenario, and
   check `not-found.tsx` / `[...rest]` still answer a real 404.
2. **Counters endpoint `GET /me/counters`** (NTF-1), reusing what exists: unread notifications
   (`services/inbox.py` `unread_count`, already in `GET /me`), disputes waiting for my answer (from the
   service behind `GET /me/claims-against`, status awaiting a response), orders to act on (buyer:
   `GET /me/orders` pending confirmation; store: the order book). No messages counter until section 7.
3. **AppFrame** (`src/features/shell`): the left menu of the drawings (8 items, buyer / store / guest,
   badges from the counters), the top bar (language pill, theme toggle, notifications popover), the account
   menu (Paramètres, Contacter un modérateur — hidden until tickets exist —, Se déconnecter). Copy from the
   drawings' shell (`home-desktop.dc.html`: rail, account block, bell popover) and add the routes to
   `src/lib/routes.ts`.
4. **`scripts/visual-compare`**: drawing variant vs app page, same size and theme, side by side + a difference
   picture (Playwright is already installed in `frontend/`).

**Questions still open (ask at the start of the section that needs them):**
- Section 0: the URL names proposed in `docs/build-map.md` section 1 (`/home`, `/verify`, `/start`, …).
- ~~Section 1: does a store born here re-verify?~~ **Answered 2026-10-03: never** (`docs/decisions.md`,
  "Two kinds of store…"). The coded `/sign-up` is behind its updated drawing (two kinds of store, upload,
  copy): section 1 updates it (STO-2, STO-7).
