# HANDOFF — the build plan (written 2026-10-02 for the model that builds)

*Build status: not started; next = section 0 (app frame). Progress and the exact first steps: `docs/build-plan.md` section 9.*
*Last update: 2026-10-02, evening — the Messages page (`messages-desktop`) and one left menu on every drawing.
Search this file for "Messages" to see every place it touches.*

You are taking over a project in the middle. Two phases are finished: the **first backend** (the proposal's
core, tested) and the **drawings** of the signed-in product (approved by the user, not coded). Your job is
the third phase: **build what the drawings show** — a large second backend, then the screens.

This file is the map: what exists, what changed and why, the order to build, what links to what, how to read
the drawings, and how the look was thought. The detail lives in the files it points to. When two files
disagree: `docs/decisions.md` (newest section wins) > this file > `docs/backend-todo.md` > older docs.

**Read in this order (first session):** this file → `CLAUDE.md` → **`docs/build-map.md`** (the working list:
every screen part by part, every backend gap once with an id, the order of slices) → **`docs/build-plan.md`**
(how: lead + helper agents, quality gates, briefs, checkpoints) → the sections of
`docs/decisions.md` named in the phase you start → `docs/project-context.md` (the product, 17 sections) →
`docs/proposal.md` (validated, cannot change). For screens: `docs/frontend-architecture.md` and
`docs/frontend-api-map.md`. The old session log is `docs/handoff/session-log-until-2026-10-02.md` (history
only; its "in progress" lines are all finished and merged).

---

## 1. The mission in short

- **TrustLinkTN**: evidence-backed reporting of scams and abuse in Tunisian online commerce (Facebook,
  Instagram, TikTok, Tayara). Two sides: buyers report stores, verified stores report buyers. A claim is a
  controlled dispute thread with proof, never an accusation. Facts, never labels.
- It is a **PFE**. It is **never deployed**: a jury judges a **live local demo** on the user's PC. So:
  everything must really work end to end on the demo data, free tiers and local tools are fine, and the core
  logic is never faked.
- On top of the proposal the user added, during the drawings: **public dispute threads**, a **Marché**
  (shop: products of verified stores, orders paid at delivery), a **store page**, a **buyer profile**,
  **settings, tickets, saved items**, and **stores born on the platform**. The proposal still has to be
  delivered in full (mapping: `docs/project-context.md` section 13).

## 2. Working with the user (he will stop you if you ignore these)

- Short, direct answers in plain words (not a native English speaker). No fluff.
- **Talk before you build** anything that changes the product or a rule. **Wait for an explicit "go".**
  When he says "talk to me" or "don't do anything", only suggest.
- Bring ideas, gaps and risks yourself; he likes them. He decides.
- **Save his tokens**: cheap checks by script, few screenshots, no big agent fan-outs unless he asks.
  **No agents for drawings** (his feedback is the review).
- The drawing wins: exact colours, copy and motion. Ask before any design idea of your own.
- Always check **white mode** and **reduced motion** (his PC has "reduce motion" on: he sees the still state).
- Never type a password (sudo, GitHub…): give him the command. Commit and push only when he asks.
  History is on `main` directly.
- Before a commit: `ruff` + `pytest` (and `pnpm check` for the web app), and read the real exit code.

---

## 3. Where everything stands

### 3a. Built and tested (do not rebuild; extend)

Backend `backend/app` (FastAPI, SQLAlchemy 2, Alembic 0001–0022, 60+ tables, about 230 routes under `/api/v1`):

