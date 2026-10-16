/**
 * The phone home's own lists and small pure rules (tested in `__tests__/data.test.ts`). The
 * website's lists (tabs, platforms, claim kinds, steps) come from `./web/data` (synced); here only
 * how they look on the phone (colour tokens instead of CSS variables) and the rules the phone adds.
 */
import type { IconName } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { dashboardHref, disputeHref, orderHref, ROUTES } from "@/lib/routes";
import type { ThemeColors } from "@/theme";

import type { TodoItem } from "./web/api";
import { groupByDay, type DayKey } from "./web/rules";
import type { CardStatus, FeedCard, PublicState } from "./web/types";

type Tone = keyof ThemeColors;

/** A card's edge: where the dispute stands (the website's `EDGE`, as theme tokens). */
export const EDGE_TONE: Record<CardStatus, Tone> = {
  awaiting: "muted",
  unanswered: "amber",
  disputed: "blue",
  resolved: "green",
  decided: "blue",
};

/** A public state's badge (the website's `STATE_LOOK`): icon, border token and style, text token. */
export const STATE_TONE: Record<
  PublicState,
  { icon: IconName; border: Tone; dashed: boolean; text: Tone }
> = {
  verified: { icon: "verify", border: "okLine", dashed: false, text: "green" },
  final_review: { icon: "sparkles", border: "warnText", dashed: false, text: "warnText" },
  unverified: { icon: "clock", border: "lineHi", dashed: true, text: "muted" },
};

/** The reading guide's three states and four edges (drawing `lgStates`), in its order. */
export const GUIDE_STATES: readonly PublicState[] = ["unverified", "final_review", "verified"];
export const GUIDE_EDGES = ["unanswered", "awaiting", "disputed", "resolved"] as const;

/** The reading guide's filter (state and edge) on the loaded cards. */
export interface FeedFilter {
  state: PublicState | null;
  status: CardStatus | null;
}

export const NO_FILTER: FeedFilter = { state: null, status: null };

/** The cards the filter keeps ("Contesté" also keeps a moderator's decision, as on the website). */
export function filterCards(cards: readonly FeedCard[], filter: FeedFilter): FeedCard[] {
  return cards.filter(
    (c) =>
      (!filter.state || c.state === filter.state) &&
      (!filter.status ||
        c.status === filter.status ||
        (filter.status === "disputed" && c.status === "decided")),
  );
}

/** One row of the feed's list: a day header (AUJOURD'HUI, HIER...) or a card. */
export type FeedRow =
  | { type: "day"; key: string; day: DayKey; count: number }
  | { type: "card"; key: string; card: FeedCard };

/** The feed's rows: the website's day groups, flattened for a FlatList. */
export function feedRows(cards: readonly FeedCard[], now: Date): FeedRow[] {
  // a sort that is not by time ("Pour vous") may meet the same day twice: the key counts groups
  return groupByDay(cards, (c) => c.at, now).flatMap((g, i) => [
    { type: "day" as const, key: `day-${i}-${g.key}`, day: g.key, count: g.items.length },
    ...g.items.map((card) => ({ type: "card" as const, key: card.caseNumber, card })),
  ]);
}

/** A masked copy's address: the API's own paths are relative, the phone needs the full origin. */
export function absoluteUrl(src: string): string {
  return /^https?:\/\//.test(src) ? src : `${apiOrigin()}${src.startsWith("/") ? "" : "/"}${src}`;
}

/** Where the masked copy of a proof is served (the website's feed passes the same path). */
export const proofPath = (caseNumber: string, n: number) =>
  `/api/v1/public/disputes/${encodeURIComponent(caseNumber)}/evidence/${n}`;

/* ---------------------------------------------------------------- À vous */

/** "À vous"'s categories (a verified store filters its list by them). */
export const TODO_CATEGORIES = ["all", "dispute", "orders", "store"] as const;
export type TodoCategory = (typeof TODO_CATEGORIES)[number];

/** Where a to-do leads (the page where it is done), as on the website. */
export function todoHref(item: Pick<TodoItem, "claim_id" | "order_id" | "kind">): string {
  if (item.claim_id) return disputeHref(item.claim_id);
  if (item.order_id) return orderHref(item.order_id);
  if (item.kind === "orders_to_ship") return dashboardHref("orders");
  if (item.kind === "rating_unanswered" || item.kind === "photo_elsewhere")
    return dashboardHref("products");
  return ROUTES.disputes;
}

/** Days and hours before a deadline, and how much of the time is left (0…1). */
export function clockOf(
  item: Pick<TodoItem, "deadline" | "started_at">,
  now: number,
): { d: number; h: number; rest: number } | null {
  if (!item.deadline) return null;
  const end = Date.parse(item.deadline);
  const ms = Math.max(0, end - now);
  const hours = Math.floor(ms / 3_600_000);
  const start = item.started_at ? Date.parse(item.started_at) : end - 10 * 86_400_000;
  const rest = end > start ? Math.min(1, ms / (end - start)) : 0;
  return { d: Math.floor(hours / 24), h: hours % 24, rest };
}

/* ---------------------------------------------------------------- the side parts */

/** "MES LITIGES": its four numbers (word key, API count), as drawn. */
export const MINE_TILES = [
  ["toAnswer", "to_answer"],
  ["open", "open"],
  ["finished", "finished"],
  ["drafts", "drafts"],
] as const;

/** The dot before what moved at a followed store (the dispute's edge colours). */
export const NEWS_TONE: Record<
  "dispute_new" | "dispute_answered" | "dispute_resolved" | "dispute_decided",
  Tone
> = {
  dispute_new: "amber",
  dispute_answered: "blue",
  dispute_resolved: "green",
  dispute_decided: "blue",
};

/** A bar's height in the week's chart (the website's 38 px scale, never below 2). */
export function barHeight(value: number, top: number, full = 38): number {
  return Math.max(2, Math.round((value / Math.max(1, top)) * full));
}
