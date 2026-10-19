# System architecture

Snapshot of the code on 2026-09-29, checked against the finished backend on 2026-09-30.
Numbers are in [numbers.md](numbers.md).

## 1. Overview

TrustLinkTN is an API-first system. One FastAPI application (`/api/v1`) holds all business rules;
a background worker (arq) does the slow work (image processing, browser automation, scores,
messages, AI). PostgreSQL is the single source of truth (data, identity graph, image vectors,
job outbox, audit log). Redis carries the job queue, rate limits and counters. Files (evidence,
snapshots, photos, AI model files) live in S3-compatible storage (SeaweedFS in dev).

The web app (Next.js, build step 7) and a later mobile app are thin clients of the same API.
At the time of writing `frontend/` is still empty: the demo runs on the API (Swagger `/docs`)
and the seeded demo data.

## 2. Component diagram

```mermaid
flowchart LR
    subgraph Clients
        WEB["Web app<br/>Next.js (React), pnpm<br/>(step 7)"]
        MOB["Mobile app<br/>(later, same API)"]
        DOCS["Swagger /docs<br/>(demo, admin)"]
        PHONE["Buyer's phone<br/>WhatsApp link, QR codes"]
    end

    subgraph API["FastAPI app - /api/v1"]
        ROUTES["Routers (thin)<br/>auth, claims, evidence, lookup,<br/>moderation, stores, commerce,<br/>public, admin, community, ai"]
        SERVICES["Services (business rules)<br/>app/services/*"]
        ROUTES --> SERVICES
    end

    subgraph Data
        PG[("PostgreSQL 18<br/>+ pgvector<br/>data, graph, vectors,<br/>outbox, audit_log")]
        REDIS[("Redis 8<br/>arq queue, rate limits,<br/>AI budget counters")]
        S3[("SeaweedFS (S3 API)<br/>evidence, redacted copies,<br/>snapshots, photos, media,<br/>AI model files")]
    end

    subgraph Worker["arq worker"]
        DISP["Outbox dispatcher<br/>(cron every 3 s)"]
        JOBS["Jobs: evidence processing,<br/>image index, ownership check,<br/>snapshots, scores, credibility,<br/>notifications, AI fast-track,<br/>community AI + crons"]
        PW["Playwright<br/>headless Chromium"]
        CLIP["CLIP ViT-B/32<br/>ONNX (fastembed)"]
        OCR["OCR: RapidOCR<br/>(PP-OCRv4 on ONNX)"]
        CV["OpenCV faces,<br/>pHash, EXIF"]
        IAI["Internal AI<br/>scikit-learn TF-IDF models,<br/>Derja normalizer, similarity"]
    end

    subgraph External
        PAGES["Public store pages<br/>Facebook, Instagram,<br/>TikTok, Tayara"]
        LLM["External AI (free tiers)<br/>Gemini -> Groq -> OpenRouter"]
        WA["WhatsApp Cloud API (Meta)<br/>SMS fallback"]
        LENS["SerpApi Google Lens<br/>(optional)"]
    end

    WEB & MOB & DOCS & PHONE -->|HTTPS JSON, JWT| ROUTES
    WEB -.->|presigned PUT| S3
    SERVICES -->|SQLAlchemy 2 + asyncpg| PG
    SERVICES --> REDIS
    SERVICES -->|boto3, presigned URLs| S3
    SERVICES -->|same transaction| PG
    DISP -->|reads outbox rows| PG
    DISP -->|enqueue| REDIS
    REDIS --> JOBS
    JOBS --> PG & S3
    JOBS --- PW & CLIP & OCR & CV & IAI
    PW --> PAGES
    JOBS --> WA
    SERVICES --> IAI
    SERVICES -->|"complete() + cache"| LLM
    JOBS --> LLM
    SERVICES --> LENS
```

Notes:
- The API also calls the internal AI models directly (a few ms per call: claim-type suggestion,
  label-word check, similar claims). External LLMs are always optional: every call has a
  fallback (internal model or rules), answers are cached in `ai_cache`, and a per-provider
  budget in Redis keeps usage under the free quotas.
- Heavy models load once per process and only in the worker (CLIP ~340 MB, OCR, Chromium).

## 3. Layers and rules

| Layer | Where | Rule |
|---|---|---|
| Routes | `app/api/v1/*.py` | Validate input (Pydantic), call one service, translate the result. No business logic. |
| Services | `app/services/**` | All rules (who may do what, state changes, facts). One test file per service area. |
| Models | `app/models/*.py` | SQLAlchemy 2 tables. Every change is an Alembic migration with a working downgrade. |
| DB rules | `backend/alembic/versions` | Triggers for the rules that must hold even if code has a bug (see [database.md](database.md)). |
| Worker | `app/workers/main.py` | Only calls services; every job is idempotent. |
| Config | `.env` + `app/core/config.py` | Secrets and switches. Tunable thresholds are `settings` rows (editable live by admins). |