| Area | Where | Notes |
|---|---|---|
| Identity core (numbers, profiles, clusters, links) | `services/identity`, `models/identity.py` | E.164, HMAC + encrypted value, key rotation |
| Accounts, sign-up, sign-in, sessions, devices | `services/{signup,login,auth,passwords,sms,email_verification}.py`, `api/v1/{auth,auth_email,me}.py` | phone confirmed by SMS first; password argon2id; e-mail confirmation optional today |
| Claims, thread entries, evidence, outcomes | `services/{claims,threads,evidence,outcomes,originals,redaction}.py` | entries immutable; evidence private |
| Evidence pipeline + worker | `services/{evidence_processing,ocr,imaging,image_index,image_match,embeddings}.py`, `workers/` | outbox → Redis → arq |
| Lookup (stores public, numbers gated), buyer report for stores | `services/lookup.py`, `store_check.py`, `api/v1/{lookup,public}.py` | lookup-only; watermark + log |
| Store ownership (code on the page, screenshot, moderator) | `services/ownership.py`, `business_phone.py`, `permissions.py` | code `TL-` + 6 chars, 48 h |
| Moderation, appeals, credibility, sanctions, trust score | `services/{moderation,appeals,credibility,sanctions,trust_score}.py`, `api/v1/moderation_*.py`, `admin.py` | score never leaves the API |
| Order book, WhatsApp confirmation, receipts, ratings, trust cards | `services/{orders,receipts,ratings,trust_cards,commerce_facts}.py`, `api/v1/commerce.py` | the store records an order by the buyer's number |
| Delivery reporting (companies, agents, representatives) | `services/{parties,carrier_stats}.py` | agents never public |
| Communities (posts, comments, reactions, feed, safety) | `services/community/`, `api/v1/community*.py` | names and numbers blocked in text |
| AI system (provider router, checks, fast-track, internal models, assistant, watcher) | `services/ai/`, `api/v1/{ai,ai_dashboard}.py` | AI never decides |
| Demo seed + script | `app/demo/seed.py`, `docs/demo-script.md` | must be extended for the new parts |

Web app `frontend/` (Next.js 16, pnpm, next-intl fr/ar/en): the foundation (tokens, UI kit, typed API client,
auth, i18n, tests), the **landing page**, **`/sign-up`** and **`/sign-in`**. Nothing signed-in is coded.

**Tests:** no code changed during the drawing phase; see section 12.

### 3b. Drawn and approved, not coded (`docs/design/*.dc.html`)

| Drawing | What it is | Source of the file |
|---|---|---|
| `home-desktop` | Signed-in home: Litiges feed, Communautés, **Marché** (search, cards, product window, basket), "À vous" | edited directly |
| `verify-desktop` | Vérifier (lookup a store or a number) | edited directly |
| `claim-desktop` | "Déposer une réclamation" window | edited directly |
| `disputes-desktop` | Mes litiges (list) | edited directly |
| `dispute-desktop` | One dispute thread | edited directly |
| `post-desktop` | A community post page | edited directly |
| `order-desktop` | The ordering steps (own tab), missed-delivery warning | edited directly |
| `orders-desktop` | Mes commandes + one order | edited directly |
| `dashboard-desktop` | "Ma boutique": nine tabs, product window | edited directly |
| `store-desktop` | A store's page: public and owner views, 3 layouts, 6 tints | generator `make_store.py` |
| `profile-desktop` | A buyer's profile: her view, the public's, a store's | generator `make_profile.py` |
| `settings-desktop` | Settings (buyer ≠ store), Mes tickets, the ticket window | generator `make_settings.py` |
| `saved-desktop` | Enregistrés | generator `make_saved.py` |
| `messages-desktop` | Messages (buyer and store): conversations around a product or an order | generator `make_messages.py` |
| `signup-desktop`, `signin-desktop` | Sign-up (now with two kinds of store) and sign-in | edited directly |
| `start-desktop` | A new store's first page: verification window, lock, "Mise en route", open | generator `make_start.py` |
| `landing-desktop`, `landing-mobile` | The public landing (already coded) | edited directly |

### 3c. Decided, not drawn and not built
- **Moderator and admin screens** for the new parts: ownership review, ticket queue, public-dispute review
  (masking check), product and store reports. The old moderation API exists; no screen is drawn.
- **Phone versions** of every signed-in screen (only the landing has one).
- The public pages `/c/{slug}`, `/r/{number}`, `/o/{token}` (backend-linked, see frontend-architecture 15):
  not drawn; **built 2026-10-16** in the look of the store's facts record (`src/features/public-links`,
  with `/check/s/{code}` and `/verify-email`).

