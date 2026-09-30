# TrustLinkTN — web app

Next.js 16 (App Router) + React 19 + TypeScript strict + Tailwind 4, pnpm. Dark scanner page by default,
full light mode, French `/`, Arabic `/ar` (right-to-left), English `/en`.

Read first:

- **`docs/frontend-architecture.md`** (repo root `docs/`): folder map, tokens and theming, motion,
  languages, the API client, features and the data-array pattern, how to add a page / language / tier,
  testing, running, conventions, open routes.
- Design spec: `docs/design/landing-desktop.dc.html` + `landing-mobile.dc.html` (the approved drawing;
  build from it, never reinterpret it). Decisions: `docs/decisions.md`, "Frontend design".
- Screens → endpoints and API conventions: `docs/frontend-api-map.md`. The typed client:
  `src/lib/api/README.md`.

## Requirements

Node LTS (24 on the first PC) and pnpm 12: `winget install OpenJS.NodeJS.LTS`, then
`npm install -g pnpm`. The backend (Python, `uv`) and its services are described in the root `README.md`
and `docs/dev-setup.md`.

## Run

Backend first (from the repo root; Postgres, Redis and storage start by themselves, cold start ≈ 30 s):

```bash
cd backend
uv run python -m app.demo.seed --yes-wipe --admin-phone "YOUR NUMBER"   # demo data, once (wipes the DB)
uv run fastapi dev app/main.py                                          # API on 127.0.0.1:8000
uv run arq app.workers.main.WorkerSettings                              # background jobs (2nd terminal)
```

Then the web app:

```bash
cd frontend
pnpm install
cp .env.example .env.local     # optional: API_ORIGIN, defaults to http://127.0.0.1:8000
pnpm dev                       # http://127.0.0.1:3000 (use 127.0.0.1, not localhost)
```

- `/api/v1/*` and `/health*` are proxied to the backend by `next.config.ts`, so the app and the API share
  one origin: no CORS, and the `SameSite=Strict` refresh cookie works. `localhost` would break it (and
  stalls on Windows).
- From the Claude desktop app, use the browser pane: `.claude/launch.json` (repo root) defines `backend`
  (port 8000), `web` (port 3000) and `web-3100` (a second dev server for smoke tests).
- Phone on the same Wi-Fi: `pnpm dev -H 0.0.0.0` and `PUBLIC_BASE_URL=http://<laptop LAN IP>:3000` in the
  backend `.env` (details in `docs/demo-script.md`, "Before the demo").
- Health: http://127.0.0.1:8000/health (200 when every service answers, 503 while starting).

Demo accounts and scenarios: root `README.md` ("Demo data") and `docs/demo-script.md`. Sign in without
an SMS: `POST /api/v1/dev/login-as {"key": "chic_owner"}` (dev only); OTP codes print in the backend
terminal (`[DEV SMS]`).

## Scripts

| Command                                  | What                                                                                          |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js                                                                                       |
| `pnpm typecheck`                         | `tsc --noEmit`                                                                                |
| `pnpm lint` / `pnpm lint --fix`          | ESLint (architecture rules included; `--fix` sorts imports)                                   |
| `pnpm format`                            | Prettier (with Tailwind class sorting)                                                        |
| `pnpm test` / `pnpm test:watch`          | Vitest (logic, hooks, components, token contrast)                                             |
| `pnpm e2e`                               | Playwright against the real backend (`e2e/`; skipped with a message when the backend is down) |
| `pnpm gen:api`                           | Regenerate `src/lib/api/schema.d.ts` from `docs/design/openapi.json`                          |
| `pnpm check`                             | typecheck + lint + unit tests: must pass before a commit                                      |

## Where things are

```
messages/{fr,ar,en}.json   every user-facing string (French is the source, keys typed from fr.json)
e2e/                       Playwright flows + fixtures (backend check, demo inputs, landing page object)
src/app/[locale]/          the root layout and the pages (English route names)
src/i18n/                  routing, messages loading, Link / useRouter / usePathname, the language pill
src/styles/                tokens.css (every colour / radius / shadow / motion token, dark + light), fonts
src/components/            ui (primitives), brand (logo, flag, scan parts), motion (Reveal, Spotlight...), theme
src/lib/api, src/lib/auth  the typed API client, errors, session (token in memory), hooks
src/features/<name>/       one folder per screen: components, hooks, api.ts, data.ts, tests, index.ts
```

## Rules in one breath

Facts, never labels. Evidence never on a public page. Every colour from `src/styles/tokens.css` (ESLint
blocks hex and `rgb()` in components). Every string in `messages/*.json`. Links through
`@/i18n/navigation`, the backend through `@/lib/api`, Lenis through `SmoothScroll`. Features are black
boxes (`@/features/<name>` only). Lookup inputs in POST bodies, never in URLs. `prefers-reduced-motion`
always respected. No new npm packages without a decision.

## Troubleshooting

| Problem                                                     | Fix                                                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in works but the session is gone after a reload        | You opened `localhost:3000`. Use `http://127.0.0.1:3000` (refresh cookie is `SameSite=Strict`).                                                         |
| Blank client-rendered page or no HMR                        | `allowedDevOrigins: ["127.0.0.1"]` must stay in `next.config.ts`.                                                                                       |
| `pnpm typecheck` complains about `.next/types/validator.ts` | Stale dev cache from an older scaffold: delete `frontend/.next` and run again.                                                                          |
| `t("some.key")` is a type error                             | The key is missing from `messages/fr.json` (the typed source). Add it there first, then `ar` / `en`.                                                    |
| ESLint: "Colours come from src/styles/tokens.css"           | Use a token utility (`bg-panel`, `text-muted`, `text-red-text`...) or `var(--token)`; red tints with `color-mix(in srgb, var(--red) 18%, transparent)`. |
| ESLint: "Import only a feature's public entry"              | Import `@/features/<name>` (its `index.ts`), or move the shared piece down to `src/components` / `src/lib`.                                             |
| `bg-red-500`, `shadow-xl`, `rounded-2xl` do nothing         | Tailwind's defaults are removed on purpose; only token utilities exist (`docs/frontend-architecture.md`, section 4).                                    |
| e2e says "Backend is down"                                  | Start it (`cd backend && uv run fastapi dev app/main.py`) and seed it; the fixture pings `GET /health`.                                                 |
