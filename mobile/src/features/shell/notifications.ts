/**
 * The full list of notifications on the phone (`/notifications`, the website's
 * shell/NotificationsScreen). How each kind is worded and where it leads are the website's own
 * rules (`./web/notifications.ts`, synced: one table of kinds, the page by kind then by the ids a
 * payload carries, the Tunisian days); here only how the phone's list lays them out. Tested in
 * `__tests__/notifications.test.ts`.
 */
import {
  dayGroup,
  groupByDate,
  KINDS,
  notificationHref,
  viewOf,
  type DayGroup,
  type NotificationKey,
  type NotificationView,
} from "./web/notifications";

export {
  dayGroup,
  KINDS as NOTIFICATION_KINDS,
  notificationHref,
  viewOf,
  type DayGroup,
  type NotificationKey,
  type NotificationView,
};

/** One page of the list (the API answers 1-100 per page, newest first; the website's 30). */
export const NOTIFICATIONS_PAGE = 30;

/**
 * One row of the phone's list: a Tunisian day's header (today and yesterday by name, older days
 * by their date), or a notification of that day.
 */
export type NotificationRow =
  | { type: "day"; key: string; day: string; group: DayGroup; at: Date }
  | {
      type: "item";
      key: string;
      item: NotificationView;
      group: DayGroup;
      /** The first and the last of its day (the day's box is drawn around them). */
      first: boolean;
      last: boolean;
    };

/**
 * The list's rows, newest first: each Tunisian day's header before its notifications, in the
 * order the API sends them (the website's full page, `groupByDate`, flattened for a FlatList).
 */
export function notificationRows(items: NotificationView[], now: Date): NotificationRow[] {
  return groupByDate(items, now).flatMap((g) => [
    {
      type: "day" as const,
      key: `d-${g.day}`,
      day: g.day,
      group: g.group,
      at: g.items[0]!.createdAt,
    },
    ...g.items.map((item, i) => ({
      type: "item" as const,
      key: item.id,
      item,
      group: g.group,
      first: i === 0,
      last: i === g.items.length - 1,
    })),
  ]);
}

/** Mark ids as read in a list (after "Tout marquer comme lu" or one tap). */
export function markRead(
  items: readonly NotificationView[],
  ids: "all" | readonly string[],
): NotificationView[] {
  return items.map((n) => (ids === "all" || ids.includes(n.id) ? { ...n, read: true } : n));
}

/** How many of the list are unread (the counters' number wins when it is known). */
export function unreadOf(items: readonly NotificationView[], counter?: number | null): number {
  return counter ?? items.filter((n) => !n.read).length;
}

/**
 * "il y a 12 min" for today's rows on a phone without relative time formatting (the feed's words
 * `home.card.ago`): just now, minutes, then hours.
 */
export function todayAgo(
  at: Date,
  now: Date,
): { key: "now" } | { key: "minutes" | "hours"; values: { n: number } } {
  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 1) return { key: "now" };
  if (minutes < 60) return { key: "minutes", values: { n: minutes } };
  return { key: "hours", values: { n: Math.floor(minutes / 60) } };
}