### 3d. Open from the first backend
- AI: the full LLM reasoning brief; redaction labels on OCR words.
- `e2e/landing.spec.ts` has one `fixme`: a reload during the start-up `POST /auth/refresh` loses the rotated
  cookie (needs a refresh grace window in the backend).
- "Final-touches list" at the bottom of `CLAUDE.md`.

---

## 4. What changed after the first backend, and why

The first backend follows the proposal: private evidence, lookup-only, an order book kept by the store.
The drawings moved the product. These are the shifts you must carry into the code. Each has its section in
`docs/decisions.md`.

1. **Disputes against stores and delivery companies become public threads.** Why: a buyer must be able to
   see what happened with a store before buying, and a store must be able to answer in public. Story,
   **masked** screenshots, the store's reply with proof, the outcome. Names, numbers, addresses and faces
   are masked; originals stay private; the buyer is the anonymous "Acheteur". States: *Non vérifié*
   (automatic proof checks passed, weight 0) → *Revue finale* → *Vérifié par un modérateur*. People, buyers,
   delivery agents and seller→buyer claims **stay private**. ("Dispute thread: drawing ↔ backend contract".)
2. **"Established reporters" is gone.** Everyone can file; the automatic proof checks guard it.
3. **The Marché.** Products of verified stores, a basket per store, **orders paid at delivery only** (no
   money ever passes through the site), conversations only around a product question or an order (the Messages
   page), delivery through the store's own carrier account. Why: the user wanted the trust facts to sit where people actually buy. ("Marché (shop)".)
4. **Inside an order, the store sees the buyer's phone and address** — with the buyer's consent, for that
   order only, logged. This is the one exception to "a user's phone is never shown".
5. **Two kinds of store.** A store with a page elsewhere is verified by its code (as built). A store **born
   on TrustLinkTN** is verified by its confirmed number + e-mail and carries the tag "Vérifiée sur
   TrustLinkTN" (never plain "Vérifiée"). Until verified, a store account is a **normal buyer**. Three
   guards for stores born here: the name cannot look like a verified store, one such store per phone
   number, 5 open orders until 3 are finished.
6. **"Mise en route".** After verification a store prepares four things (identity, delivery, returns, a
   first product) and then opens. Until then nobody can order.
7. **Hashtags are search keys, not pages.** A word finds the products (and the stores) that carry it.
8. **Tickets ≠ disputes.** A ticket is for the platform and the communities; anyone can report anyone or
   anything. "I did not receive my product" is a dispute.
9. **Both sides say how it went** after a finished order, shown together, automatic after 7 days. A buyer's
   record is private: seen by her and by a store **inside a confirmed order** (watermarked, logged).
10. **Demo data**: the user allows real delivery company names (never deployed). Seeded disputes keep
    invented stores unless he says otherwise.

**Phase 0 is done (2026-10-02):** the hard rules in `CLAUDE.md` now say all of the above, and
`project-context.md` section 2 follows. **Start with phase 1.** The code still follows the old rules
("established reporters", private evidence only): phase 1 changes it.

---

## 5. The build order

Vertical slices, one at a time: migration (with a working downgrade) → models → service + tests → thin route
→ `pnpm gen:api` → the screen → e2e. The web app only builds against endpoints that exist. The item lists are
in `docs/build-map.md` section 5 (slices with their gap ids) — the newer, finer version of this table;
this table keeps the *why*. `docs/backend-todo.md` is the history behind the ids.

