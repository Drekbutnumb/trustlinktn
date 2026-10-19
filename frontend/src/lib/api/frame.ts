import { api, unwrap } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type Counters = Schemas["CountersOut"];
export type AppNotification = Schemas["NotificationOut"];
export type NotificationPage = Schemas["NotificationPageOut"];

export interface FrameCallOptions {
  signal?: AbortSignal;
}

export function getCounters(options: FrameCallOptions = {}): Promise<Counters> {
  return unwrap(api.GET("/api/v1/me/counters", { signal: options.signal }));
}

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
  if (Array.isArray(page)) {
    return { items: page, next_cursor: null, unread_count: page.filter((n) => !n.read).length };
  }
  return page;
}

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

export async function markAllNotificationsRead(options: FrameCallOptions = {}): Promise<number> {
  const out = await unwrap(
    api.POST("/api/v1/me/notifications/read-all", { signal: options.signal }),
  );
  return out.marked;
}
