# Numbers for the report

Measured on 2026-09-29 with read-only commands, **while another build was still adding the
community and AI modules**. Counts that grew during the measurement are marked *moving*:
re-run the commands below on the final code and replace them. Items marked **TODO** need the
finished build or a benchmark.

## How to re-measure (read-only)

```bash
cd /e/trustlinktn/backend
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
| API paths (OpenAPI) | 181 (*moving*: 135 before the community/AI routes landed) |
| API operations (path + method) | 199 (*moving*) |
| Versioned prefix | `/api/v1` (health checks outside) |
| Router files in `app/api/v1` | 23 (+ `community_schemas.py`, shared models) |

Operations per area (snapshot): community 43, admin 25, orders/ratings/trust cards 21, AI 14,
public pages 10, stores 9, moderation: claims 9, community moderation 8, images 7,
internal identity 6, moderation: evidence 6, claims 5, outcomes 5, appeals 4, auth 4,
lookup 4, moderation: trust score 4, dev (demo tools) 4, moderation: users 3, evidence 3,
health 2, me 2, reference 1.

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
| Cron jobs | 8 (outbox dispatch every 3 s, claim deadlines, reminders, expiries, nightly score decay, AI watcher) |
| Outbox retry policy | up to 5 runs per job, then admin retry |
| Tunable settings | 145 (core 42, AI 54, community 49), editable live by admins |

## Code size (Python, backend)

Files / all lines / non-blank non-comment lines (docstrings included). *Moving*.

| Area | Files | Lines | Code lines |
|---|---:|---:|---:|
| `app/services/` (core) | 41 | 9,105 | 7,925 |
| `app/services/ai/` | 19 | 6,352 | 5,417 |
| `app/services/community/` | 17 | 5,601 | 4,863 |
| `app/services/identity/` | 4 | 860 | 732 |
| `app/api/` | 28 | 7,249 | 5,694 |
| `app/models/` | 12 | 1,642 | 1,300 |
| `app/demo/` | 4 | 1,348 | 1,249 |
| `app/core/` | 6 | 410 | 304 |
| `app/workers/` | 2 | 204 | 161 |
| `app/` root files | 6 | 370 | 316 |
| `alembic/` | 22 | 2,627 | 2,279 |
| `tests/` | 41 | 10,855 | 8,718 |
| **Total** | **204** | **46,623** | **38,958** |

Frontend: **TODO** (step 7; `frontend/` empty on 2026-09-29). Add its TypeScript line count.

## Tests

| Fact | Value |
|---|---|
| Tests collected (all) | 573 (*moving*: 437 → 539 → 573 during the measurement) |
| Unit tests (no services) | 147 |
| Integration tests (real Postgres, Redis, S3) | 426 |
| Test files | 36 (`tests/` + `tests/db/`) |
| Pass rate, duration, exit code of the final run | **TODO** (full run on the finished build: `uv run pytest -m "integration or not integration"`) |
| Coverage | **TODO** (optional: `uv run pytest --cov=app -m "integration or not integration"`, needs `pytest-cov`) |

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
| Demo seed rebuild | ~1 min, 16 personas |
| AI seed data (snapshot) | 478 claim-type examples over 17 types, 67 Derja glossary terms, 24 help topics |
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
| Final endpoint / table / test counts | Re-run the commands at the top of this file |
