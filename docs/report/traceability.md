# Traceability: proposal → implementation → demo

Every commitment of the validated proposal (`docs/proposal.md`, wording fixed) mapped to where
it is implemented and how to show it to the jury. Demo steps refer to the scenarios of
`docs/demo-script.md` ("S1" = scenario 1). Paths are under `/api/v1`.
Status (2026-09-30): **done** = implemented and tested; **TODO** = not started or still needs a
number.

## 1. Proposal commitments

### Project overview

| # | Commitment (proposal) | Implemented in | How to demo | Status |
|---|---|---|---|---|
| P1 | Cross-platform trust verification for Facebook Marketplace, Instagram, TikTok Live, Tayara | `identity/profile_url.py` (FB, IG, TikTok, Tayara links → platform + internal id or handle; share links resolved by the browser), `platforms` table, `lookup.py` | S1: look up a TikTok store, then its old handle; compare an Instagram store | done. Gaps: Marketplace listing → seller needs a logged-in view (final touches); TikTok Live sellers are handled through their TikTok profile |
| P2 | AI extracts and verifies evidence from user reports | Worker `evidence_processing.py` (metadata, pHash, faces, OCR via `ocr.py`), `ai/checks.py` (8 deterministic checks: target in evidence, required evidence, evidence not reused, reporter in good standing, facts-only wording, dates consistent, no edit signs, type confident), `ai/fasttrack.py` | S5: file a claim, open the case: AI checks with evidence ids; `POST /moderation/claims/{id}/ai-checks` | done. Arabic script is read by Gemini (with a key); local Arabic OCR: TODO (PaddleOCR, final touches) |
| P3 | Resolve seller and buyer identities across disconnected platforms | `identity/service.py` (identifiers, edges, clusters, merge/split), edge reasons (`same_claim`, `parcel_label`, `owner_linked`, `same_account`, `link_resolved`, `phash_match`...), `store_check.py` (renamed TikTok accounts) | S2: the parcel-label number returns the same history as the TikTok store and the chat number | done |
| P4 | Weighted, corroboration-based trust score | `trust_score.py` (type weight × evidence strength × credibility × outcome × decay; independence groups; saturation), `trust_scores`, `trust_score_history` | S9: `/admin/settings` change a threshold → `POST /admin/scores/recompute-all`; staff breakdown `GET /moderation/claims/{id}/score` | done |
| P5 | Help buyers and sellers decide before cash-on-delivery | Store lookup (public), phone lookup (OTP), buyer report for verified stores (`lookup.py`), automatic buyer check on each order (`orders.py`), trust cards | S1, S3 ("check it's really them"), S4 (store checks a buyer before shipping) | done |

### Objectives

