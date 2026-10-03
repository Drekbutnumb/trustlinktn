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
