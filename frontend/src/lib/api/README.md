# `src/lib/api` — the typed API client

Everything the web app says to the backend goes through this folder. Screens never call
`fetch` themselves and never import `openapi-fetch`: they import a helper (`lookupStore`,
`requestOtp`, ...) or a hook (`useReference`, `useMe`).

Source of truth: `docs/design/openapi.json` -> `pnpm gen:api` -> `schema.d.ts` (generated,
never edited). Which screen uses which call, and the product rules around it:
`docs/frontend-api-map.md` (the section number is quoted in every helper's doc comment).

## Files

| File                      | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client.ts`               | `api` (the openapi-fetch client + session middleware), `serverApi()`, `unwrap()`, `unwrapOptional()`                                                                                                                                                                                                                                                                                                                                                                 |
| `errors.ts`               | `ApiError`, `ApiErrorCode`, `isApiError`, `parseErrorEnvelope`, `toApiError`                                                                                                                                                                                                                                                                                                                                                                                         |
| `refresh.ts`              | `refreshSession()`: single-flight `POST /auth/refresh` with the cookie                                                                                                                                                                                                                                                                                                                                                                                               |
| `lookup.ts`               | `lookupStore`, `lookupPhone`, `Tier`, `StoreLookup`, `PhoneLookup` (api map 3.1, 5.8, 6.5)                                                                                                                                                                                                                                                                                                                                                                           |
| `reference.ts`            | `getReference`, `getCommunityReference` (2.6, 3.7; 404 = module off)                                                                                                                                                                                                                                                                                                                                                                                                 |
| `auth.ts`                 | `requestOtp`, `verifyOtp`, `signInWithOtp`, `getMe`, `updateMe`, `restoreSession`, `refresh`, `logout` (2.1)                                                                                                                                                                                                                                                                                                                                                         |
| `assistant.ts`            | `assistantAsk`, `assistantFeedback`, `assistantConversation`, `assistantHelpTopics`, `pageRoute` (strips the prefix of every locale of `src/i18n/routing.ts`), `assistantLanguage(locale)` (the locale when the API's `AssistantIn.language` lists it, else `null` = the backend picks) (11.1)                                                                                                                                                                       |
| `health.ts`               | `checkHealth`, `checkLiveness` (section 1)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `uploads.ts`              | `uploadEvidence(file, {kind, onProgress, signal})` (ticket -> PUT to storage, no Authorization -> complete, one PUT retry on `upload_missing`), `uploadEvidenceFiles` (parallel pool), the single steps `createEvidenceUpload` / `putUploadBytes` / `completeEvidenceUpload`, `checkEvidenceFile` + `fileMime` + `evidenceLimitBytes` (client pre-checks against `reference.limits`), `EVIDENCE_ACCEPT`, `UPLOAD_ERROR_CODES` (2.4); import from `@/lib/api/uploads` |
| `hooks.ts`, `resource.ts` | `useReference`, `useCommunityReference`, `useMe`; the small once-per-session cache                                                                                                                                                                                                                                                                                                                                                                                   |
| `index.ts`                | public exports                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `schema.d.ts`             | generated types (`paths`, `components`, `operations`)                                                                                                                                                                                                                                                                                                                                                                                                                |

The session itself (access token + user, in memory) lives in `src/lib/auth`: `session.ts`
(the plain store, `authStore`, no React: what the client imports), `store.ts` (`AuthContext`,
`useAuth()`), `provider.tsx` (`AuthProvider`, restores the session on mount when the browser holds the session
marker), `hint.ts` (that marker: a non-secret localStorage flag, so an anonymous visitor sends no
`POST /auth/refresh`), `device.ts` (`getDeviceKey()`). Server code imports the barrel `@/lib/api`, the area files
(`@/lib/api/lookup`, ...) or `@/lib/api/client`; it never calls what `hooks.ts` exports.

## How a call works

1. `next.config.ts` rewrites `/api/v1/*` and `/health*` to the backend (`API_ORIGIN`, default
   `http://127.0.0.1:8000`). The browser stays on one origin: no CORS, and the `tl_refresh`
   cookie (`SameSite=Strict`, `path=/api/v1/auth`) is sent automatically.
2. The schema paths already include `/api/v1`, so the client's base URL is the API _origin_:
   `""` in the browser, `API_ORIGIN` on the server.
3. The middleware adds `X-Client-Type: web`, `Authorization: Bearer <token>` when the store
   holds one, and `credentials: "include"`.
4. On `401 unauthorized | token_expired | auth_required` it refreshes once (single-flight, shared
   by concurrent calls and, through a BroadcastChannel, by the other tabs), retries the request
   once with the new token, or marks the store signed out and returns the 401.
5. `unwrap()` gives you `data` or throws an `ApiError` built from the envelope
   `{error: {code, message, ...}}`. Branch on `error.code`, never on the status.

```ts
import { isApiError, lookupStore } from "@/lib/api";

try {
  const facts = await lookupStore(url);
  facts.claims_by_buyers.tier; // "no_reports" | "under_review" | ... (never a verdict)
} catch (e) {
  if (isApiError(e) && e.is("auth_required")) showSignInGate();
  else if (isApiError(e) && e.isRateLimited) disableFor(e.retryAfterSeconds ?? 60);
  else if (isApiError(e) && e.is("invalid_identifier"))
    showFieldError(t("scanner.errors.invalid_identifier"));
  else throw e;
}
```

`ApiError` fields: `status`, `code`, `message` (English, logs only), `details` (every extra key:
`fields`, `retry_after_seconds`, `suggest`, `spans`, `until`...), `fields` + `fieldErrors()` for
422 `invalid_input`, `retryAfterSeconds`, and the flags `isAuthError`, `isRateLimited`,
`isNetworkError` (the API was not reached), `isModuleOff` (404).

Backend down is `network_error` in two shapes: fetch itself failed (status 0), or the Next rewrite
answered for it with a plain `500 Internal Server Error` (status 500). The API always sends the
envelope, its own 500 included (`internal_error`), so a 5xx **without** the envelope is mapped to
`network_error`. To tell "down" from "services starting" (about 30 s after a cold start), call
`checkHealth()`: `unreachable` or `starting` (`/health` answers 503 with the report). The scan console
does it after a server-side failure (`src/features/console/api.ts`, `refineScanError`).

## Adding a call

1. Make sure the route is in `docs/design/openapi.json`; if the backend changed, run
   `pnpm gen:api` (never edit `schema.d.ts`).
2. Pick the area file (`lookup.ts`, `auth.ts`, ...) or create `src/lib/api/<area>.ts`.
3. Write a small function that names the operation, quotes the api-map section, wraps the
   client call in `unwrap()` and exports the response type from `components["schemas"]`:

   ```ts
   import { api, unwrap } from "./client";
   import type { components } from "./schema";

   export type PublicOrder = components["schemas"]["PublicOrderOut"];

   /** `GET /public/orders/{token}` (api map 3.6): the order behind a WhatsApp link. */
   export function getPublicOrder(token: string, options: { signal?: AbortSignal } = {}) {
     return unwrap(
       api.GET("/api/v1/public/orders/{token}", {
         params: { path: { token } },
         signal: options.signal,
       }),
     );
   }
   ```

   The path string and the `params` / `body` shapes are type-checked against the schema; a
   typo fails `pnpm typecheck`.

4. A route that may be switched off (`/community/*`, `/ai/*`): use `unwrapOptional()` (404
   -> `null`) or let the feature check `error.isModuleOff`. A link to the communities is
   shown only when `useCommunityReference().module === "on"` (`unknown` = no answer yet,
   `off` = 404).
5. Export it from `index.ts`, list the error codes the screen must handle in the doc comment
   (copy them from the api map), and add a Vitest test with a mocked `fetch` next to the
   others in `__tests__/` (see `client.test.ts` for the `createApiClient({ fetch })` pattern).
6. Lookups and anything with a phone number: input in the POST body only; never in a URL,
   query string, page title, analytics call or localStorage. Show the API's masked `display`.

## Server components

```ts
import { headers } from "next/headers";
import { serverApi, unwrap } from "@/lib/api";

const client = serverApi({ cookie: (await headers()).get("cookie") });
const reference = await unwrap(client.GET("/api/v1/reference"));
```

`serverApi()` targets `API_ORIGIN` directly, forwards the caller's cookies / a token and never
refreshes (no cookie jar on the server). The default `api` also works in server code for public
routes.

The barrel `@/lib/api` stays importable from server code because every React hook of this
folder lives in `hooks.ts`, its only `"use client"` file (`useResource` included; `resource.ts`
is plain: `createResource` only). A server component can import the barrel but never calls the
exports of `hooks.ts`. A new hook goes in `hooks.ts` (or its own `"use client"` file), never in
a plain module: `__tests__/server-safe.test.ts` walks the barrel's imports and fails otherwise.

## Tests

`pnpm test` runs Vitest. The client tests inject a fake `fetch` through
`createApiClient({ fetch, store, baseUrl: "http://api.test" })`; the store tests use
`createAuthStore({ channel: false })` so nothing leaks between tests.
