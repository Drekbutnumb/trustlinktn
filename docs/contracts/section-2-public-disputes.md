# Section 2 — public disputes: the contract (2026-10-05)

Build map slice 2: PUB-1…10, THR-1…5. Drawing: `docs/design/dispute-desktop.dc.html` (viewers
reporter / store / public / guest, stages; variants in `docs/design/preview/serve.py`).
Rules: CLAUDE.md hard rules "Who sees evidence", "Public vs private", "Public states of a dispute";
decisions `docs/decisions.md` "Dispute thread: drawing ↔ backend contract", "Hard rules rewritten
after the drawings". Order: **2a public side (backend) → 2b thread rules (backend) → 2c the page
(frontend)**, one after the other (they share `services/claims.py` / `threads.py`).

## The public states (PUB-2) — replaces "established reporters"
- Filing: every claim starts **private** (no `pending_public` from filing any more; remove
  `_is_established` and its settings use from filing; keep the old rows readable).
- The automatic checks (`services/ai/fasttrack.py` → `checks.py`) run on every claim as today. When
  **every required check passed**, the claim is published automatically:
  - fast-track conditions met (confidence ≥ threshold, teacher agrees…) → **Revue finale** (as today);
  - otherwise → **Non vérifié** (new): public like a fast-tracked claim (the reported side can read and
    answer), weight 0 in the score, waits for a moderator like Revue finale.
  - a required check failed → stays private until a moderator decides (as today).
- A moderator's approval → **Vérifié par un modérateur** (counts in the score). A moderator's final
  review of Non vérifié / Revue finale: confirm → Vérifié; pull back → private again (as today).
- One API field everywhere a claim's state shows: `public_state` = `unverified` | `final_review` |
  `verified` | null (private). Score and lookup: unverified and final_review weigh 0 (as
  final_review today); lookup tiers count them as "under review" (no new tier).
- Settings, not code: which checks are required stays in the checks; nothing hard-coded.

## Who may ever be public (PUB-1)
- Only claims against a **store** (a store profile target) and against a **delivery company**
  (`to_delivery` with a company, never an agent or a phone number). Never `seller_to_buyer`, never a
  phone target, never a delivery agent, never a person. These stay lookup-only and private.
- The buyer (claimant of a claim against a store) is shown as the anonymous **"Acheteur"**: no
  nickname, no avatar, no profile link. The store / company is shown by its public name and link.
- One service builds the public projection (`services/public_disputes.py`): every public endpoint
  goes through it; nothing else serialises a claim for the public.

## Masking (PUB-3, PUB-4, PUB-8)
- **Text** (title, story, storyline, every entry, replies): masked automatically before it is public:
  phone numbers (the community filters' `find_phone_numbers`), e-mail addresses, street addresses
  (rue / avenue / av. / cité / résidence / route … up to the end of the clause), the claimant's own
  name and nickname, and any person name the AI labels when a provider is on. Masked spans become
  `•••` with a kind (`phone` / `email` / `address` / `name`) so the page can show "masqué". Label words
  stop publication of that text (it stays private, the author is told). Store names and handles are
  never masked (the store is public). The author gets a **preview** of the public text before
  publishing (a dry-run endpoint).
- **Files**: public only as the masked copy a moderator confirmed (`Evidence.redaction_published_at`,
  `redacted_key`); a file without a confirmed copy is listed as "en attente de masquage" (no image).
  Public files are streamed by a public endpoint that only ever reads `redacted_key`.
- **Replies** go through the same path: the other party sees them at once (as today); the public sees
  the masked text at once when nothing blocks it, files after a moderator confirmed their masking.

## Public endpoints (PUB-5, 6, 7, 10) — readable signed out
- `GET /public/disputes` — the feed: cursor, tabs (latest / unanswered / resolved), filters platform,
  state, type; day groups computed by the app. Card: case number, title (masked), store or company
  (name, platform, link), state, type, amount, date, counts (entries, proofs), last move.
- `GET /public/disputes/{case}` — one public thread: the projection + the reader's role
  (`reporter` / `store` / `public` / `guest`: a party reading the public view gets its role, so the
  page can offer "Originaux / Vue publique").
- `GET /public/disputes/{case}/evidence/{n}` — a masked copy (P1, P2…), image only, no metadata.
- `GET /public/stores/{profile_id}/disputes` and the company equivalent — PUB-10.
- **Case number** (PUB-7): a public, non-guessable-order-free short code per public claim
  (e.g. `TL-2026-0143` from a sequence) stored on the claim; the uuid is never in public URLs.

## Guarantees (PUB-9)
Tests that no public endpoint ever returns: an original file or its key, a buyer's identity (id,
nickname, phone, e-mail), a delivery agent, a phone-number target, a seller→buyer claim, a private or
pulled-back claim, or unmasked text.

## Thread rules (THR, slice 2b, after 2a)
THR-1 turns (a reply passes the turn; one "ajout" per turn usable during the other side's turn);
THR-2 a deadline per turn for both sides, a moderator steps in when it runs out (job); THR-3 settings:
answer 10 days, appeal 7 days, turns per side 3 (setting, the user may change it); THR-4 settlement
block (`open_resolution.can_answer`); THR-5 follow a dispute (not a party) + notifications.

## Parts and owners
| Part | Owner | Files |
|---|---|---|
| 2a public side: states, projection, masking, endpoints, case number, guarantees, migration `0025`, seed scene, openapi | backend agent P (Opus) | `services/public_disputes.py` (new), `services/text_masking.py` (new), `api/v1/public_disputes.py` (new), changes in `services/{claims,threads,moderation,lookup,trust_score,redaction}.py`, `services/ai/fasttrack.py`, `models/claims.py`, `alembic/versions/0025_*`, `demo/seed.py` (public states in the demo), tests `tests/db/test_public_disputes.py`, `test_text_masking.py` (+ the existing tests it must update) |
| 2b thread rules | backend agent T (after P) | `services/{claims,threads}.py` entry rules, a deadlines job, settings, follows table (migration `0026`), tests |
| 2c the page `/disputes/[id]` (four viewers), the public routes | frontend (after 2a) | `frontend/src/features/dispute/**`, routes |

Test lanes on this PC: agent P `TEST_DB_NAME=trustlink_test_l1 TEST_REDIS_DB=11
TEST_BUCKET=trustlink-test-l1`; agent T `…_l2`, `12`, `…-l2`. Use `-n 4` for a file, never the whole
suite (the lead runs it once at the join).