| Phase | What | Needs | Unlocks (screens) | backend-todo / decisions |
|---|---|---|---|---|
| **0** | ~~Rewrite the hard rules; update `project-context.md`~~ **done 2026-10-02** | the user | everything | todo 0 |
| **1** | **Public disputes**: masking, public states, public feed + thread endpoints, who sees what | 0 | `dispute`, home Litiges | todo 1–2, "Dispute thread contract" |
| **2** | **Claims**: the claim window, Mes litiges, drafts | 1 | `claim`, `disputes` | todo 3, "Claim window", "Mes litiges" |
| **3** | **Home**: Litiges view, "À vous", communities merged in, post page | 1–2, communities (built) | `home` (two feeds), `post` | todo 4–6 |
| **4** | **Store foundation**: two kinds of store, the "verified store" gate, store details (type, shop hashtags, real shop, bio, cover, logo, layout, tint), set-up state, uploads | 0 | `signup` (extended), `start`, `settings` > Boutique | todo "two kinds of store", "second pass", "upload wording" |
| **5** | **Catalogue**: categories and their forms, options and stock, photos, product hashtags, drafts and scheduled, the 24 governorates and delivery zones, return rule; Marché search | 4 | Marché, product window, dashboard Produits | todo 7, "Products of any kind" |
| **6** | **Ordering**: basket, order slip, consent, limits, order steps and events, conversations (product question + order), carrier link, missed delivery, "how it went" | 5 | `order`, `orders`, `messages`, dashboard Commandes | todo 8, "ordering steps", "basket", "missed delivery" |
| **7** | **Store page and facts record** | 4–6, 1 | `store` | todo "store page" (both passes) |
| **8** | **Account layer**: buyer profile, settings per role, tickets, saved (lists, notes, alerts, "what changed", price watch), account menu | 6 | `profile`, `settings`, `saved` | todo "buyer profile", "account menu…", "saved page" |
| **9** | **Dashboard**: today, orders, products, inbox, analysis, market + watch, delivery, settings | 5–8 | `dashboard` | todo 9 + "dashboard v2", "Audience" |
| **10** | **Moderator screens** for the new queues (draw first, with the user) | 1, 4, 8 | not drawn | — |
| **11** | **Demo seed + demo script + e2e** for all of it; phone versions | all | the jury demo | `app/demo/seed.py`, `docs/demo-script.md` |

**The user's order (2026-10-02):** frame → **store verification after sign-up** → public disputes → **home** →
Vérifier → claims → catalogue → orders → pages → dashboard (exact slices: `docs/build-map.md` section 5).
The table above is the first plan; the user's order wins.

Why this order: disputes first because they are the proposal's heart and the jury's main story; the Marché
second because it is an extra that leans on stores being real; pages that only *read* (store page, profile,
dashboard) after the data they read exists. Phases 1–3 and 4–6 share almost no tables, so if the user wants
the Marché first, 4–6 can go before 1–3.

### Design advice per phase (my reasoning; confirm with the user where marked ASK)

- **Phase 1.** Keep one `claims` table. Add a public projection (what a visitor may read) built by a
  service, never by filtering in a route. Masking produces **new files**; originals keep today's rules.
  Add guarantee tests like `tests/db/test_guarantees.py`: no endpoint returns an original, a buyer's
  identity, an agent, or a seller→buyer claim to the public.
- **Phase 4.** A store today is a `profiles` row (a page on a platform) owned through `ownership_periods`.
  For a store born here, add a platform row "trustlinktn" in `platforms` so it is still a profile, and give
  the ownership a **kind** (`social` / `native`) so the tag is a fact of the period. The e-mail confirmation
  (built, optional) becomes the proof for `native`. Put **one gate** `has_verified_store` in front of every
  store action (`services/permissions.py` already has it; products, posts as a store, buyer claims, buyer
  check must all pass through it). Store details = one resource read by the set-up, the settings and the
  public page; types and hours are lookup rows, limits are `settings` rows.
- **Phase 5.** Categories, per-category fields and ready choices are **lookup tables** (Fashion, Meubles et
  maison, Électronique have their own form; the rest share a general one). Hashtags: one normaliser for
  products and shops; block phone numbers and label words (reuse the community filters). Search: parse the
  words into filters ("moins de 100", "taille M") — the drawing's `parse()` in `home-desktop` shows what it
  must understand; a word that is a known hashtag matches the hashtag (or a whole word of the name), not any
  substring ("lin" must not find "Maison Lina").
- **Phase 6.** The table `orders` is the **order book** (the store types the order, the buyer confirms by
  WhatsApp). A Marché order is started by the buyer. Recommendation: **extend `orders`** with a source
  (`book` / `market`) and the buyer's account, so receipts, ratings, positive history, trust cards and
  carrier stats keep working for both. ASK the user before choosing. Limits: one order at a time for a new
  buyer; 5 open orders for a new native store. Delays and penalties are `settings` rows (ASK, section 9).
