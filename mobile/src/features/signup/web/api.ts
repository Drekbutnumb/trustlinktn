import { api, unwrap, type ApiClient } from "@/lib/api";
import type { components } from "@/lib/api/schema";

export type Challenge = components["schemas"]["ChallengeOut"];

export function checkStoreChallenge(id: string, client: ApiClient = api): Promise<Challenge> {
  return unwrap(
    client.POST("/api/v1/stores/ownership/{challenge_id}/check", {
      params: { path: { challenge_id: id } },
    }),
  );
}

export function getStoreChallenge(id: string, client: ApiClient = api): Promise<Challenge> {
  return unwrap(
    client.GET("/api/v1/stores/ownership/{challenge_id}", {
      params: { path: { challenge_id: id } },
    }),
  );
}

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

export interface NativeStoreLimits {
  openOrdersMax: number;
  finishedOrdersToUnlock: number;
}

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

export type StoreReceipt = components["schemas"]["StoreReceiptOut"];

export function getStoreReceipt(id: string, client: ApiClient = api): Promise<StoreReceipt> {
  return unwrap(
    client.GET("/api/v1/stores/ownership/{challenge_id}/receipt", {
      params: { path: { challenge_id: id } },
    }),
  );
}

export function withdrawStoreChallenge(id: string, client: ApiClient = api): Promise<Challenge> {
  return unwrap(
    client.POST("/api/v1/stores/ownership/{challenge_id}/withdraw", {
      params: { path: { challenge_id: id } },
    }),
  );
}
