# HANDOFF — continue here (for Claude Code on another PC)

Read this first, then `CLAUDE.md`, `docs/decisions.md`, `docs/dev-setup.md`.

## Where we are (2026-09-29, evening)
- `main` has everything up to `c7365f4` (audit fixes `73ee8aa` + the communities/AI foundation: migration 0021,
  module skeletons, registration points, deps).
- The **communities module + hybrid AI system** were being built by parallel agents when the work was paused.
  All their work is on the branch **`wip/community-ai`** (not merged into `main` yet).
- The full plan the agents followed (with every late user decision) is in `docs/handoff/build-plan-community-ai.md`.
  Read it: it's the spec. Decisions in it are final (user-approved).

## Status of each part at pause time
(updated at the moment of pausing — see "Pause snapshot" at the bottom)

| Part | Files | Status |
|---|---|---|
| Community core (posts, nested comments, media, reactions, store posts, stolen-photo fact) | app/services/community/{communities,posts,comments,media,reactions,ranking,present}.py, app/api/v1/community.py, community_schemas.py | done + tested |
| Community feed/discovery (7 tabs, filters, suggestions, directory, store page, search) | community/{feed,discovery,search}.py, api/v1/community_feed.py | done + tested |
| Community safety (filters, limits, reports, content queue) | community/{filters,limits,moderation}.py, api/v1/community_moderation.py | done + tested |
| AI core (provider router Gemini→Groq→OpenRouter + cache + budget, prompts, assistant, translate, claim helper, draft reply, caption, summarize) | ai/{provider,prompts,assistant,helpers,budget}.py, api/v1/ai.py | done + tested |
| AI internal models (Derja normalizer, claim_type/accusation/help_intent, training, registry, dashboard) | ai/{internal,training,derja,registry,textmodel,...}.py, ai/data/ | done + tested |
| Fast-track + checks + OCR (RapidOCR) + final review + community AI + watcher | ai/{fasttrack,checks,community_ai,watcher}.py, ocr.py, evidence_processing.py, moderation.py, lookup.py | done + tested |
| Frontend-map gaps (viewable rule, final-review counts/routes, me/sanctions, me/ownership-challenges, notification paging, admin list/dict settings, ratings cursor) | see plan LATE ADDITION 4 | done + tested |
| OpenAPI polish (summaries, response models, operation ids) | all routers | done |
| Docs: frontend API map, report pack, dev setup, decisions | docs/frontend-api-map.md, docs/report/, docs/dev-setup.md, docs/decisions.md | done (map being finalized) |
| Teacher/student router + metrics | ai/router.py, ai/metrics.py | done; wiring into call sites in progress (see docs/handoff/ai-router-wiring.md) |
| Gemini reads evidence screenshots (LATE ADDITION 1) | provider.py images, prompts, checks.py, evidence_processing.py | in progress |
| Community demo data in the seed | app/demo/seed.py, art.py, tests/db/test_demo_seed.py | in progress |
| Guarantee tests (hard rules proven across the API) | tests/db/test_guarantees.py | in progress |
| Integration (handoffs, contracts wired, full tests) | many | in progress |

## Caches and local data on a new PC (nothing to copy except .env)
Everything below is rebuilt automatically (needs internet once, ~1–2 GB of downloads):
| What | How it comes back |
|---|---|
| Python packages (.venv) | `cd backend && uv sync` |
| Docker images (Postgres+pgvector, Redis, SeaweedFS) | pulled on the first services start |
| Database + demo data | `uv run alembic upgrade head` then the demo seed |
| CLIP image model (~340 MB, `backend/data/models`, gitignored) | `uv run python -m app.services.embeddings` (downloads once). Optional shortcut: copy that folder from the laptop |
| OCR models (RapidOCR) | inside the Python package, nothing to download |
| Browser for store checks | `uv run playwright install chromium` |
| Internal AI models | retrained automatically from the training files in git (`app/services/ai/data/`) on first use; stored in the local storage |
| AI answer cache (Gemini/Groq) | per machine, fills up as you use it (only matters for the demo machine) |
| `.env` | **copy by hand** (secrets are never in git) |