- **Conversations (phase 6).** One table for both kinds (`question` on a product, `order`); nothing else can
  open one. The order's events are **merged into the thread by the API**, not stored as messages. The
  guards run on the server (label words refused, phone numbers masked, "pay first" flagged on a store's
  message): the regexes in the drawing are only a preview of them. Read-only after the order is finished +
  N days (setting). The store's "répond en" fact is computed from here. A dispute opened from an order
  takes the conversation as proof.
- **Phase 7.** The facts record on a store page is **kept by TrustLinkTN** (the drawing says so and shows a
  lock): the store cannot edit or hide it. Build it from `commerce_facts` + disputes; never from the trust
  score number.
- **Phase 8.** A ticket is its own table and queue (subject, target of any kind, reason, proof). Saved items
  keep a snapshot so "what changed since you saved" can be shown. The buyer record view by a store must be
  logged and watermarked like the buyer report already is.

---

## 6. What links to what

### 6a. One source, many screens (build the source once)

| Data | Written in | Read in |
|---|---|---|
| Store details (type, shop hashtags, real shop + hours + Maps link, bio, logo, cover, tint, layout) | `start` set-up → later `settings` > Boutique, `store` owner edit | `store` (chip, hashtags, card "Le magasin", Infos tab), Marché (strip "BOUTIQUES AVEC #…"), `dashboard` |
| Verified tag (kind of ownership) | `signup` last step / `start` verification window / moderator | everywhere a store name shows: "Vérifiée" or "Vérifiée sur TrustLinkTN" |
| Set-up state (4 steps) + open/closed + pause | `start`, `settings` (pause) | the gate on ordering; `store` (hidden while "en préparation") |
| Product | `dashboard` product window (the **same** window opens over `store` and `start`) | Marché card and window, `store`, a community post (big or mini card), `saved`, `order` |
| Hashtags (product + shop) | product window, set-up, settings | Marché search only (a click on a hashtag runs the search) |
| Basket | Marché product window ("Ajouter au panier") | basket drawer (grouped by store) → `order` (new tab) |
| Conversation (a product question, or an order) | Marché product window, `orders`, `messages` | `messages` (both sides), `dashboard` Messages tab, a dispute opened from the order (as proof), the store's "répond en" fact |
| Order + its events | `order` (buyer), `dashboard` Commandes (store) | `orders`, `dashboard`, `store` "Vous et cette boutique", `profile` record, notifications |
| "How it went" (both sides) | `orders` after a finished order | `store` (Acheteurs tab, facts), `profile` (private record) |
| Dispute | `claim` window (can start from an order) | `disputes`, `dispute` thread, home Litiges, `store` Litiges tab + facts, `verify` |
| Buyer record | finished orders | `profile` (her eyes), a store inside a confirmed order (watermark, log), `settings` > "Qui a regardé" |
| Follow a store / a community | `store`, communities | followers count (public number), home "suivies" tab, `saved` |
| Saved item + list + note + alert | bookmark on Marché, `store`, `post` | `saved`; alerts → notifications |
| Ticket | account menu → ticket window (any page) | `settings` > Mes tickets; moderator queue |
| Delivery zones and fees (24 governorates) | `dashboard` Livraison, `start` (starting fee) | Marché card (fee for the buyer's governorate), `store` delivery ticket, `order` |

### 6b. Page to page

- **Left menu, buyer:** Accueil (`home`), Vérifier (`verify`), Mes litiges (`disputes`), Mes commandes
  (`orders`), Messages (`messages`), Communautés (`home` community view), Enregistrés (`saved`), Profil (`profile`).
  The same menu is on every drawing since 2026-10-02. Red button:
  "Déposer une réclamation" (`claim`).
- **Left menu, store:** the same, with "Ma boutique" (`dashboard`) instead of "Mes commandes"; Profil opens
  its own `store` page (owner view); the red button is "Signaler".
- **Account block (bottom left, every page):** Paramètres (`settings`), Contacter un modérateur (ticket
  window over the current page), Se déconnecter.
- **Sign-up → store:** `signup` last step → "Plus tard" = `start` (locked) / "Continuer" = `start` set-up.
  A screenshot path ends on `start` (review).
- **Marché:** card → product window → store name → `store`; "Commander" → `order` in a new tab → on
  confirm the basket empties → `orders`.
- **Store page (owner):** "Ajouter un produit" and "publier avec un produit" open the dashboard's product
  window over the page; "Modifier" on the shop card → `settings` > Boutique.
- Known missing links are listed in section 10.

---

## 7. The drawings: how to read and use them

- **Preview:** `uv run --no-project python docs/design/preview/serve.py`, then http://127.0.0.1:8765/
  (in Claude Code: the launch config named `design`). The index lists every page and **variant**
  (`store-desktop-owner-edit.html`, `start-desktop-native-window-light.html`…). A variant is the same file
  with other props; the list is the `VARIANTS` dict in `serve.py`. Restart the server after changing it.
- **Format** (`.dc.html`): one file = styles + a template (`<x-dc>`, with `{{holes}}`, `sc-if`, `sc-for`) +
  a logic class (`renderVals()` returns the values of the holes). The logic holds **demo data in arrays**
  and demo behaviour (timers that pretend to verify, a fake product save). In the real app that data comes
  from the API; the *states* the logic walks through are the states you must support.
- **What is binding:** layout, colours, type, copy (French), motion, every state (empty, loading, locked,
  error, light mode). **What is not:** the demo names and numbers, and timings that only simulate a server.
- **Generators** (`docs/design/generators/`, README there): six drawings are built by scripts; run one with
  `uv run --no-project python docs/design/generators/make_store.py`. The other drawings are edited directly
  (their old generators are stale and were not kept). Either way the `.dc.html` file is the source of truth.
- **Editing a drawing** (if the user asks for a change before the build): patch with a script that asserts
  each anchor is found once and is safe to run twice; check the logic with `node --check`; open every
  variant and look for raw `{{…}}`, `undefined`, `NaN`.
- **From a drawing to the app:** follow `docs/frontend-architecture.md` (one folder per feature under
  `src/features/*`, tokens only, every string in `messages/{fr,ar,en}.json`, lists as data arrays, typed
  client only). Suggested routes (English URLs): `/home`, `/verify`, `/claims/new`, `/disputes`,
  `/disputes/{id}`, `/posts/{id}`, `/market` (view of home), `/order`, `/orders`, `/orders/{id}`, `/shop`
  (dashboard), `/s/{slug}` (store page), `/u/{nickname}` (profile), `/settings/{section}`, `/saved`,
  `/start`. ASK the user before fixing the names. The drawings are French only: Arabic (right-to-left) and
  English copy must be written, and `docs/translations-review.md` shows how the landing's was reviewed.

---

## 8. How the look was thought (so new screens feel the same)

**The idea.** TrustLinkTN is a *scanner* and a *registry*. The screen should feel like an instrument that
reads facts and a record office that keeps them — never a social network that judges people. Every choice
below comes from that.

- **Two themes.** Dark "scanner" by default, and a full light mode. One accent: the flag red `#E70013`,
  **only for the action** (the button that files, orders, verifies) and for the current step. Red never
  means "bad" and never colours a person or a store.
- **Three other colour roles, each with one job:** a store's **tint** (six ready tints, its identity on
  its page: `--st` deep, `--stx` text-safe), a **section colour** (`--sc`: tells the jobs of a page apart —
  dashboard groups, settings sections, steps), and the **evidence state** colours (tiers). Fixed tier
  colours are not readable as text on white: in light mode use the darker pair (see `TC` in
  `ob_logic_body.js`).
