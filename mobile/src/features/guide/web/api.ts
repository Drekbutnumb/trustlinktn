// SYNCED FROM frontend/src/features/guide/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The guide's two calls (docs/contracts/guide.md section 1), through the typed client:
 *
 * - `getGuide()`: `GET /me/guide`, where the account's guide stands, its track and whether the
 *   app opens it by itself now (`auto_open`, `open_reason`); writes nothing;
 * - `putGuide(action, chapter?, step?)`: `PUT /me/guide`, one move (`start`, `step`,
 *   `chapter_done`, `later`, `dismiss`, `finish`, `restart`); returns the new state.
 *   Errors: `422 invalid_input` (a key the server refuses).
 *
 * Plain module (no React, no browser API): the phone app can share it.
 */
import { api, unwrap, type components } from "@/lib/api";

import type { GuideAction } from "./data";

export type GuideServer = components["schemas"]["GuideOut"];

export function getGuide(signal?: AbortSignal): Promise<GuideServer> {
  return unwrap(api.GET("/api/v1/me/guide", { signal }));
}

export function putGuide(
  action: GuideAction,
  chapter?: string | null,
  step?: string | null,
): Promise<GuideServer> {
  return unwrap(
    api.PUT("/api/v1/me/guide", {
      body: { action, chapter: chapter ?? null, step: step ?? null },
    }),
  );
}