## What's left to finish (do these in order)
1. `git status` / `git diff main` to see the state. Run lint: `cd backend && uv run ruff check . && uv run ruff format --check .`
2. Finish anything marked "in progress" above using the plan (`docs/handoff/build-plan-community-ai.md`: LATE
   ADDITIONS 1, 2, 5 and NOTES) and the router wiring guide (`docs/handoff/ai-router-wiring.md`).
   If `docs/handoff/prereview.md` exists: fix its real findings.
3. Full tests (fast, 3 workers): `cd backend && uv run pytest -q -n 3` then
   `TEST_REDIS_DB=7 uv run pytest -m integration -n 3 -q > /tmp/it.log 2>&1; echo exit=$?` — fix until exit 0.
   `uv run alembic check` must say "No new upgrade operations detected."
4. Demo seed: `uv run python -m app.demo.seed --yes-wipe --admin-phone "<your number>"` must pass; it should show the
   community world (communities, posts in Derja/Arabizi/French, nested replies, accepted answer, Chic store posts
   with prices/photos, a stolen-photo flagged post, content queue items), trained AI models (≥2 versions of
   claim_type), a fast-tracked claim waiting for final review, a watcher alert, notifications.
5. Docs: demo-script.md (new scenarios: communities feed + filters, stolen photo flagged, accusation blocked →
   "file a claim", AI fast-track + final review, AI dashboard learning, assistant, watcher), project-context.md
   (communities, AI system, feed ranking, anti-abuse), CLAUDE.md (hard rules + current step), README/.env.example
   (GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, COMMUNITY_ENABLED, AI_ENABLED).
6. One review of the whole diff (privacy, no labels, AI never decides, reactions never touch trust), fix, then
   merge `wip/community-ai` into `main` and push.

## After that: the frontend (step 7)
- Discuss the DESIGN with the user first (they will brainstorm the palette; never Tunisian folklore themes;
  social-media feel; desktop main + phones; per-role spaces; guided tour after sign-up).
- Build it with many parallel agents (pages are independent) on `docs/frontend-api-map.md`.

## Pause snapshot (2026-09-29 ~22:00, laptop → cloud / big PC)
State of the tree when paused (branch `wip/community-ai`):
- DONE and tested: the 6 builders (community core/feed/safety, AI core/internal models/fast-track+watcher), the
  audit-gap helpers, OpenAPI polish (196 paths), docs (frontend-api-map.md, report pack in docs/report/,
  dev-setup.md, decisions.md), Gemini evidence reading (LATE ADDITION 1), community demo data in the seed
  (6 communities, 20 posts, 56 comments, accepted answers, store posts, reposted-photo fact, content queue),
  11 guarantee tests (all pass), teacher/student router + metrics + wiring (assistant, claim helper, accusation
  flags, fast-track, GET /ai/admin/router).