- **Type.** Space Grotesk for headings, IBM Plex Sans for text, **JetBrains Mono for every piece of data**
  (numbers, codes, dates, hashtags, small caps labels `dp-k`). If it is a fact, it is in mono.
- **Paper objects.** Important facts are drawn as objects people know from real commerce, because an
  object says "this is a record" better than a card does: the **ticket** with notches (a code, a delivery,
  a support ticket), the **stamp** (returns rule, "enregistré"), the **seal** with turning text (verified,
  the record kept by TrustLinkTN), the **price tag**, the **bookmark ribbon** (saved), the **parcel
  label** (an address), the **shop front with its shutter** (a store not open yet), the **station line**
  (where you are in a process), the **envelope** (an e-mail to confirm), the **dot map** of the 24
  governorates. Never folklore or tourist motifs.
- **The record belongs to TrustLinkTN.** Facts about a store or a buyer sit in a framed record with a lock
  chip ("tenu par TrustLinkTN"): the owner cannot edit it. Editable things (bio, cover, hashtags) look
  editable. This split is the trust message of the whole product.
- **Who sees what is always on screen.** "vous seul", "Qui voit quoi", "Adresse déclarée par la
  boutique", the watermark on a buyer record. Privacy is shown, not hidden in a policy.
- **Facts, never labels.** Counts, dates, states of the evidence, "résolu à l'amiable", "a répondu à 2
  litiges sur 2". No score number, no "fiable / arnaque", no ranking of people.
