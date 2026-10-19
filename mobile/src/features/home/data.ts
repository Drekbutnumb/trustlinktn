import type { IconName } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { dashboardHref, disputeHref, orderHref, ROUTES } from "@/lib/routes";
import type { ThemeColors } from "@/theme";

import type { Deadlines, StoreNews, TodoItem } from "./web/api";
import { groupByDay, type DayKey } from "./web/rules";
import type { CardStatus, FeedCard, PublicState } from "./web/types";

type Tone = keyof ThemeColors;

export const EDGE_TONE: Record<CardStatus, Tone> = {
  awaiting: "muted",
  unanswered: "amber",
  disputed: "blue",
  resolved: "green",
  decided: "blue",
};

export const STATE_TONE: Record<
  PublicState,
  { icon: IconName; border: Tone; dashed: boolean; text: Tone }
> = {
  verified: { icon: "verify", border: "okLine", dashed: false, text: "green" },
  final_review: { icon: "sparkles", border: "warnText", dashed: false, text: "warnText" },
  unverified: { icon: "clock", border: "lineHi", dashed: true, text: "muted" },
};

export const GUIDE_STATES: readonly PublicState[] = ["unverified", "final_review", "verified"];
export const GUIDE_EDGES = ["unanswered", "awaiting", "disputed", "resolved"] as const;

export interface FeedFilter {
  state: PublicState | null;
  status: CardStatus | null;
}

export const NO_FILTER: FeedFilter = { state: null, status: null };

export function filterCards(cards: readonly FeedCard[], filter: FeedFilter): FeedCard[] {
  return cards.filter(
    (c) =>
      (!filter.state || c.state === filter.state) &&
      (!filter.status ||
        c.status === filter.status ||
        (filter.status === "disputed" && c.status === "decided")),
  );
}

export type FeedRow =
  | { type: "day"; key: string; day: DayKey; count: number }
  | { type: "card"; key: string; card: FeedCard };

export function feedRows(cards: readonly FeedCard[], now: Date): FeedRow[] {
  return groupByDay(cards, (c) => c.at, now).flatMap((g, i) => [
    { type: "day" as const, key: `day-${i}-${g.key}`, day: g.key, count: g.items.length },
    ...g.items.map((card) => ({ type: "card" as const, key: card.caseNumber, card })),
  ]);
}

export function absoluteUrl(src: string): string {
  return /^https?:\/\//.test(src) ? src : `${apiOrigin()}${src.startsWith("/") ? "" : "/"}${src}`;
}

export const proofPath = (caseNumber: string, n: number) =>
  `/api/v1/public/disputes/${encodeURIComponent(caseNumber)}/evidence/${n}`;

export const TODO_CATEGORIES = ["all", "dispute", "orders", "store"] as const;
export type TodoCategory = (typeof TODO_CATEGORIES)[number];

export function todoHref(item: Pick<TodoItem, "claim_id" | "order_id" | "kind">): string {
  if (item.claim_id) return disputeHref(item.claim_id);
  if (item.order_id) return orderHref(item.order_id);
  if (item.kind === "orders_to_ship") return dashboardHref("orders");
  if (item.kind === "rating_unanswered" || item.kind === "photo_elsewhere")
    return dashboardHref("products");
  return ROUTES.disputes;
}

export function infoLead(info: { kind: string; case_number?: string | null }): string | null {
  return info.kind === "order_received" ? null : (info.case_number ?? null);
}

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

export const MINE_TILES = [
  ["toAnswer", "to_answer"],
  ["open", "open"],
  ["finished", "finished"],
  ["drafts", "drafts"],
] as const;

export const NEWS_TONE: Record<StoreNews["items"][number]["kind"], Tone> = {
  dispute_new: "amber",
  dispute_answered: "blue",
  dispute_resolved: "green",
  dispute_decided: "blue",
  product_new: "stepReview",
  product_price: "stepReview",
  product_back: "stepReview",
  order_milestone: "stepReview",
};

export function barHeight(value: number, top: number, full = 38): number {
  return Math.max(2, Math.round((value / Math.max(1, top)) * full));
}

export type DeadlineItem = Deadlines["days"][number]["items"][number];

export function agendaSub(
  it: Pick<DeadlineItem, "claim_id" | "title" | "order_reference" | "side" | "kind" | "store">,
): string | null {
  if (it.claim_id) return it.title ? `« ${it.title} »` : null;
  const parts = [
    it.title,
    it.order_reference ? `#${it.order_reference}` : null,
    it.side === "buyer" || it.kind === "orders_to_hand_over" ? it.store?.name : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export type HomePart = "feed";

const COMMUNITY_PARAMS = ["community", "subject", "compose", "share_dispute", "share"] as const;

export function communitiesTarget(
  href: string | { pathname?: string; params: Record<string, string | string[] | undefined> },
): string | null {
  let path: string;
  let query: URLSearchParams;
  if (typeof href === "string") {
    const at = href.indexOf("?");
    path = at < 0 ? href : href.slice(0, at);
    query = new URLSearchParams(at < 0 ? "" : href.slice(at + 1));
  } else {
    path = href.pathname ?? ROUTES.home;
    query = new URLSearchParams();
    for (const [k, v] of Object.entries(href.params)) {
      const one = Array.isArray(v) ? v[0] : v;
      if (typeof one === "string") query.set(k, one);
    }
  }
  if (path !== ROUTES.home && path !== "/(tabs)/home") return null;
  const opens =
    query.get("feed") === "community" ||
    query.has("compose") ||
    query.has("share_dispute") ||
    query.has("community");
  if (!opens) return null;
  const out = new URLSearchParams();
  for (const k of COMMUNITY_PARAMS) {
    const v = query.get(k);
    if (v) out.set(k, v);
  }
  const rest = out.toString();
  return rest ? `${ROUTES.communities}?${rest}` : ROUTES.communities;
}

export function shareDisputeHref(caseNumber: string): string {
  return `${ROUTES.communities}?share_dispute=${encodeURIComponent(caseNumber)}`;
}