| # | Commitment | Implemented in | How to demo | Status |
|---|---|---|---|---|
| O1 | Registration-gated, evidence-mandatory reporting | Phone OTP accounts (`auth.py`); filing needs an account; `claim_types.required_evidence`; DB trigger `claim_entries_need_evidence` (every entry, not only the first); presigned uploads (`evidence.py`) | S5: `POST /claims` without evidence → `missing_evidence`; replies need evidence too | done |
| O1 | ... and trust-scoring platform | See P4 + public tiers (`trust_score.py`, `lookup.py`) | S1 tiers: corroborated / resolved / disputed | done |
| O2 | AI extracts, verifies and cross-references evidence across platforms and languages | Extraction: OCR + metadata (worker). Verification: `ai/checks.py`. Cross-reference: same file (sha256), same photo (pHash), similar photo (CLIP + pgvector, `image_match.py`), similar claim texts (`ai/similarity.py`), evidence reused by another account. Languages: `ai/derja.py` (Derja in Arabic script, Arabizi, French) + glossary, translation (`POST /ai/translate`) | S6: `GET /moderation/evidence/{id}/similar` matches a registered original; similar claims in the case view | done. TODO: accuracy numbers ([numbers.md](numbers.md)) |
| O3 | Cross-platform identity resolution | See P3 | S2 | done |
| O3 | Weighted, tiered trust classification | Tiers `no_reports`, `under_review`, `under_final_review`, `resolved`, `disputed`, `single_report`, `multiple_reports`, `corroborated` (hysteresis; top tier needs a moderator's confirmation `POST /moderation/scores/{cluster}/{side}/confirm`) | S1, S7 (answered with contradicting evidence → disputed) | done |

### Expected outcomes

| # | Commitment | Implemented in | How to demo | Status |
|---|---|---|---|---|
| E1 | Evidence-based seller and buyer trust reports | Seller side: `POST /lookup/store`, trust card `GET /public/cards/{slug}`. Buyer side: buyer report in `POST /lookup/phone` for verified stores (reviewed claims only, month, type, status, outcome, different stores, watermark). Delivery side: `POST /lookup/carrier` | S1, S3, S4, S11 | done |
| E2 | Working cross-platform identity resolution | See P3; staff tools `GET /internal/clusters/{id}`; renames and recycled handles (`profile_handle_history`, `same_account`) | S2, S1 (old handle) | done |
| E3 | AI-assisted reporting pipeline | Claim helper `POST /ai/claim-helper` (missing evidence, label words, type suggestion), internal claim-type model, assistant `POST /ai/assistant`, translation | Web form / Swagger: claim helper on a Derja text | done |
| E3 | AI-assisted moderation pipeline | Evidence checks + fast-track (`ai/fasttrack.py`), final review (`POST /moderation/claims/{id}/final-review`), claim brief `POST /ai/summarize-claim`, suggested redactions (faces, phone lines from OCR), similar images/claims, community AI reports, watcher alerts (`/ai/admin/watcher`) | S5 + moderator tab `final_review`; S6 | done. Still open: full LLM reasoning brief, redaction labels on OCR words |
| E4 | Access-controlled personal data handling | `core/crypto.py` (HMAC + AES-256-GCM, key ids); evidence visibility rules (`redaction.py`, `GET /evidence/{id}/view`); `target_confirmed` on approval; buyer data only for verified stores (`permissions.py`); rate limits; `audit_log` for original access and phone reveal; community media re-encoded without EXIF/GPS; phones masked before any external AI call (`ai/helpers.py`) | S7: the reported store opens the buyer's receipt, any other buyer gets 404; S4 watermark code | done |
| E5 | Implemented and validated within scope | 704 automated tests on 2026-09-30 (171 unit + 533 integration on real Postgres/Redis/S3), all passing; demo seed (`app/demo/seed.py`) and `docs/demo-script.md` | `uv run pytest -m "integration or not integration"` before the demo | done |

### Technologies

| # | Technology | Where | Status |
|---|---|---|---|
| T1 | Python | Backend: Python 3.12, FastAPI, SQLAlchemy 2, Alembic, arq, uv | done |
| T2 | Node.js | Web app on Next.js 16 (Node.js runtime, pnpm): server rendering, API proxy, i18n routing | started 2026-09-30: foundation + landing page (921 unit + 20 e2e tests); other screens next |
| T3 | React / React Native | React through Next.js; React Native app later. The API is mobile-ready now: `/api/v1`, token auth (refresh in body for mobile), presigned uploads, error codes, `devices` table | web: started 2026-09-30 (React 19 via Next.js 16, landing page); mobile: later |
| T4 | NLP | `ai/derja.py` (normalization, Arabizi, glossary `derja_terms`), TF-IDF classifiers (`ai/textmodel.py`: claim type, accusation/insult, help intent), `ai/similarity.py`, label-word filters (`community/filters.py`), language detection | done |
| T5 | LLM models | `ai/provider.py`: one `complete()` interface, providers Gemini → Groq → OpenRouter (free tiers), cache `ai_cache`, budgets, versioned prompts with guardrails (`ai/prompts.py`) | done |
| T6 | PostgreSQL | PostgreSQL 18 + pgvector (HNSW index on image embeddings), 65 tables, 11 triggers | done |
| T7 | Graph-based identity resolution | `identifiers` (nodes), `identifier_edges` (edges with reasons), `clusters` = connected components of active edges, suggested edges never merge, `cluster_actions` log | done |
| T8 | Browser automation | `browser.py` + `store_check.py` (Playwright, headless Chromium): bio-code ownership checks, snapshots, share-link resolution, store photos | done (S10) |
| T9 | API development | FastAPI `/api/v1`, OpenAPI docs at `/docs`, machine-readable error codes | done |
| T10 | Docker | `docker-compose.yml`: Postgres+pgvector, Redis, SeaweedFS (+ backend/worker under `--profile app`) | done |
| T11 | Image hashing | sha256 (identical), 64-bit pHash (`imaging.py`), CLIP ViT-B/32 embeddings via ONNX (`embeddings.py`), original photo registry (`originals.py`) | done (S6) |
| T12 | Credibility scoring | `credibility.py` (0..1, strikes, automatic filing suspension), `credibility_events` | done (S7) |
| T13 | Data security | HMAC + AES-GCM with key rotation, JWT + rotating refresh tokens (reuse detection), OTP stored as HMAC, rate limits, presigned uploads with magic-byte check, append-only audit log, secrets in `.env` | done |

## 2. Design principles and where they are enforced

| Principle | Enforced in code | Enforced in the database |
|---|---|---|
| **Facts, not labels** | Tier names describe evidence (`trust_score.py`); outcomes are facts (`claim_outcomes` rows: "refunded", "answered with contradicting evidence"); setting `label_words` flags claims in the moderation queue (`moderation.find_label_words`) and hides rating comments (`ratings.uses_label_words`); community text rules refuse accusations (`community/filters.py`); AI guardrails in every system prompt (`ai/prompts.GUARDRAILS`) and label-word outputs refused (`ai/helpers.py`); AI check `facts_only_wording` | `claim_outcomes.category` check: resolved / unanswered / contested / dismissed (no "won/lost") |
| **Lookup-only, never browsable** | `lookup.py`: you must know the link or number; no endpoint lists reported people (only `/lookup/carriers` lists companies); unknown target = all zeros; linked numbers never shown; per-IP / per-user rate limits (Redis); every lookup logged; directory lists only verified stores whose owner opted in (`community/discovery.py`); agents and buyers never listed; internal identity API needs `X-Internal-Key` | `lookups` log with HMAC of the query only |
| **Evidence privacy** | Only the two parties and staff ever see evidence; the respondent only after approval (`redaction.py`, `GET /evidence/{id}/view` short-lived links); approval needs `target_confirmed` (`moderation.approve`); staff access to originals audited; metadata (device, GPS) staff-only; solid-box redaction, re-encoded without metadata; community photos re-encoded (EXIF/GPS dropped); external AI never receives phone numbers; buyer reports watermarked | Identifiers stored as `value_hmac` + `value_encrypted` (no clear values); `evidence_guard` freezes uploaded files; `audit_log` append-only |
| **Independence of reporters** | `trust_score.py`: reporters sharing a phone cluster, a device or an evidence file form one group counted once (strongest claim); one reporter counts once per target; saturating score; `evidence.duplicate_of_id` flags a file already sent by someone else; watcher `sybil_filing` and `vote_ring` alerts (`ai/watcher.py`) | `uq_claims_active_pair`: one open claim per reporter and target |
| **Reporter credibility** | `credibility.py`: applied when a claim closes (held up +, settled small +, outcome penalty), strikes for manipulated evidence → automatic filing suspension (`sanctions.py`); credibility weighs claims in the score (0.5 + score); "established reporter" rule for "under review" visibility (`claims._is_established`); AI check `reporter_in_good_standing`; reversal on appeal | `credibility_events` unique `(claim_id, key)`: a change is applied once; `reporter_credibility.score` check 0..1 |
| **Design for change** | 162 tunable settings (defaults in code, overrides editable live by admins, `admin.py`); versioned score (`SCORE_VERSION`), prompts (`ai/prompts.py`), AI models (`ai/registry.py`, rollback = activate another version); one AI provider interface (config picks providers); OCR and SMS behind one interface; modules switchable (`COMMUNITY_ENABLED`, `AI_ENABLED`); versioned API `/api/v1` | 12 lookup tables instead of enums; every schema change is a migration with a working downgrade; key id stored with ciphertext, `hmac_key_version` per row; soft delete / end dates |
| Evidence is mandatory | `claims.file_claim` (required evidence of the type), `threads.add_entry` | Constraint trigger `claim_entries_need_evidence` |
| Claims can't be deleted or rewritten | No delete path in the API; corrections are new entries; only mutual resolution closes a claim (`outcomes.py`) | Triggers `claims_no_delete`, `claims_guard`, `claim_entries_no_delete`, `claim_entries_immutable`, `evidence_no_delete` |
| Right of reply and fairness | `parties.py` (respondent = owner of the exact target, ownership period), `threads.py` (capped rounds, evidence each time), late reply reopens "not answered", appeals decided by another moderator (`appeals.py`), moderators never handle their own cases | `uq_claim_resolutions_open`; appeals unique per decision |
| AI never decides | `ai/fasttrack.py` only publishes as "under final review" (weight 0 until a moderator confirms); AI reports never hide content (`community/moderation.py`); every AI output logged (`ai_predictions`) with its model version | `ai_predictions` insert-only log |
| Score stays internal | No public schema contains the number; staff breakdown only (`moderation_scores.py`) | `trust_score_history` keeps inputs + breakdown for audit |