API conventions: every error is `{error: {code, message}}` (clients translate the code);
auth is a short-lived JWT access token + rotating refresh token (httpOnly cookie for the web,
body for mobile); uploads go straight to storage with presigned URLs; `GET /api/v1/reference`
gives every list a form needs (claim types, evidence kinds, platforms, carriers, outcomes...).

## 4. Request flow (synchronous)

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant R as Router (/api/v1)
    participant D as Dependencies
    participant S as Service
    participant PG as PostgreSQL
    participant RD as Redis
    C->>R: HTTPS request (Bearer JWT)
    R->>D: DB session, Redis, current user
    D->>PG: load user (status, role)
    R->>S: call with validated input
    S->>RD: rate limit check (lookups, claims, OTP...)
    S->>PG: read / write rows (one transaction)
    S->>PG: add outbox row(s) in the same transaction
    S->>PG: audit_log row for sensitive actions
    R->>PG: COMMIT
    R-->>C: JSON (or {error: {code, message}})
```

## 5. Background flow (outbox -> Redis -> worker)

A job is written to the `outbox` table in the same transaction as the data it is about, so a
job can never be lost, and never runs for data that was rolled back.

```mermaid
sequenceDiagram
    autonumber
    participant S as Service (API)
    participant PG as PostgreSQL
    participant DP as Dispatcher (cron 3 s)
    participant RD as Redis (arq)
    participant W as Worker job
    S->>PG: INSERT data + INSERT outbox(job_type, payload)
    S->>PG: COMMIT
    DP->>PG: pending rows (dispatched_at IS NULL, known job types)
    DP->>RD: enqueue(function, kwargs, job_id="outbox:<row>:<run>")
    DP->>PG: dispatched_at = now()
    RD->>W: run job
    alt success
        W->>PG: results (idempotent)
    else failure
        W->>PG: error on the outbox row, run + 1
        Note over PG,DP: redispatched with a new job id,<br/>max 5 runs, then admin retry (/admin/jobs)
    end
