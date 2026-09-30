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