- STOPPED MID-WORK (continue these):
  1. Integration agent: was running the full suite and fixing (its last full run had 1 failure). Leftovers:
     NOTES 7 and 8 in docs/handoff/build-plan-community-ai.md (conftest AI network guard + router.reset(),
     wrap the remaining low-risk tasks with run_task(teacher=None), AiChecksOut route info, test_ai_core
     feedback filter, moderator evidence "reading" exposure, demo-script Step 12 + promo_owner account).
  2. 3 fixers for the early review (docs/handoff/prereview.md, 13 findings): they had just started (~2–5 min).
     Split: community (#1 display_name HIGH, #3, #6, #11, #12 — files me.py, community/present|posts|comments|media.py),
     AI privacy (#2, #7, #8, #13 — ai_dashboard.py, ai/assistant.py, ai/internal.py, assistant prompts),
     AI core (#4, #5, #9, #10 — ai/community_ai|fasttrack|checks|helpers|provider.py, claim-brief prompt).
     Check git diff on those files first: some edits may be half done. `ruff check` currently reports 2 errors in
     app/services/community/posts.py (lines ~37 and ~102) from the interrupted community fixer.
  3. Not started: final demo/docs step (demo-script scenarios for communities + AI, project-context sections,
     CLAUDE.md hard rules + current step, README/.env.example AI keys), final review, merge to main.
- Quick checks at pause: unit tests 169 passed (`uv run pytest -q -n 3`); app imports; OpenAPI 196 paths.
- On the big PC: `git fetch && git checkout wip/community-ai`, copy `.env`, then follow "What's left" above.
  Full DB tests: `TEST_REDIS_DB=7 uv run pytest -m integration -n 3 -q`.

## Cloud session snapshot (2026-09-29, branch `wip/community-ai-jnf9sz`, built on `wip/community-ai` f047518)
DONE here (lint clean, 169 unit tests pass, full DB suite 523 passed):
- All 13 pre-review findings fixed + tested (docs/handoff/prereview.md). Notes: assistant page route must be a
  path only (no `?query`); fast-track records an unclassified claim's type only with the teacher (no key = left
  for the moderator); price fact needs similarity >= 0.35 and a 0.2x-5x price band; AI predictions log is redacted.
- NOTES 7/8 leftovers done (provider network guard + router.reset in tests, low-risk tasks counted, route info
  for moderators, AI reading on the staff evidence view). derja_normalize / queue_priority have no call site
  (no feature uses them) — left as is.
- Docs: demo-script steps 12-17, project-context sections 16 (communities) and 17 (AI system), CLAUDE.md hard
  rules + current step, README/.env.example.
- Seed now also creates: a fast-tracked claim under final review (montres.sousse.demo, buyer_amira),
  claim_type v1 + v2 models, one planned watcher alert (Electro Bizerte spike, last 24 h -> seed shortly
  before the demo). To backdate claim times the seed briefly disables the `claims_guard` trigger inside its
  own transaction (demo seed only).

The 8 DB test failures in the cloud are environmental (proxy blocks the CLIP model download and outside
websites): tests/db/test_images.py (5), test_store_check real-browser tests (2), and test_demo_seed photo count
(3 != 4, needs CLIP). Check them on the big PC.

LEFT (on the big PC):
1. `git fetch && git checkout wip/community-ai-jnf9sz`, copy `.env`, `cd backend && uv sync`,
   `uv run python -m app.services.embeddings`, `uv run playwright install chromium`.
2. `uv run pytest -q -n 3` and `TEST_REDIS_DB=7 uv run pytest -m integration -n 3 -q` -> exit 0;
   `uv run alembic check`.
3. Demo seed: `uv run python -m app.demo.seed --yes-wipe --admin-phone "<your number>"`.
4. docs/decisions.md still says communities/AI are "being built" — update.
5. Merge into `main` and push. Then: design discussion, then the frontend (step 7).

## Big PC session (2026-09-30, `D:\trustlinktn`, same branch)
DONE: setup (uv sync, CLIP model, Chromium), lint clean, **171 unit + 533 DB tests pass (exit 0)**, including
the 8 the cloud couldn't run; `alembic check` clean; demo seed OK (~35 s, all tier checks ok);
`docs/decisions.md` updated; report pack refreshed with the final numbers (numbers.md, traceability.md,
architecture.md).
Two Windows-only bugs found and fixed (with tests):
- **Claim date vs time zone:** the server compared the incident date with the UTC day, so between midnight
  and 1 AM in Tunisia "today" was refused as "in the future". Now the Tunisian day (`app/core/tz.py`,
  shared with the admin charts and AI metrics).
- **Process never exited after face detection:** OpenCV's Windows thread runtime freezes the process at
  exit once a thread that ran `detectMultiScale` has ended (the seed hung after finishing; the worker would
  too). Face detection now runs on one long-lived daemon thread (`imaging.find_faces`).
LEFT: merge into `main` + push, then the design discussion, then the frontend (step 7).

## Drawings session (2026-10-01, big PC, `main`)
Three signed-in screens drawn and revised live with the user; decisions in `docs/decisions.md`
"Signed-in screens design (2026-10-01)". Nothing of them is built in `frontend/` yet.
- `docs/design/home-desktop.dc.html` (v6, 2026-10-01: both feeds in one file). Litiges view: the scan box
  (paste, in-place answer, sticky mini bar), "À vous" v2 (v1 kept behind the prop `avous` = old, the user
  has not chosen yet), the feed as a thread (day nodes, medium dispute cards that open in place, focus on
  the border, J / K / O keys, loading shapes, bottom fog), a right side made for the page. Communautés
  view: composer with the "Litige" mode, post cards, shared disputes, a sidebar. Props `role`, `feed`,
  `account`, `avous`, `visit`, `load`. Every decision is in `docs/decisions.md`, newest sections last
  (from "Communautés merged into the home" to the end).
- `docs/design/verify-desktop.dc.html` (search → scan in place → report as the page; claims list with
  click-through to the thread; En bref with anchors; photo viewer modal).
- `docs/design/dispute-desktop.dc.html` (the thread, v4: top card that folds the big card, two sides
  tinted, turns with labelled rules, proposal block, numbered proofs + viewer, ending block; props
  `viewer` reporter/store/public/guest and `stage` filed/evidence/review/awaiting/unanswered/contested/
  proposal/resolved/decided). The drawing ↔ backend contract and the versions are in `docs/decisions.md`
  ("Dispute thread: drawing ↔ backend contract").
- `docs/design/claim-desktop.dc.html` (the "Déposer une réclamation" window: a modal with its own address;
  props `role`, `state`) and `docs/design/disputes-desktop.dc.html` (Mes litiges, the list; props `role`,
  `state`). Both described in `docs/decisions.md`.
- Communautés: no page of its own. It is the home's Communautés view (`home-desktop.dc.html`, props
  `feed` disputes / community, `role` buyer / store / host): composer always present, shared disputes,
  one community open (header + rules), animateur tools. `communities-desktop.dc.html` was merged into it
  and removed (2026-10-01).
**Preview locally:** `uv run --no-project python docs/design/preview/serve.py` then open
http://127.0.0.1:8765/ — it copies the drawings next to the committed Design-canvas runtime
(`docs/design/preview/support.js`), re-reads them on every page load (edit, then refresh), writes the role / viewer / stage variants (`home-desktop-store.html`,
`dispute-desktop-public.html`, …; the list is `VARIANTS` in the script) and serves them. The generated
html is git-ignored; edit only `docs/design/*.dc.html`. Screenshots are not committed.
- `docs/design/post-desktop.dc.html` (one community post + its answers; props `role`, `post`; first drawing, waiting for the user's feedback).
- **Backend needs of all the drawings:** `docs/backend-todo.md` (one list, in build order).
- **Marché (shop)** decided 2026-10-01 (`docs/decisions.md` "Marché (shop)" … "Marché v4"): drawn inside the home (`home-desktop-market.html`,
  `-market-grid`, `-market-store`): search, feed and grid, product window (a link `#p=p6` opens it), comments, compare.
- `docs/design/orders-desktop.dc.html` (2026-10-01): "Mes commandes" (`orders-desktop-list.html`: full width, parcel-label cards in three sizes
  that open in place) and the page of one order (`orders-desktop.html`: the route, what to do now, the order's messages, right side with the
  amount for the delivery person). Props `role` buyer/store, `view` order/list, `stage` placed … problem. Buyers now have "Mes commandes" in
  the left menu. Decisions: `docs/decisions.md` "Orders" and "Orders v2". Waiting for the user's answer on four delays (24 h for the store to
  confirm, 3 days for the buyer to say "received", 14 days of access to the phone and address, cancel only before confirmation).
- `docs/design/dashboard-desktop.dc.html` (2026-10-01): the store's dashboard "Ma boutique", nine tabs (`dashboard-desktop.html`, `-orders`,
  `-products`, `-products-stock`, `-products-releases`, `-product` (the product window), `-packing`, `-inbox`, `-analysis`, `-market`,
  `-market-watch`, `-market-tags`, `-delivery`, `-delivery-transit`, `-delivery-cash`, `-reputation`, `-reputation-card`, `-settings`, …,
  `-new` for a new store; the full list is in `serve.py`). **v2 (2026-10-02):** tabs in four colour groups, sections inside each tab, the
  "paper objects" look, the product window as a modal, hashtags. It was generated once by scripts in the session scratchpad (not
  committed): edit the `.dc.html` directly from now on. Decisions: `docs/decisions.md` "Store dashboard" and "Store dashboard v2".
  Waiting for the user's feedback. Still to draw from this pass: the public page of a hashtag, hashtags on community posts.
  **2026-10-02, later:** products of any kind (Fashion, Meubles et maison, Électronique et téléphones with their own form; the other
  categories general with ready choices; état, garantie, parcel size) and the 24 governorates (store: Livraison → Zones et frais;
  buyer: "Livré à …" on the Marché). Decisions: "Products of any kind + the 24 governorates". The Marché part is in `home-desktop`.
  Then: a store's menu has no "Commandes" (it is in "Ma boutique"); a product can be shared in a community post (big card / mini card,
  own video, "annoncé / reçu", "achat vérifié": `home-desktop-community.html`); each side says how a finished order went, shown at the same
  time, automatic after 7 days (dashboard queue + "Terminées" lane, order's page). Decisions: "Sharing a product, how it went…".
  Then: Analyse → "Audience" in the dashboard (`dashboard-desktop-analysis-reach.html`): where the products were seen and what each place
  brings, each post's numbers, governorates, hours, interactions; a store shares products only in the category communities.
- `docs/design/order-desktop.dc.html` (2026-10-02): the ordering steps, a bare page (no menu, no side column): four steps on the left and
  the order slip that fills itself on the right, in one card; bottom bar with the total; "jeter / rester" when leaving; a new buyer has one
  order at a time. Variants: `order-desktop-delivery`, `-data`, `-confirm`, `-done`, `-new`, `-waiting`, `-light`. Decisions: "The ordering
  steps". Waiting for the user's feedback.
- **Basket (2026-10-02):** in the Marché (`home-desktop-market.html`): "Ajouter au panier" in the product window only, the "Panier" button
  with its count, a right panel grouped by store with "Commander chez …" per store; the ordering page opens **in a new tab** with
  `#items=product~colour~option~quantity,…`; both tabs share the basket (browser storage `tl-demo-cart` in the drawing); the ordering page
  got its second look pass (variant `order-desktop-light-done` added). Decisions: "The basket, and the ordering page in its own tab".
  Then: the last step warns about a missed delivery (what happens, what is without consequence, a required "Compris" tick); the page
  closes its tab only when it was opened as a new tab, otherwise it goes back to the Marché. `order-desktop.dc.html` is now edited
  directly (its generator is no longer used). Decisions: "Missing the delivery…" (four assumptions to confirm).
- `docs/design/store-desktop.dc.html` (2026-10-02): **the store page**, a mix of profile and shop. Public view + the owner's own view
  ("Ma vue" / "Modifier" / "Vue acheteur"), the locked facts band, tabs Vitrine / Produits / Publications / Acheteurs / Litiges / Infos,
  three layouts (vitrine, journal, catalogue), six tints, products as grid / list / lookbook, cover photo / video / slideshow, the display
  panel, publishing from the page, and the **two verified tags** ("Vérifiée" by its accounts, "Vérifiée sur TrustLinkTN" for a store born
  here: number + e-mail). Variants: `store-desktop-products(-list/-look)`, `-posts`, `-buyers`, `-disputes`, `-infos`, `-journal`,
  `-catalogue`, `-video`, `-slide`, `-tag`, `-light`, `-native(-tag/-disputes/-infos/-light)`, `-owner(-edit/-display/-buyer/-posts/
  -products/-buyers/-infos-edit/-light)`. Generator: scratchpad `make_store.py` + `st_tpl.py` + `st_logic.py`. Decisions: "The store
  page". Next: the buyer profile. Waiting for the user's feedback.
  Second pass the same day: search inside the store (tabs bar), products as grid / **timeline** ("Fil", `-products-time`) / list /
  lookbook, the facts as a **record with a seal and instruments**, side cards as objects (your orders there, delivery ticket with the
  24 governorates, active today + top questions, returns stamp, hashtag tags), sticky name + Suivre, low stock, restock alert, the bio
  on its own row, and **a new product from the page in the dashboard's product window** (opened over the page). Generator parts:
  `st_tpl.py`, `st_tpl2.py`, `st_logic.py`, `make_store.py`. Decisions: "The store page, second pass".
- `docs/design/profile-desktop.dc.html` (2026-10-02): **the buyer profile**. Own view with three eyes (Mon profil / Le public / Une
  boutique), the "fiche de fiabilité" (orders confirmed and finished, how they went, reports: facts only, never public), "Qui voit
  quoi", "Qui a regardé", edit mode; the public view; a store's view inside a confirmed order (watermarked) and without one (locked).
  Variants: `profile-desktop-reviews`, `-comms`, `-edit`, `-eye-public(-share)`, `-eye-store`, `-light`, `-public(-light)`, `-store`,
  `-store-locked`, `-store-light`. Generator: `make_profile.py` + `pf_tpl.py` + `pf_logic.py` (reuses the store page's styles).
  Decisions: "The buyer profile" (one proposal to confirm: the switch that shows finished orders publicly).
- **Hashtags (2026-10-02, user correction):** no hashtag page. The Marché search also matches product hashtags; hashtags show in the
  product window and a click runs the search; the dashboard wording is fixed. Decisions: "Hashtags are search keys, not pages".
  Next drawing: Enregistrés, then moderator screens, then phone versions.
- **Account menu + tickets + settings (2026-10-02):** the account block of the left menu is a bordered button on every page (menu:
  Paramètres, Contacter un modérateur, Se déconnecter); `docs/design/settings-desktop.dc.html` holds the settings page and the ticket
  window, which every other page opens over itself (`settings-desktop-ticket(-store)(-light).html` in a transparent frame). Variants:
  `settings-desktop-privacy`, `-notif`, `-delivery`, `-security`, `-tickets`, `-light`, `-store`, `-tickets-store`, `-ticket…`.
  Generator: `make_settings.py` + `se_tpl.py` + `se_logic.py` + `acct_snip.py` (the shared account menu, applied to the older drawings
  by `acct_patch.py`; `dashboard-desktop.dc.html` is now edited directly, its generator no longer matches). Decisions: "Account menu,
  tickets to the moderators, settings page".
  Second pass the same day: the account button is an outline that becomes one piece with its list; the settings page shows **one
  section at a time**, with the identity card + lock, per-line "enregistré" stamp and undo, search with highlight, language tiles,
  appearance previews, notification mixing desk, quiet-hours clock, parcel-label addresses with a dot map, device time line, paper
  tickets, hazard-framed danger zone; **a buyer and a store get different sections** (`settings-desktop-store-shop`, `-store-privacy`,
  `-store-notif`, `-store-selling`, `-store-security`, `-store-light`). Decisions: "Settings page, second pass, and the account button".
- `docs/design/saved-desktop.dc.html` (2026-10-02): **Enregistrés**. Bookmark-ribbon cards for products, posts, disputes, searches and
  followed stores; what changed since saved; alerts; the user's lists; private notes; grid / timeline; a store also gets "Prix à suivre"
  and the "Chez vous" line. Variants: `saved-desktop-time`, `-prod`, `-search`, `-shop`, `-light`, `-store`, `-store-watch(-light)`.
  Generator: `make_saved.py` + `sv_tpl.py` + `sv_logic.py`. Decisions: "The saved page". "Enregistrés" in the left menu opens it from
  the home, store, profile and settings drawings (not yet from the older ones). Next: moderator screens, then phone versions.
- **Sign-up + new store (2026-10-02):** `signup-desktop.dc.html` got the question "une page ailleurs ?" and the path of a store born
  here (name, required e-mail, e-mail step at the end): variants `signup-desktop-store`, `-store-here`, `-store-done`,
  `-store-here-done`. New `docs/design/start-desktop.dc.html`: a new store's first page with the verification window (both kinds, code
  not found, screenshot, moderator, refused), what is locked until then, the "Mise en route" checklist and "boutique ouverte".
  Variants: `start-desktop-window`, `-notfound`, `-review`, `-refused`, `-setup`, `-ready`, `-open`, `-light`, `-native(-window/-setup/
  -ready)`. Generator: `make_start.py` + `ob_tpl.py` + `ob_logic.py`. Decisions: "Two kinds of store at sign-up…". The coded sign-up
  (backend + `/sign-up`) must be extended to match.
- **New store, second pass (2026-10-02):** `start-desktop.dc.html` redrawn: station line, locked hero with the closed shop front,
  verification window with a copy of the store's page + scanner + code ticket + seal (envelope and six boxes for a store born here),
  set-up with the shop front's shutter and the page that builds itself; new fields in "L'enseigne": store type, up to 5 shop hashtags,
  real shop (address, hours, Maps link). `store-desktop.dc.html` shows them: type chip, shop hashtags under the bio, card "Le magasin"
  (copy / open the Maps link, "Adresse déclarée par la boutique"). Generators: `make_start.py` + `ob_tpl.py` + `ob_logic.py` +
  `ob_logic_body.js`; `st_place_patch.py` for the store page. Decisions: "New store, second pass". Same variants as before.
- **Upload wording + sync (2026-10-02):** "Importer" with a real file picker for the page screenshot (`signup-desktop` last step,
  `start-desktop` verification window) and the logo (set-up). The shop's type, hashtags and real shop are now editable in
  `settings-desktop-store-shop` (block "L'enseigne et le magasin"), shown in the store's Infos tab, and a Marché search on a shop
  hashtag lists the stores ("BOUTIQUES AVEC #lin"). Shared template pieces: `sync_snips.py`; patch: `sync_patch.py`. The coded
  `/sign-up` still says "Envoyez une capture" (to change when the page is extended). Decisions: "Upload wording…".
**Next:** the user's feedback on the dashboard, then the public store page, Enregistrés / Profil, the moderator screens, then the mobile versions; then build: rewrite the evidence + lookup-only hard rules for public threads,
backend (public feed + thread endpoints, masking), then the screens in `frontend/` from the drawings.

## Frontend (2026-09-30, step 7 in progress)
Design locked with the user on a live drawing (`docs/design/landing-desktop.dc.html` + `landing-mobile.dc.html`,
decisions in `docs/decisions.md` "Frontend design"). `frontend/` (Next.js 16, pnpm) was built by parallel
agents in one session; nothing is committed yet.

**What exists** (read `docs/frontend-architecture.md` first: folder map, tokens, motion, i18n, API client,
the data-array pattern, how to add a page / language / tier, tests, running, open routes):
- Foundation: `src/styles/tokens.css` (dark + light, contrast-tested), `src/components/{ui,brand,motion,theme}`,
  `src/lib/api` (typed client, error envelope, refresh, uploads) + `src/lib/auth` (session in memory, guard),
  `src/i18n` (fr default, `/ar` RTL, `/en`), root layout with every provider, ESLint architecture rules,
  Vitest + Playwright fixtures (`e2e/landing.spec.ts`: the 8 landing scenarios, all active; its header says how to add one).
- Landing features under `src/features/`: `chrome` (header, footer, tab bar, scroll hint), `hero`, `console`
  (scan console), `journey`, `levels`, `roles`, `assistant`; `messages/{fr,ar,en}.json` filled for all of them.
- Integrated (05:30): `src/features/landing` composes the page, `src/app/[locale]/page.tsx` renders it, the
  layout mounts the chrome, the assistant bubble and the toaster once; the temporary preview pages are gone.
  Checked in the browser against the real API (screenshots in `docs/design/screenshots/`): the corroborated
  demo store is `tiktok.com/@bestdeals.tn.demo` (the drawing placeholder `instagram.com/bestdeals.tn.demo`
  is not in the seed and answers "no reports"), `instagram.com/nouvelle.boutique.demo` gives the empty state,
  a number the sign-up gate, store mode + number the store gate; theme toggle, `/ar` (rtl) and `/en` work.

**State of the checks (2026-09-30, 10:30, committed):** after integration, 6 reviewers found 46 issues and
33 fix agents handled them (the second review round was stopped by the usage limit, then by the user).
`pnpm typecheck` 0 errors, `pnpm lint` clean, `pnpm test` 96 files / 921 tests green, `pnpm e2e` 20 passed
(language switch now keeps `?q=`; signed-in gates/hero/buyers card follow the session), 1 `fixme`, the rest
skipped (sign-in scenarios: pages not built). Backend: ruff clean, 172 unit + 534 DB tests green.
- **Known issue (fixme in `e2e/landing.spec.ts`):** a reload pressed while the start-up `POST /auth/refresh`
  is in flight loses the rotated refresh cookie and signs the account out. Fix = backend refresh grace logic;
  decide it when building the sign-in pages.
- **Backend changes made by agents (separate commit, revert it alone if unwanted):** 429 answers carry
  `retry_after_seconds` + `Retry-After`; with the demo tools on (`APP_ENV=dev`, `DEMO_TOOLS`), wider per-IP
  hourly defaults (`DEMO_DEFAULTS` in `services/settings.py`: store lookups, card checks, OTP, assistant) so a
  rehearsal from one laptop doesn't lock the scanner; a `settings` row still wins; production unchanged.
- **Not done yet:** a second design review against the drawing after the fixes (checked by eye: desktop dark
  + light OK), and the design-critic notes for the user.

**Then, in order**
1. `cd frontend && pnpm check` green; `pnpm e2e` with the backend + seed running; commit.
2. Backend + web app (root `README.md`, "Web app"; or the `backend` / `web` configs of `.claude/launch.json`),
   demo seed, open http://127.0.0.1:3000 (never `localhost`). Check the drawing side by side once more with
   the user: dark, light (sun/moon), `/ar` right-to-left, `/en`, the phone layout (Pixel 7), reduced motion.
3. Decide the open points of the integration report (the label word in the level-map legend vs
   `expectNoLabels`, the duplicate message keys, `instagram.com/bestdeals.tn.demo` absent from the seed).
4. Build the routes the landing links to (`docs/frontend-architecture.md`, section 15): `/sign-in` and
   `/sign-up` first (every gate points there; phone OTP, api map 2.1 / 4.1), then `/account`, `/delivery`,
   `/communities`, `/scan`, `/check-number`, `/orders`, `/claims/new`, `/store/verification`, and the
   backend-linked `/c/{slug}`, `/r/{number}`, `/o/{token}`. Then the screens of `docs/frontend-api-map.md`
   section 0, one folder per screen, with tests.
5. Keep the rules: every colour from the tokens, every string in `messages/*.json`, facts never labels,
   evidence never public, lookups in POST bodies, no new packages without a decision, update
   `docs/frontend-architecture.md` when the structure changes.
