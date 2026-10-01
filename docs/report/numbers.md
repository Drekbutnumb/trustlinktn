# Numbers for the report

Measured on 2026-09-30 on the finished backend (communities + AI modules included), with the
read-only commands below. Re-run them after any later change (the frontend, step 7, is not
counted yet). Items marked **TODO** need the frontend or a benchmark.

## How to re-measure (read-only)

```bash
cd backend
# endpoints, tables, migrations, settings, jobs, lines of code
TRUSTLINK_AUTOSTART=0 uv run python ../docs/report/scripts/report_numbers.py
# tests (unit + integration)
TRUSTLINK_AUTOSTART=0 uv run pytest --collect-only -q -m "integration or not integration" | tail -3
TRUSTLINK_AUTOSTART=0 uv run pytest --collect-only -q -m "not integration" | tail -1
# ER diagrams for database.md
TRUSTLINK_AUTOSTART=0 uv run python ../docs/report/scripts/er_diagrams.py
```

`TRUSTLINK_AUTOSTART=0` keeps the WSL services off (nothing here needs them).

## API

| Fact | Value |
|---|---|
| API paths (OpenAPI) | 196 (135 before the community and AI modules) |
| API operations (path + method) | 216 |
| Versioned prefix | `/api/v1` (health checks outside) |
| Router files in `app/api/v1` | 24 (+ `community_schemas.py`, shared models) |

Operations per area: community 44, AI 27, admin 25, orders/ratings/trust cards 21,
public pages 10, stores 10, moderation: claims 9, community moderation 8, images 8,
internal identity 6, moderation: evidence 6, claims 5, outcomes 5, appeals 4, auth 4,
lookup 4, moderation: trust score 4, dev (demo tools) 4, me 3, moderation: users 3,
evidence 3, health 2, reference 1.

## Database

| Fact | Value |
|---|---|
| Tables | 65 (+ `alembic_version`) |
| Columns | 623 |
| Foreign keys | 126 |
| Indexes (incl. partial unique and 1 HNSW vector index) | 82 |
| Check constraints | 57 |
| Alembic migrations | 21 (`0001`..`0021`), each with a downgrade |
| Trigger functions / triggers | 6 / 11 (checked on the live dev DB, revision 0021) |
| Lookup tables (instead of enums) | 12 |
| Extensions | pgvector 0.8.6, pgcrypto |
| PostgreSQL version | 18.6 |

Reference data (dev DB after migrations): 17 claim types (7 buyer/store, 10 delivery),
15 claim outcomes, 16 evidence kinds, 4 platforms, 7 identifier types (RIB dormant),
11 edge reasons, 6 delivery companies, 6 payment methods, 3 roles, 3 post kinds,
4 reaction kinds, 6 content-report reasons.

## Background processing

| Fact | Value |
|---|---|
| Outbox job types | 16 |
| Worker functions | 12 |
| Cron jobs | 11 (outbox dispatch every 3 s, close unanswered claims, deadline reminders, expire uploads, expire ownership challenges, end suspensions, nightly score decay, AI models warm-up, nightly AI retrain, AI watcher, community media cleanup) |
| Outbox retry policy | up to 5 runs per job, then admin retry |
| Tunable settings | 162 (core 42, AI 69, community 51), editable live by admins |

## Code size (Python, backend)

Files / all lines / non-blank non-comment lines (docstrings included).

| Area | Files | Lines | Code lines |
|---|---:|---:|---:|
| `app/services/` (core) | 42 | 9,855 | 8,537 |
| `app/services/ai/` | 23 | 9,123 | 7,755 |
| `app/services/community/` | 18 | 5,970 | 5,171 |
| `app/services/identity/` | 4 | 860 | 732 |
| `app/api/` | 29 | 9,376 | 7,445 |
| `app/models/` | 12 | 1,642 | 1,300 |
| `app/demo/` | 4 | 2,419 | 2,281 |
| `app/core/` | 8 | 457 | 343 |
| `app/workers/` | 2 | 217 | 169 |
| `app/` root files | 6 | 415 | 351 |
| `alembic/` | 22 | 2,627 | 2,279 |
| `tests/` | 54 | 16,698 | 13,550 |
| **Total** | **226** | **59,659** | **49,913** |

Frontend (2026-09-30, landing page + foundation): ~16,900 non-blank lines of TypeScript/TSX in `frontend/src`
(not counting the generated API types `schema.d.ts`), 309 source + test files. Re-count when more screens exist.