```

Job types (16, `app/services/outbox.py` + module `events.py` files):

| Job type | Worker function | What it does |
|---|---|---|
| `evidence.uploaded` | `process_evidence_job` | Metadata, pHash, face boxes, OCR text + suggested redactions |
| `image.index` | `index_image_job` | pHash + CLIP embedding, match against the index |
| `ownership.check` | `check_ownership_job` | Browser opens the store page, looks for the bio code, snapshot |
| `profile.snapshot` | `snapshot_profile_job` | Snapshot of a reported store (max once per 24 h), store photos |
| `claim.submitted` | `analyze_claim_job` | AI evidence checks, maybe fast-track |
| `claim.approved` | `notify_claim_approved_job` | Score recompute + WhatsApp/SMS to the reported side |
| `claim.closed` | `apply_claim_closed_job` | Reporter credibility + score |
| `claim.reopened`, `claim.entry_added`, `claim.final_reviewed` | `recompute_score_job` | Score and tier |
| `cluster.changed` | `recompute_clusters_job` | Scores follow claims after a merge/split |
| `community.post_created/_edited`, `community.comment_created/_edited` | `community_post_ai_job`, `community_comment_ai_job` | Accusation/insult detection, price fact |
| `community.media_ready` | `community_media_ai_job` | Stolen-photo flag for moderators |

Cron jobs: outbox dispatch (3 s), close unanswered claims (15 min), deadline reminders (30 min),
expire pending uploads (hourly), expire ownership challenges (hourly), end timed suspensions
(hourly), recompute all scores (03:00, age decay), AI watcher (`run_watcher`, hourly), AI models
warm-up (hourly), nightly AI model retraining (03:30), community media cleanup (04:20).

## 6. Modules

### API routers (`app/api/v1`)
| File | Purpose |
|---|---|
| `auth.py` | Phone OTP sign-in/sign-up, refresh, logout |
| `me.py` | Own profile and preferences |
| `evidence.py` | Presigned upload, complete, view (short-lived link) |
| `claims.py` | File a claim, read it, my claims, claims against me, thread entries |
| `outcomes.py` | Settlement proposals (both parties), moderator outcomes |
| `lookup.py` | Store / phone / delivery-company lookup (never lists people) |
| `stores.py` | Store ownership verification, snapshots, ownership review |
| `images.py` | Original photo registry, notifications, similar images, web search |
| `commerce.py` | Order book, WhatsApp message, receipts, ratings, trust cards |
| `public.py` | Public pages: order confirmation, receipt check, trust card, ratings |
| `moderation_claims.py` | Claim queue (stages), case view, approve, request evidence, classify, notes, AI final review, re-run AI checks, hide entry |
| `moderation_evidence.py` | Redaction boxes, publish redacted copies |
| `moderation_users.py` | User view, sanctions |
| `moderation_scores.py` | Score breakdown (staff only), confirm top tier |
| `appeals.py` | File an appeal, appeal queue, decision by another moderator |
| `admin.py` | Stats, users, roles, settings, lookup tables, audit log, jobs, carriers |
| `reference.py` | Form data from the lookup tables |
| `internal_identity.py` | Dev/staff identity graph tools (internal key) |
| `community.py` | Communities, follows, my communities, for you; includes the two sub-routers below (shared services in `community_deps.py`) |
| `community_posts.py` | Posts, nested comments, accepted answers, follows of a post, reactions, media upload, my posts/saved/comments |
| `community_staff.py` | Community proposals, animateurs, pins, animateur hide/restore |
| `community_feed.py` | Feed tabs, not interested, suggestions, verified-store directory, store pages and follows, search |
| `community_moderation.py` | Content reports, live text check, posting limits, content queue |
| `ai.py` | Assistant, help topics, translation, claim helper, reply draft, post caption, claim brief for moderators, provider status, watcher and briefing (admin) |
| `dev.py` | Demo tools (dev only): personas, login-as, inbox, expire deadline |

### Core services (`app/services`)
| Module | Purpose |
|---|---|
| `auth.py` | OTP (HMAC-stored codes), JWT access, rotating refresh tokens, devices |
| `identity/normalize.py` | Canonical values (E.164 phones, handles, wallets) |
| `identity/profile_url.py` | Store link -> platform + stable key (internal id first) |
| `identity/service.py` | Identity graph: identifiers, edges, clusters, merge/split under an advisory lock |
| `claims.py` | Filing rules (evidence, direction, duplicates, orders, delivery reports), reading |
| `threads.py` | Right of reply: response, rebuttal, correction, capped rounds |
| `parties.py` | Who is claimant / respondent (exact target, ownership period) |
| `permissions.py` | Who may report or check buyers (verified store, age, sanctions) |
| `evidence.py` | Presigned upload, magic-byte check, sha256, reuse flag |
| `evidence_processing.py` | Worker: metadata, pHash, faces, OCR, suggested redactions |
| `imaging.py` | Pure image functions (metadata, pHash, faces, solid-box rendering) |
| `ocr.py` | OCR behind one interface (RapidOCR now, PaddleOCR later) + text helpers |
| `redaction.py` | Redaction boxes and who may see which version of a file |
| `moderation.py` | Queue, case view, approve (target confirmed), fast-track, final review |
| `outcomes.py` | Settlements (both sides) and moderator outcomes (written reason) |
| `appeals.py` | One appeal per person per decision, decided by another moderator |
| `credibility.py` | Reporter credibility and strikes, applied when a claim closes |
| `sanctions.py` | Filing / lookup / account suspensions |
| `trust_score.py` | Internal weighted score and public tiers (versioned) |
| `lookup.py` | Store, phone, carrier lookups, buyer report with watermark |
| `ownership.py` | Bio-code challenges, ownership periods, moderator review |
| `browser.py` | Playwright: open a public page like a visitor, classify the result |
| `store_check.py` | Ownership check, snapshots, share-link resolution |
| `image_index.py`, `image_match.py`, `embeddings.py` | Image index (sha256, pHash, CLIP + pgvector) and matches |
| `originals.py` | Original photo registry for verified stores |
| `orders.py` | Order book, auto buyer check, WhatsApp message, buyer confirmation |
| `receipts.py` | PDF receipt with QR and public verification |
| `ratings.py` | Store ratings with proof of purchase |
| `commerce_facts.py`, `carrier_stats.py` | Positive history and delivery-company stats (buyer-confirmed orders only) |
| `trust_cards.py` | Public trust card, QR, "check it's really them" |
| `messaging.py`, `notifications.py`, `sms.py`, `inbox.py` | WhatsApp Cloud API, SMS fallback, in-app notifications |
| `outbox.py` | Outbox dispatcher and failure tracking |
| `maintenance.py` | Cron jobs (deadlines, reminders, expiries) |
| `settings.py` | Tunable thresholds (defaults + `settings` rows) |
| `admin.py`, `audit.py`, `health.py` | Admin tools, audit log helper, health checks |

### AI module (`app/services/ai`, switch `AI_ENABLED`)
| Module | Purpose |
|---|---|
| `provider.py` | One `complete()` interface over external providers, cache, logging, never raises |
| `budget.py` | Per-provider request budget and usage counters (Redis) |
| `prompts.py` | Versioned prompts, guardrails, evidence as data blocks |
| `internal.py` | Public API of the internal models (claim type, accusation, help intent, similar) |
| `textmodel.py`, `training.py`, `registry.py` | TF-IDF classifiers, training loop, model versions in `ai_models` + storage |
| `derja.py` | Derja / Arabizi / French normalization + glossary |
| `similarity.py` | Similar claims and posts (TF-IDF cosine) |
| `checks.py`, `fasttrack.py` | Deterministic evidence checks and the fast-track |
| `community_ai.py` | Background checks on community content (accusations, price fact, stolen photos) |
| `assistant.py` | Website assistant: internal model -> external provider -> rules; only what the user may see |
| `helpers.py` | Translation, claim helper, reply draft, post caption, moderator claim brief (phones masked before any external call) |
| `watcher.py` | Hourly staff alerts: claim spikes, vote rings, sybil filing, failing jobs, backlogs |
| `settings.py`, `events.py`, `jobs.py` | Module settings, outbox events, worker jobs |

### Communities module (`app/services/community`, switch `COMMUNITY_ENABLED`)
| Module | Purpose |
|---|---|
| `communities.py` | Communities, follows |
| `posts.py`, `comments.py`, `reactions.py` | Posts, nested comments (depth 8), reactions |
| `media.py` | Picture upload, clean re-encoded copy, store-photo facts |
| `feed.py`, `ranking.py`, `search.py` | Feed tabs, hot score, full-text search |
| `discovery.py` | Suggestions, verified-store directory (opt-in only), store pages |
| `filters.py`, `limits.py` | Text rules (no phone numbers, no labels), posting limits |
| `moderation.py` | Content reports and content queue |
| `present.py` | Batch building of API responses |

### Other
| Path | Purpose |
|---|---|
| `app/core/config.py`, `crypto.py`, `errors.py`, `rate_limit.py`, `dev_services.py` | Settings, HMAC + AES-256-GCM with key ids, error codes, Redis rate limits, WSL autostart |
| `app/workers/main.py` | Worker functions and crons |
| `app/demo/` | Demo seed (personas, scenes) for the jury demo |
| `app/cli.py` | `create-admin` |

## 7. Development setup (Windows + WSL2)

```mermaid
flowchart LR
    subgraph WIN["Windows 11 - project on drive E:"]
        CODE["Code, uv, Claude Code"]
        APIP["uvicorn: FastAPI :8000"]
        WRK["arq worker<br/>(Chromium, CLIP, OCR)"]
        NEXT["Next.js :3000"]
    end
    subgraph WSL["WSL2 Ubuntu - Docker Engine (cap 2 GB)"]
        PGC[("postgres pgvector:pg18<br/>mem_limit 384 MB")]
        RDC[("redis:8-alpine<br/>mem_limit 128 MB")]
        SWC[("seaweedfs mini<br/>mem_limit 384 MB")]
    end
    APIP & WRK -->|127.0.0.1:5432| PGC
    APIP & WRK -->|127.0.0.1:6379| RDC
    APIP & WRK & NEXT -->|127.0.0.1:8333 S3| SWC
```

- Code, `uv`, the API, the worker and the web app run on Windows. Only the three services run in
  WSL2 Ubuntu with Docker Engine (no Docker Desktop, to save RAM). Windows reaches them on
  `127.0.0.1` through WSL port forwarding (not `localhost`: IPv6 stall).
- **Autostart:** anything that imports `app.db` (API, worker, tests, Alembic, CLI) starts the
  services when Postgres is not reachable (`app/core/dev_services.py`; Windows + `APP_ENV=dev`
  only; off with `TRUSTLINK_AUTOSTART=0`). Cold start about 30 s. A hidden watcher stops the
  services and shuts Ubuntu down after 30 min without connections.
- Manual scripts: `services-start.cmd`, `services-stop.cmd`, `services-status.cmd`
  (`scripts/services.ps1`).
- Memory: `.wslconfig` caps WSL at 2 GB (autoMemoryReclaim, sparse VHD); services use about
  200 MB. Running the backend and worker containers too (`--profile app`, 512 MB + 768 MB) needs
  a 3 GB cap.
- Async stack on Windows: asyncpg (psycopg async is not supported on the Proactor loop).