- **Progress is shown by the object itself**: the shutter rises with each step, the ring fills, the page
  builds itself beside the form. No bare progress bar when an object can carry it.
- **Motion has a reason** (a scanner reads, a stamp lands, tiles unlock one after another) and **always a
  finished still state**, because the user sees the still state. Never hide content behind an animation.
- **Every state is designed**: empty, loading (skeletons in the shape of what comes), locked (dashed, with
  what you *can* do next to it), error, review, refused.
- **Real controls.** A file is "imported" with a real file picker and shown back; inputs check themselves
  (a Maps link, a hashtag that is a phone number). The user rejects pretend buttons.
- **Density.** Desktop first, social-media feel (feeds, cards, a rail on the left), one job per area, side
  cards that answer "what does this mean for me" ("Vous et cette boutique").
- **Class families** in the drawings: `hm-*` shell and home, `mk-*` Marché, `pc-*`/`dp-*` products and
  data, `bk-*` basket, `tl-*` shared motion, `sp-*` store page (reused widely), `pf-*` profile, `se-*`
  settings, `tk-*` ticket window (also the verification window), `sv-*` saved, `ob-*` new store, `ms-*` messages. In the
  app these become components and tokens, not class names.

---

## 9. Open points — ask the user before building that part

Each line: the point, and what the drawing assumes today.

- **Missed delivery (phase 6):** a second try, pickup within 3 days, two misses → one order at a time for
  that buyer, a required tick before confirming. *All four are my proposal, not confirmed.*
- **Order delays (6):** 24 h for the store to confirm, 3 days for the buyer to say "received", cancelling
  only before the store confirms, the store keeps the buyer's phone and address 14 days.
- **Order table (6):** extend `orders` or a new table (my advice: extend).
- **Buyer profile (8):** "6 commandes terminées" public by a switch (drawn), always, or never.
- **Store page (7):** 3 pinned products, one answer per review, the name not editable.
- **Settings and tickets (8):** sign-in phone ≠ business number; a closed store kept 30 days; a paused
  store stays visible; the in-app dispute notification cannot be turned off; deleting an account keeps its
  disputes (14 days to cancel); a ticket answered within 48 h.
- **Messages (6):** a conversation closes 7 days after the order is finished and stays readable; a moderator
  reads a conversation only through a reported message or a dispute; the dashboard keeps its whole
  "Messages" tab (it also holds comments and reviews) with a link to the page, instead of becoming a short
  to-do list. *The user said "go" on these as a block; confirm each before building.*
- **"Remplir depuis ma page" (4):** fill the set-up from the store's public page — drawn, not confirmed.
- **Routes and the split of features (section 7).**
- **Who draws what is left** (moderator screens, phones): not decided. Do not build an undrawn screen
  without asking.
- Older: the "À vous" version, the Litiges filter row, dashboard feedback tab by tab.

## 10. Not verified, and loose ends

- Not checked by eye or click: the hover of the account button; creating the first product through the
  product window on `start`; scheduled and draft products and the white-mode product window on `store`;
  the basket block for a new buyer.
- The left menu has the same items on every drawing (2026-10-02), but on `verify`, `dispute` and
  `disputes` it does not navigate when clicked (no handler in those older files).