Design drawings (2026-10-01, `docs/design/*.dc.html`, interactive Design-canvas pages used as the spec):
7 drawings, 5,393 lines — landing desktop 803 + mobile 93, sign-up 957, sign-in 556, home 1,395,
Vérifier 869, dispute thread 720 (`grep -c '' docs/design/*.dc.html`).

## Tests

| Fact | Value |
|---|---|
| Tests collected (all) | 704 |
| Unit tests (no services) | 171 |
| Integration tests (real Postgres, Redis, S3) | 533 |
| Test files | 49 (`tests/` 14 + `tests/db/` 35) |
| Final run (2026-09-30, Windows 10 + WSL2 services, 3 workers) | 100 % pass, exit code 0: unit 171 in 5.7 s (`uv run pytest -q -n 3`), integration 533 in 3 min 2 s (`uv run pytest -m integration -n 3 -q`) |
| Coverage | **TODO** (optional: `uv run pytest --cov=app -m "integration or not integration"`, needs `pytest-cov`) |
| Web app unit tests (Vitest) | 921 in 96 files, all passing (2026-09-30) |
| Web app end-to-end (Playwright, real backend + demo seed) | 20 passing, 1 known issue (`fixme`), sign-in scenarios skipped until those pages exist |

## Measured behaviour (from the build notes, `docs/project-context.md` section 15)

| Fact | Value |
|---|---|
| Image embedding (CLIP ViT-B/32, ONNX, CPU) | ~25-30 ms per image, model ~340 MB, loaded once in the worker |
| CLIP cosine, calibration on distinct images | different photos 0.50-0.78; same photo cropped 0.985 (pHash missed it: 30 bits); grayscale 0.83 |
| Match thresholds (settings) | staff "similar" >= 0.93, public fact >= 0.97, pHash <= 6 bits |
| Store photos read by the browser (live, 2026-09-29) | Tayara 26, Instagram 13, TikTok 1 (profile picture) |
| TikTok bio-code check | verified live on two accounts |
| Services memory limits | Postgres 384 MB, Redis 128 MB, SeaweedFS 384 MB (actual use ~200 MB in total) |
| Services cold start (WSL) | ~30 s |
| Demo seed rebuild | ~35 s, 17 personas (+ the admin), 6 stores, 6 communities, 20 posts, 56 comments (2026-09-30) |
| AI seed data | 478 claim-type examples over 17 types, 237 accusation/insult examples (3 labels), 494 help-intent examples over 27 topics, 81 Derja glossary terms |
| Claim-type model on the demo seed | v2 (seed files + 15 moderator labels) macro-F1 0.76 on its holdout, same as v1 → activated (the seed's small holdout; not a benchmark) |
| Fast-track threshold | 0.9 (weighted share of passed checks), evidence wait 10 min (settings) |

## TODO: numbers that need the finished build or a benchmark

| Number | How to get it |
|---|---|
| **AI claim-type classifier accuracy** (macro-F1 on the holdout, per class) | `ai_models.metrics` of the active `claim_type` version (AI dashboard); report seed-only vs seed + moderator labels |
| **Accusation / insult detector** precision and recall | Same, model `accusation`; plus a hand-labelled sample of community texts in Derja / Arabizi / French |
| **Help-intent model** accuracy | Same, model `help_intent` |
| **Fast-track quality** | `ai/fasttrack.py` `fast_track_stats()` over the demo period: share fast-tracked, share confirmed vs pulled back at final review |
| **Evidence checks** | On the demo claims: how often each check passes / fails / can't run |
| **External AI usage** | `GET /ai/status`: calls, errors, cache hits per provider (free quotas never exceeded) |
| **OCR benchmark** | 20-30 real Tunisian screenshots (chat, D17/Flouci receipts, parcel labels): character error rate, phone-number recall, time per image; RapidOCR (current) vs PaddleOCR vs EasyOCR vs Tesseract; Arabic script separately |
| Evidence processing time per image | Worker logs of `process_evidence_job` (metadata + pHash + faces + OCR + index) |
| Ownership check time (Playwright) | Worker logs of `check_ownership_job` per platform |
| Lookup latency | p50 / p95 of `POST /lookup/store` and `POST /lookup/phone` on the demo data |
| Worker peak RAM | Task Manager while processing evidence (CLIP + OCR + Chromium loaded); compare with the 2 GB WSL cap |
| Final counts after the frontend | Re-run the commands at the top of this file |
