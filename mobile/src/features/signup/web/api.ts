// SYNCED FROM frontend/src/features/signup/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Store ownership calls used by the store ending (api map 6.1). The sign-up calls themselves
 * live in the shared API layer (`@/lib/api`: signupStart, signupVerifyPhone, signup,
 * nicknameAvailable).
 */
import { api, unwrap, type ApiClient } from "@/lib/api";
import type { components } from "@/lib/api/schema";

export type Challenge = components["schemas"]["ChallengeOut"];

/** `POST /stores/ownership/{id}/check` -> the challenge (status `checking` while the robot reads the page). */
export function checkStoreChallenge(id: string, client: ApiClient = api): Promise<Challenge> {
  return unwrap(
    client.POST("/api/v1/stores/ownership/{challenge_id}/check", {
      params: { path: { challenge_id: id } },
    }),
  );
}

/** `GET /stores/ownership/{id}`: the current status (`verified`, `failed`, `pending_review`...). */
export function getStoreChallenge(id: string, client: ApiClient = api): Promise<Challenge> {
  return unwrap(
    client.GET("/api/v1/stores/ownership/{challenge_id}", {
      params: { path: { challenge_id: id } },
    }),
  );
}

/**
 * `POST /stores/ownership/{id}/screenshot {evidence_id}` -> the challenge (`pending_review`): a
 * moderator reads the screenshot (api map 6.1). The evidence is a completed `profile_screenshot`
 * upload of the same user.
 *
 * Errors: `not_found`, `challenge_closed`, `challenge_expired` (start again), `evidence_invalid`
 * (not your completed profile_screenshot upload).
 */
export function submitStoreScreenshot(
  challengeId: string,
  evidenceId: string,
  client: ApiClient = api,
): Promise<Challenge> {
  return unwrap(
    client.POST("/api/v1/stores/ownership/{challenge_id}/screenshot", {
      params: { path: { challenge_id: challengeId } },
      body: { evidence_id: evidenceId },
    }),
  );
}

/** The order cap of a new store born here (settings `native_store_*`). */
export interface NativeStoreLimits {
  openOrdersMax: number;
  finishedOrdersToUnlock: number;
}

/**
 * `GET /reference/stores` (anyone): the store lists; the ending reads the order cap of a store
 * born here from its `limits`. `null` when the server does not give it.
 */
export async function getNativeStoreLimits(
  client: ApiClient = api,
): Promise<NativeStoreLimits | null> {
  const reference = await unwrap(client.GET("/api/v1/reference/stores"));
  const limits = reference.limits as Record<string, unknown>;
  const open = limits.native_open_orders_max;
  const finished = limits.native_finished_orders_to_unlock;
  return typeof open === "number" && typeof finished === "number"
    ? { openOrdersMax: open, finishedOrdersToUnlock: finished }
    : null;
}
