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

export const NOTIFICATIONS_PAGE = 30;

export type NotificationRow =
  | { type: "day"; key: string; day: string; group: DayGroup; at: Date }
  | {
      type: "item";
      key: string;
      item: NotificationView;
      group: DayGroup;
      first: boolean;
      last: boolean;
    };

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

export function markRead(
  items: readonly NotificationView[],
  ids: "all" | readonly string[],
): NotificationView[] {
  return items.map((n) => (ids === "all" || ids.includes(n.id) ? { ...n, read: true } : n));
}

export function unreadOf(items: readonly NotificationView[], counter?: number | null): number {
  return counter ?? items.filter((n) => !n.read).length;
}

export function todayAgo(
  at: Date,
  now: Date,
): { key: "now" } | { key: "minutes" | "hours"; values: { n: number } } {
  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 1) return { key: "now" };
  if (minutes < 60) return { key: "minutes", values: { n: minutes } };
  return { key: "hours", values: { n: Math.floor(minutes / 60) } };
}