- Not linked to the Messages page yet: the "Messages" button on an order in `orders` (it opens that page's
  own panel), the question box of the Marché product window, and the rows of the dashboard's "Messages" tab
  (only one link at the top).
- Missing links between drawings: the store name in the
  basket, orders, posts and dashboard → `store`; the buyer's name on an order → `profile`; the lock banner
  exists only on `start` (an unverified store on other pages shows nothing yet).
- Other drawings (ticket proof, store cover, product photos) still use pretend "Ajouter" buttons; the rule
  is a real upload everywhere.
- The coded `/sign-up` is behind its drawing: no "page ailleurs ?" question, no store born here, and it
  says "Envoyez une capture" with a link instead of an upload. Its messages exist in fr/ar/en.
- The demo seed knows nothing of products, Marché orders, public threads, tickets or native stores.
- `docs/frontend-api-map.md` and `docs/design/openapi.json` describe the **first** backend only.

## 11. Traps already paid for

- **Windows:** use `127.0.0.1`, never `localhost`; asyncpg, not psycopg async. The project stays on Windows;
  only Postgres, Redis and SeaweedFS run in WSL Ubuntu (they start by themselves when `app.db` is imported).
  Any docker command: `wsl -d Ubuntu …`.
- **Shell:** in a bash heredoc, `\\n` and `\\'` inside Python get changed — write the script to a file.
  Printing Arabic to the Windows console crashes (cp1252): encode or set `PYTHONIOENCODING=utf-8`.
- **Patches** must assert their anchors and be safe to run twice (a half-applied patch run again doubled
  three blocks once).
- **Drawings:** a duplicate `const` in the logic breaks the whole page silently; text from a hole is
  wrapped in a `span`, so `.x span{}` rules hit it (use child selectors); no `sc-for` inside `<table>` or
  `<svg>`.
- **Browser pane:** `window.open` reuses the tab and `window.close()` closes the whole preview; the pane is
  narrow, so view a page in a scaled 1440 px frame; the first screenshot after a change can be one frame
  late.
- **Tests:** `uv run pytest` runs the unit tests only (`-m 'not integration'` is the default); the DB/API
  tests need `-m integration`.

## 12. Commands, a new PC, and the baseline

```
cd backend && uv sync && uv run alembic upgrade head
uv run fastapi dev app/main.py                      # API on 127.0.0.1:8000
uv run arq app.workers.main.WorkerSettings          # worker
uv run python -m app.demo.seed --yes-wipe
uv run ruff format . && uv run ruff check . && uv run pytest -q
uv run pytest -m "integration and not ml and not browser and not video and not budget" -n 10 -q   # then the ml and heavy lanes: README "Checks"
cd frontend && pnpm install && pnpm dev             # web on 127.0.0.1:3000
pnpm check                                          # typecheck + lint + unit;  pnpm e2e = Playwright
pnpm gen:api                                        # after any API change: save the API's /openapi.json to docs/design/openapi.json first
```

On a new PC nothing is copied except `.env` (secrets are never in git): packages come back with `uv sync`
/ `pnpm install`, docker images on the first start, the database with alembic + the seed, the image model
(~340 MB) with `uv run python -m app.services.embeddings`, the browser with `uv run playwright install
chromium`. Full table: `docs/dev-setup.md` and the old session log.

**Baseline (2026-10-02):** no code has changed since the last full test run: everything after it was drawings and notes (`docs/design/`, `docs/*.md`). The backend unit tests were run again on 2026-10-02: 228 passed. Before your first code change, run the full set once (commands above) and keep the result as your starting point.

## 13. Done means

A slice is done when: the migration upgrades and downgrades; the service has tests and the hard rules have
guarantee tests; `ruff`, `pytest` (unit + integration) and `alembic check` are clean; the OpenAPI file and
the typed client are regenerated; the screen matches its drawing in dark, light, reduced motion (and
right-to-left when translated); the strings are in the three message files; the demo seed shows it; the
item is moved to "Done" in `docs/backend-todo.md` with its commit; `CLAUDE.md` "Current step" says where
we are. Then tell the user in a few plain lines, and wait.
