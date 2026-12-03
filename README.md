<div align="center">

# TrustLinkTN

### Verify before you pay. Verify before you ship.

**Evidence-backed reporting and trust verification for Tunisian online commerce.**

Connecting buyers, verified stores, and moderators through documented disputes, supporting evidence, and a right of reply.

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Web-Next.js_16-111827?logo=nextdotjs&logoColor=white)
![Expo](https://img.shields.io/badge/Mobile-Expo_57-000020?logo=expo&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?logo=postgresql&logoColor=white)
![Languages](https://img.shields.io/badge/Languages-FR_%C2%B7_AR_%C2%B7_EN-E11D48)

[Overview](#overview) · [Features](#features) · [Architecture](#architecture) · [Run locally](#run-locally) · [Documentation](#documentation)

</div>

---

## Overview

Online commerce in Tunisia often happens through Facebook, Instagram, TikTok, Tayara, and private conversations. Store profiles, order confirmations, delivery records, and supporting evidence can be scattered across different services.

TrustLinkTN brings those records into structured, evidence-backed dispute threads. Buyers can document problems with stores; verified stores can report buyer-side order and delivery issues through restricted workflows. The platform links identifiers, supports responses with proof, and presents evidence states and recorded outcomes.

This repository contains the API, website, mobile app, evidence-processing workers, local infrastructure, and tests for a final-year project demonstrated locally. It does not represent a publicly deployed service.

### Product principles

- **Evidence comes first.** Claims and thread entries require supporting proof.
- **Facts guide the record.** Public wording describes evidence, reports, responses, and outcomes rather than labeling people.
- **Both parties can respond.** Controlled threads support replies and rebuttals with their own evidence.
- **Access depends on context.** Public disputes use masked material; personal and buyer records have restricted access.
- **AI assists; moderators decide.** Automated analysis prepares evidence and can fast-track a case to final review. It does not assign outcomes or sanctions.
- **Payments stay outside the platform.** Marché orders use cash on delivery, with delivery handled by the store.

<details>
<summary><strong>Explore the interface preview</strong></summary>

The French landing-page design reference included in the repository:

![TrustLinkTN French landing-page design in dark mode](docs/design/screenshots/landing-desktop-dark.png)

See [the design directory](docs/design/) for additional desktop, mobile, language, and theme references.

</details>

## How it works

1. **Check a store or identifier.** Public store lookups and restricted phone lookups surface records appropriate to the viewer.
2. **Submit a report with proof.** Describe the transaction, attach evidence, and open a structured claim.
3. **Process the evidence.** Background jobs perform OCR, image analysis, similarity checks, and other configured checks.
4. **Review and respond.** Moderators review evidence and masking; the reported party can reply after identity and access checks.
5. **Follow the outcome.** Threads retain responses and recorded resolutions, while internal scoring uses the applicable reviewed evidence.

Public evidence states distinguish **Non vérifié**, **Revue finale**, and **Vérifié par un modérateur**. A claim awaiting final review carries no scoring weight. The numeric trust score stays internal; public views use evidence-state tiers.

## Features

| Area | Included capabilities |
| :--- | :--- |
| **Claims and disputes** | Evidence-backed reports, controlled thread rounds, immutable entries, outcomes, and appeals. |
| **Evidence processing** | Presigned uploads, private originals, redaction workflows, OCR, image hashing, embeddings, and video metadata support. |
| **Identity and lookup** | Cross-platform identifier linking, profile resolution, ownership verification, and restricted phone lookup. |
| **Store verification** | Ownership verification for external profiles and a separate path for stores created on TrustLinkTN. |
| **Moderation and administration** | Review queues, masking confirmation, staff accounts, audit logs, live settings, and job monitoring. |
| **AI assistance** | Internal classifiers, evidence helpers, provider routing, model training, and an operational watcher. External providers are optional. |
| **Marché and orders** | Verified-store products, cash-on-delivery orders, receipts, and conversations tied to products or orders. |
| **Communities** | Posts, comments, reactions, reporting, and moderation rules separate from trust scoring. |
| **Web and mobile** | French, Arabic with right-to-left layouts, and English; theme support; clients sharing the same API and product rules. |

### Current status and limits

The repository contains implemented API services, web and mobile feature modules, migrations, workers, and automated tests for a local final-year project. The feature table describes code present in this checkout. It is not a claim that every integration or device path has been verified in this documentation update.

External notification, profile-resolution, and optional AI integrations depend on provider configuration and availability. Physical-phone networking and native Expo features need device testing. Design references and older planning notes can be ahead of or behind the implementation; use the code, recent decisions, and test results to establish current behavior.

Next work should focus on repeatable end-to-end demo checks, provider failure cases, device coverage, and keeping the design/API documentation aligned with the implementation.

### Privacy and review boundaries

Evidence originals are restricted to authorized parties and staff. Public files use masked copies confirmed by moderators. Buyer reports, individual phone numbers, and delivery-agent records are not public directories.

Phone identifiers use normalized values, keyed HMAC lookup, and encrypted storage. Staff accounts are separate from ordinary user accounts. Community reactions do not change trust tiers, store facts, or ratings.

## Architecture

```mermaid
flowchart TD
    WEB[Next.js website] --> API[FastAPI /api/v1]
    MOBILE[Expo mobile app] --> API
    API --> PG[(PostgreSQL + pgvector)]
    API --> S3[(S3-compatible evidence storage)]
    API --> REDIS[(Redis)]
    PG --> OUTBOX[Transactional outbox]
    OUTBOX --> WORKER[arq background worker]
    WORKER --> REDIS
    WORKER --> PG
    WORKER --> S3
    WORKER --> ANALYSIS[OCR, image analysis, internal models]
    WORKER -. optional .-> EXTERNAL[External AI and notification providers]
```

The API handles authentication, permissions, claims, lookups, commerce, and moderation. A transactional outbox connects persisted events to background processing. Browser requests are proxied through Next.js so the website and API share one origin.

### Technology stack

| Layer | Technologies |
| :--- | :--- |
| Backend | Python 3.12, FastAPI, Pydantic, SQLAlchemy, Alembic |
| Website | Next.js 16, React 19, TypeScript, Tailwind CSS 4, next-intl |
| Mobile | Expo SDK 57, React Native, Expo Router |
| Data and jobs | PostgreSQL 18, pgvector, Redis 8, arq |
| Evidence storage | S3-compatible storage; SeaweedFS for local development |
| Analysis | RapidOCR, optional PaddleOCR, OpenCV, perceptual hashing, FastEmbed, scikit-learn |
| Quality checks | Ruff, pytest, Vitest, Jest, Playwright, GitHub Actions |
| Local tooling | Docker Compose, uv, pnpm |

```text
trustlinktn/
├── backend/             # API, services, workers, migrations, tests
├── frontend/            # Next.js website and browser tests
├── mobile/              # Expo application and mobile tests
├── docs/                # Product rules, architecture, design, reports
├── scripts/             # Local services and demo automation
├── perf/                # Performance tooling
├── .github/workflows/   # Continuous integration
├── .env.example         # Backend and infrastructure configuration
└── docker-compose.yml   # Local services and application profiles
```

## Run locally

### Requirements

- Docker Engine with Docker Compose.
- Python **3.12** and **uv** for host-based backend development.
- Node.js **24** and pnpm **12** for host-based web and mobile development.

The Windows demo tooling uses Docker Engine inside WSL2 Ubuntu. Linux users can start Compose services directly. The [development and operations guide](docs/development-guide.md) preserves the platform-specific setup instructions.

### Option A: Web stack in Docker

```bash
git clone https://github.com/Drekbutnumb/trustlinktn-source.git
cd trustlinktn-source
cp .env.example .env
```

Edit `.env` before starting. Replace placeholder secrets and configure the identifier HMAC key, encryption keys, database credentials, Redis password, storage credentials, and JWT secret. Required formats and key-generation instructions are in [`.env.example`](.env.example).

```bash
docker compose --profile full up -d --build
```

The `full` profile starts infrastructure, database migrations, API, worker, and website. Start the Expo mobile app separately.

| Service | Default local address |
| :--- | :--- |
| Website | http://127.0.0.1:3000 |
| API documentation | http://127.0.0.1:8000/docs |
| Health endpoint | http://127.0.0.1:8000/health |
| Storage administration | http://127.0.0.1:23646 |

### Option B: Host development

After configuring `.env`, start infrastructure from the repository root:

```bash
docker compose up -d
cd backend
uv sync
uv run alembic upgrade head
uv run playwright install chromium
uv run python -m app.services.embeddings
uv run fastapi dev app/main.py
```

The embedding command downloads the configured image model on first use. Chromium also needs its system libraries on Linux; see the development guide.

In another terminal, run the worker from `backend/`:

```bash
uv run arq app.workers.main.WorkerSettings
```

In a new terminal from the repository root, start the website:

```bash
cd frontend
pnpm install
cp .env.example .env.local
pnpm dev
```

Open **http://127.0.0.1:3000**, using `127.0.0.1` consistently for the development session. The default API origin is `http://127.0.0.1:8000`. French is served at `/`, Arabic at `/ar`, and English at `/en`.

### Mobile application

From the repository root:

```bash
cd mobile
pnpm install
pnpm start
```

For a physical phone, configure reachable API, website, and storage addresses. Android share intents and push notifications require the appropriate native build. The [mobile guide](mobile/README.md) covers networking, Expo Go limitations, and APK builds.

### Demo data

The project includes fictional personas, stores, disputes, and scenarios for local demonstrations. From `backend/`:

```bash
uv run python -m app.demo.seed --yes-wipe
```

**This command wipes the configured demo data before seeding. Use a disposable local database.** The seed prints accounts and scenario identifiers. See the [demo script](docs/demo-script.md) and [operations guide](docs/development-guide.md#demo-day) for rehearsals, snapshots, restores, and phone access.

## Development checks

Run commands from the indicated directory:

| Directory | Command | Purpose |
| :--- | :--- | :--- |
| `backend/` | `uv run ruff check .` | Python lint |
| `backend/` | `uv run ruff format --check .` | Python formatting |
| `backend/` | `uv run pytest` | Backend unit tests |
| `backend/` | `uv run pytest -m integration` | Database/API tests; services required |
| `frontend/` | `pnpm check` | Types, lint, and unit tests |
| `frontend/` | `pnpm build` | Website production build |
| `frontend/` | `pnpm budget` | Bundle budgets after building |
| `frontend/` | `pnpm e2e` | Browser scenarios against the demo backend |
| `mobile/` | `pnpm check` | Shared-resource checks, types, lint, and tests |

[GitHub Actions](.github/workflows/ci.yml) defines backend, web, and mobile checks. Browser end-to-end tests run on the scheduled or manually triggered workflow. Current results are available in the repository's Actions tab.

The documentation review on 3 December 2026 passed backend lint and the unit suite: 792 passed, 3 skipped, and 2920 integration cases deselected. Those results cover the backend unit checks only; web/mobile, database integration, and physical-device workflows were not rerun in that review.

## Documentation

| Guide | Contents |
| :--- | :--- |
| [Development and operations](docs/development-guide.md) | Preserved setup, staff accounts, provider configuration, demo tools, and operational commands. |
| [Project context](docs/project-context.md) | Scope, evidence rules, identity, and trust design. |
| [Product decisions](docs/decisions.md) | Rules and rationale; newer decisions take precedence over older planning notes. |
| [Web architecture](docs/frontend-architecture.md) | UI organization, localization, API client, and tests. |
| [Screens and API map](docs/frontend-api-map.md) | Connections between frontend flows and endpoints. |
| [Mobile application](mobile/README.md) | Device setup, networking, Expo, and native builds. |
| [Demo scenarios](docs/demo-script.md) | Demonstration walkthroughs. |
| [Design references](docs/design/) | Screens, screenshots, and the OpenAPI snapshot. |
| [Performance](docs/perf.md) | Performance tooling and measurements. |
| [OCR benchmark](docs/ocr-benchmark.md) | Evidence text-recognition evaluation. |
| [AI benchmark](docs/ai-benchmark.md) | AI evaluation notes. |

### Contributing

Read the product rules and recent decisions before changing reporting, permissions, scoring, or moderation behavior. Keep changes focused and describe their validation. Keep `.env`, private evidence, and real identifiers out of commits.

---

<div align="center">

**Built for Tunisian commerce. Grounded in evidence. Reviewed by people.**

</div>
