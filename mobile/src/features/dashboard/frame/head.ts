/**
 * The store chip and the numbers on the tabs (`GET /me/store/tab-counts`, as the website's frame):
 * one call shared by every "Ma boutique" screen, fresh for 10 seconds, asked again on pull to refresh
 * and after an action that changes a number (`refreshDashboardCounts()`), forgotten when another
 * account signs in.
 */
import { useEffect, useSyncExternalStore } from "react";

import { api, createResource, unwrap, type components } from "@/lib/api";

export type DashHead = components["schemas"]["StoreTabCountsOut"];

const FRESH_MS = 10_000;
let loadedAt = 0;
let owner: string | null = null;

const headResource = createResource<DashHead>(() =>
  unwrap(api.GET("/api/v1/me/store/tab-counts")).then((head) => {
    loadedAt = Date.now();
    return head;
  }),
);

/** Ask the numbers again (after confirming an order, answering a review...). */
export function refreshDashboardCounts(): Promise<DashHead | null> {
  return headResource.reload().catch(() => null);
}

/** The head of the signed-in store (`ownerId` = the account's id), loaded when `enabled`. */
export function useDashHead(enabled: boolean, ownerId: string | null): DashHead | null {
  const state = useSyncExternalStore(
    headResource.subscribe,
    headResource.getSnapshot,
    headResource.getServerSnapshot,
  );
  useEffect(() => {
    if (!enabled) return;
    if (owner !== ownerId) {
      owner = ownerId;
      loadedAt = 0;
      headResource.reset();
    }
    if (Date.now() - loadedAt > FRESH_MS) headResource.reload().catch(() => undefined);
  }, [enabled, ownerId]);
  return enabled && owner === ownerId ? state.data : null;
}
