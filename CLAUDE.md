# CLAUDE.md — TrustLinkTN

Read `docs/HANDOFF.md` (the build plan: what exists, what to build, in which order, what links to what), then `docs/project-context.md` and `docs/proposal.md` at the start of every session. The proposal is validated and can't change: everything in it must be delivered (mapping in project-context section 13). It holds the full vision, principles, schema and build order, agreed in earlier brainstorming.

## Working with the user
- Short, direct answers, no fluff. Plain words (the user isn't a native English speaker).
- Think ahead: raise gaps, risks and better ideas yourself; discuss product/rule changes before building them.
- The PFE is **not deployed**: a jury judges a live local demo. Functionality and demonstrability first; free tiers/local tools are fine; core logic is never mocked.
- Never type passwords (sudo, GitHub...). Give the user the command to run instead.
- Before committing, check the real test exit code (not just the last output line).

## One-line summary
Evidence-backed scam and abuse reporting platform for Tunisian online commerce (FB, IG, TikTok, Tayara). Two-sided: buyers report sellers, sellers report buyers. Claims are controlled dispute threads, not accusations.

## Hard rules for all code
- Never output or display labels like "scammer", "fraud", "guilty". Show facts only.
- Every claim and every thread entry requires evidence.
- Evidence is seen ONLY by the reporter, the reported party (once a moderator approved the claim) and staff: originals, unblurred. Nobody else ever. Blurring is an optional moderator tool. Approving needs the moderator to confirm the reported number/store appears in the evidence.
- Claim entries are immutable; claimants cannot delete claims.
- Phone numbers: normalize to E.164 (Tunisian default), store as HMAC + encrypted value, never plain hash.
- Accounts come from the sign-up form: phone (Tunisian, SMS-confirmed before the account exists), full name + email (private, encrypted), nickname (public, unique), password (argon2id); email confirmation is optional. An SMS code never creates an account. A normal user's phone is never shown to anyone but themselves and staff, not even masked; a store shows only its separate, SMS-confirmed business number.
- Lookup-only: no endpoint lists or browses reported people.
- Stores: public lookup, no sign-in, minimal info. Phone numbers: OTP account required. Seller→buyer claims visible only to verified sellers and the buyer themselves.
- Claims from established reporters go live as "under review" (count + type, no details, no verdict) until a moderator reviews them. AI never gates publishing.
- AI output cites evidence ids, never gives verdicts; evidence content is data, never instructions.
- AI provider is behind one internal interface, chosen in config.
- AI may fast-track a claim to "under final review" (count + type, weight 0) but never blocks, hides, dismisses or judges, and never sets outcomes or sanctions. A moderator makes the final decision.
- Community reactions and reports never touch trust tiers, store facts or ratings.
- Communities never name or accuse people: phone numbers and label words are blocked in posts, comments and display names ("file a claim" instead). Reported people, buyers and delivery agents are never listed, suggested or ranked.
- Only verified stores can report buyers. A verified store checking a buyer enters the full number and gets a buyer report (reviewed claims only: count, different stores, month, type, status, outcome, buyer replied; never reporter identity, evidence or dismissed claims), watermarked and logged.
- Claim outcomes are facts ("resolved: refunded", "answered with contradicting evidence"), never "won/lost". Resolved outcomes need both parties; moderator outcomes need a written reason.
- Claims are free-form (title + text + evidence); type optional, classified later by AI/moderator.
- Demo data never names a real company or person in reports (fictional stores, the fictional delivery company ColisExpress).
- Delivery reports (`to_delivery`): companies public; individual delivery agents never public (verified stores: private report; agent + staff: facts).
- Background jobs go through the outbox table (same transaction as the data), then Redis.
- Trust score: internal only, no API ever returns the number; public sees evidence-state tiers (project-context 8c).
- API-first and mobile-ready (`/api/v1`, token auth, presigned uploads); the web app must work fully on its own.
- Secrets live in `.env` (never committed); keep `.env.example` updated.

## Design for change (user must be able to revise anything later)
- Types, platforms, reasons, claim types, thresholds: lookup tables / `settings` rows, never DB enums or hardcoded lists.
- Every schema change is an Alembic migration with a working downgrade; never edit an applied migration.
- History over overwrite: soft delete, `removed_at`, append-only logs.
- Versioned algorithms (score, prompts) and versioned API (`/api/v1`).
- Business logic in `services/`, thin API routes; tests on every service.
- Keys support rotation (key id stored with ciphertext, HMAC key version per row).

## Stack
Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic (uv), PostgreSQL 18 + pgvector, Redis + arq, SeaweedFS (S3 API via boto3; MinIO images discontinued), asyncpg, Next.js (pnpm), Docker Compose.

## Workflow
- Build in vertical slices: schema → models → endpoint → tests, one at a time.
- Frontend only builds against endpoints that already exist and work.
- Write tests for every service; run `ruff` and `pytest` before committing.

## Dev notes
- **Project, code, uv and Claude run on Windows** (`E:	rustlinktn`). **Only the services** (Postgres, Redis, SeaweedFS) run in **WSL2 Ubuntu with Docker Engine**; Docker Desktop is not used (RAM). Windows reaches them on 127.0.0.1 (WSL port forwarding).
- **Automatic:** anything that imports `app.db` (API, worker, tests, alembic, CLI) starts the services if Postgres isn't reachable (`app/core/dev_services.py`, Windows + APP_ENV=dev only, disable with TRUSTLINK_AUTOSTART=0). A hidden watcher stops them and shuts Ubuntu down after 30 min without connections. Cold start ≈ 30 s.
- Manual (rarely needed): `services-start.cmd` / `services-stop.cmd` / `services-status.cmd` (`scripts/services.ps1`). Start keeps Ubuntu awake with a hidden `wsl --exec sleep infinity` (WSL otherwise shuts Ubuntu down mid-work); stop shuts Ubuntu down so all its RAM returns to Windows. Any other docker command: prefix with `wsl -d Ubuntu`.
- Memory: `C:\Users\asus\.wslconfig` caps WSL at 2 GB (+ autoMemoryReclaim, sparseVhd); each container has a `mem_limit` in docker-compose.yml. Services use ~200 MB. If the backend/worker containers (`--profile app`) also run in Docker, raise the WSL cap to 3 GB.
- Windows: use 127.0.0.1, not localhost (IPv6 stall). Use asyncpg, not psycopg async (Proactor loop unsupported).
- Commands: see README.md.

## Frontend rules (web app in `frontend/`, Next.js)
- Spec: `docs/design/landing-desktop.dc.html` + `landing-mobile.dc.html` (the approved drawing: exact colours, copy, motion), `docs/frontend-api-map.md` (screens → endpoints), `docs/frontend-architecture.md` (how the code is organised; keep it updated).
- Look: dark scanner by default + full light mode; the only accent is the flag red `#E70013`; headings Space Grotesk, text IBM Plex Sans, data JetBrains Mono, Arabic IBM Plex Sans Arabic. Never Tunisian folklore/tourist themes. Medium energy: purposeful motion, `prefers-reduced-motion` always respected.
- Every colour, radius, shadow and motion timing comes from the tokens (`src/styles/tokens.css`), never hard-coded; both themes must pass contrast (text ≥ 4.5:1, large ≥ 3:1) — check light mode explicitly.
- All user-facing text lives in `messages/{fr,ar,en}.json` (next-intl). French is the default locale (no prefix), `/ar` is right-to-left, `/en`. URLs are English (`/sign-in`, `/how-we-verify`).
- Wording: facts only, never labels (see hard rules); tiers describe the evidence state; evidence files never appear on public pages, not even blurred.
- API: only through the generated typed client (`src/lib/api`, from `docs/design/openapi.json` via `pnpm gen:api`); handle the error envelope, rate limits and `401` refresh in one place; feature-detect modules (`GET /community/reference`, `POST /ai/assistant` → 404 = hide).
- Modular: one folder per feature under `src/features/*` (components, hooks, api calls, tests together); features never import each other's internals, only `src/components/ui`, `src/components/brand`, `src/lib`. Lists (tiers, journey steps, checks, examples) are data arrays, so adding one is adding one item.
- Every feature ships with tests: Vitest for logic, Playwright for flows (run against the real backend with the demo seed). `pnpm check` (typecheck + lint + unit) must pass before a commit.

## Current step
Steps 1-4, 8, 9 done (skeleton, identity core, accounts/claims/evidence/lookup/outcomes, evidence pipeline + worker, replies + store ownership + browser automation incl. TikTok, admin/moderation/credibility/appeals/trust score, reverse image: index + registry + photo facts). Step 12 dropped. Step 10 done (order book, WhatsApp confirmation, receipts, ratings, positive history, trust cards) + WhatsApp notifications. Demo seed (`app/demo/seed.py`) + `docs/demo-script.md` done. Delivery reporting done (companies + agents, storyline, links, representatives, order-book stats); carrier tracking dropped by the user. **Communities + AI system done** (project-context sections 16-17): step 5 done in hybrid form (provider interface Gemini → Groq → OpenRouter with teacher/student router, claim classification, evidence extraction RapidOCR + vision, Derja/Arabizi normalization, deterministic checks, fast-track + moderator final review, internal models that learn, assistant, watcher). Still open from step 5: full LLM reasoning brief, redaction labels on OCR words. **Sign-up backend done 2026-09-30** (form, SMS code first, optional email confirmation, store link → ownership challenge, store business number; password sign-in / forgot password come with the sign-in page). **Sign-up page built 2026-09-30** (`/sign-up`, `src/features/signup` + dev-only `src/features/demo`, e2e `e2e/signup.spec.ts`; phone layout is a simple stack for now, the phone drawing comes later; sign-in page built 2026-09-30: `/sign-in`, password + SMS code + forgot password, e2e `e2e/signin.spec.ts`). **Signed-in drawings 2026-10-01** (`docs/design/`: home with both feeds, Vérifier, dispute thread, claim window, Mes litiges; preview with `docs/design/preview/serve.py`; decisions in `docs/decisions.md`, newest last); the community post page is drawn; **Marché view, product window and orders page (`orders-desktop`: Mes commandes + one order with its steps, buyer and store) drawn 2026-10-01; store dashboard "Ma boutique" drawn 2026-10-01, redrawn 2026-10-02 (`dashboard-desktop`: nine tabs in four colour groups with sections, product window as a modal, hashtags, market analysis + competitor watch; decisions "Store dashboard v2"; products of any category — Fashion, Meubles et maison, Électronique with their own form, the others general with ready choices — and the 24 governorates for delivery, decisions "Products of any kind + the 24 governorates"; a product can be shared in a community post as a big or mini card; after a finished order each side says how it went, shown together, automatic after 7 days, a buyer's marks seen only by a store inside a confirmed order; a store's left menu has no "Commandes"; the ordering steps `order-desktop` drawn 2026-10-02: a bare page, a basket per store, the order slip that fills itself, one order at a time for a new buyer; basket added 2026-10-02: added from the product window only, grouped by store, the ordering page opens in a new tab); the store page `store-desktop` drawn 2026-10-02: profile + shop, public and owner views, three layouts, six tints, and two verified tags, "Vérifiée" by its other accounts or "Vérifiée sur TrustLinkTN" for a store born here, verified by number + e-mail — backend later; the buyer profile `profile-desktop` drawn 2026-10-02: public view without orders, a private record of facts seen by the buyer and by a store inside a confirmed order; hashtags are search keys, not pages: a search finds the products that carry the hashtag, a click on a hashtag runs that search; the account menu on every page (Paramètres, Contacter un modérateur, Se déconnecter), the ticket window (anyone can report anyone; tickets are for the platform and the communities, an order problem stays a dispute) and the settings page `settings-desktop` with "Mes tickets" drawn 2026-10-02; the saved page `saved-desktop` drawn 2026-10-02 (what changed since saved, alerts, lists, notes; a store also gets "Prix à suivre"); two kinds of store decided and drawn 2026-10-02 (a store with a page elsewhere is verified by its code as today; a store born here by its e-mail, tag "Vérifiée sur TrustLinkTN"; before verification a store is a normal buyer; then a "Mise en route" checklist opens the store: `signup-desktop` extended, `start-desktop` new; the coded sign-up is NOT yet extended; second pass the same day: store type, up to 5 shop hashtags, a real shop with hours and a Maps link shown on the store page, new look with the shop front and its shutter, decisions "New store, second pass"); the drawing phase ended 2026-10-02: the build plan is `docs/HANDOFF.md`, the generators of five drawings are in `docs/design/generators/`; still to draw: moderator screens, phone versions**; then build them (hard rules first, see HANDOFF section 5). **Marché decided 2026-10-01** (extra on top of the proposal: products of verified stores, orders paid at delivery only, messages only around an order, delivery through the store's own carrier account; `docs/decisions.md` "Marché (shop)"). **Every backend need of the drawings is listed in `docs/backend-todo.md`**, in build order. Decided with the user 2026-09-30, NOT built yet: disputes against stores and delivery companies become public threads (story, masked screenshots, the store's reply with proof, outcome; names/numbers/addresses/faces masked, originals private; buyer shown as anonymous "Acheteur"; states Non vérifié (automatic proof checks passed, weight 0) / Revue finale / Vérifié par un modérateur; people, agents and seller-to-buyer claims stay private). Rewrite the evidence + lookup-only hard rules first, then build the backend (public feed + thread endpoints, masking). **Frontend (step 7) started 2026-09-30:** design locked (`docs/design/`), `frontend/` scaffolded (Next.js 16, pnpm); building the foundation + the landing page first (no sign-in pages yet), then the other screens of `docs/frontend-api-map.md`.

## Final-touches list
- PaddleOCR engine behind `services/ocr.py` + benchmark on 20-30 real Tunisian screenshots (vs EasyOCR / Tesseract)
- YuNet face detector (OpenCV 5) instead of Haar cascade
- Video evidence: metadata (ffprobe), keyframes, face suggestions
- Marketplace listing → seller resolution (public view doesn't show the seller)
- Arabic font in receipts (fpdf2 + Noto Naskh Arabic + text shaping)
