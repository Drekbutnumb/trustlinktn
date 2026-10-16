// SYNCED FROM frontend/src/lib/api/frame.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The app frame's calls (build map 2.1): the numbers of the left menu and the bell, and the bell's
 * list (api map 5.2). Signed-in only; each helper throws the `ApiError` of the shared client.
 *
 * - `getCounters()`: `GET /me/counters`, one call per page load for every badge;
 * - `listNotifications()`: `GET /me/notifications?limit=` (always with `limit`: without it the
 *   route answers the old array shape, api map 5.2), newest first, with `unread_count`;
 * - `markNotificationRead(id)`, `markAllNotificationsRead()`.
 */
import { api, unwrap } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type Counters = Schemas["CountersOut"];
export type AppNotification = Schemas["NotificationOut"];
export type NotificationPage = Schemas["NotificationPageOut"];

export interface FrameCallOptions {
  signal?: AbortSignal;
}

/** `GET /me/counters`: notifications, disputes to answer, orders to act on, store to-dos. */
export function getCounters(options: FrameCallOptions = {}): Promise<Counters> {
  return unwrap(api.GET("/api/v1/me/counters", { signal: options.signal }));
}

/** The bell's list: the newest `limit` notifications (1-100) and the unread count. */
export async function listNotifications(
  limit = 20,
  options: FrameCallOptions & { cursor?: string } = {},
): Promise<NotificationPage> {
  const page = await unwrap(
    api.GET("/api/v1/me/notifications", {
      params: { query: { limit, cursor: options.cursor } },
      signal: options.signal,
    }),
  );
  // With `limit` the route always answers the page shape; the union type is the old array form.
  if (Array.isArray(page)) {
    return { items: page, next_cursor: null, unread_count: page.filter((n) => !n.read).length };
  }
  return page;
}

/** `POST /me/notifications/{id}/read` (204). */
export async function markNotificationRead(
  id: string,
  options: FrameCallOptions = {},
): Promise<void> {
  await unwrap(
    api.POST("/api/v1/me/notifications/{notification_id}/read", {
      params: { path: { notification_id: id } },
      signal: options.signal,
    }),
  );
}

/** `POST /me/notifications/read-all` -> how many were marked. */
export async function markAllNotificationsRead(options: FrameCallOptions = {}): Promise<number> {
  const out = await unwrap(
    api.POST("/api/v1/me/notifications/read-all", { signal: options.signal }),
  );
  return out.marked;
}
