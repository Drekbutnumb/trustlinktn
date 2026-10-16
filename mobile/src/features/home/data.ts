/**
 * The phone home's own lists and small pure rules (tested in `__tests__/data.test.ts`). The
 * website's lists (tabs, platforms, claim kinds, steps) come from `./web/data` (synced); here only
 * how they look on the phone (colour tokens instead of CSS variables) and the rules the phone adds.
 */
import type { IconName } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { dashboardHref, disputeHref, orderHref, ROUTES } from "@/lib/routes";
import type { ThemeColors } from "@/theme";

import type { Deadlines, StoreNews, TodoItem } from "./web/api";
import { HOME_TOUR, WELCOME_STEPS } from "./web/litiges-data";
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

/** The dot before what moved at a followed store (the website's `NEWS_DOT`, as theme tokens). */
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

/** A bar's height in the week's chart (the website's 38 px scale, never below 2). */
export function barHeight(value: number, top: number, full = 38): number {
  return Math.max(2, Math.round((value / Math.max(1, top)) * full));
}

/* ---------------------------------------------------------------- VOS ÉCHÉANCES */

export type DeadlineItem = Deadlines["days"][number]["items"][number];

/**
 * The line under an agenda item (the website's `subOf`): a dispute's « title »; an order's first
 * item, its number and, for the buyer (or the parcels to hand over), the store.
 */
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

/* ---------------------------------------------------------------- BIENVENUE and the tour */

/** The parts of the phone's home a tour step or a welcome tile points at (measured on screen). */
export type HomePart = "hub" | "agenda" | "news" | "feed";

/**
 * The home tour on the phone: the website's steps (`HOME_TOUR`), each on the part of the phone's
 * one column that holds it ("Lire un litige" and "Réclamation" sit in the feed's head).
 */
export const TOUR_PART: Record<(typeof HOME_TOUR)[number]["key"], HomePart> = {
  hub: "hub",
  feed: "feed",
  states: "feed",
  agenda: "agenda",
  claim: "feed",
};

/** The tour's steps whose part is on screen, in the website's order (others are skipped). */
export function tourSteps(shown: ReadonlySet<HomePart>): (typeof HOME_TOUR)[number]["key"][] {
  return HOME_TOUR.map((s) => s.key).filter((k) => shown.has(TOUR_PART[k]));
}

/** Where a welcome tile goes on the phone: a part of this screen, or a screen. */
export type WelcomeTarget = { kind: "part"; part: HomePart } | { kind: "screen"; href: string };

/** The welcome tiles' links (`WELCOME_STEPS`) read on the phone: "#side-news" is a part here. */
export function welcomeTarget(href: string): WelcomeTarget {
  if (href === "#side-news") return { kind: "part", part: "news" };
  return { kind: "screen", href: communitiesTarget(href) ?? href };
}

/** The welcome tiles of an account: a store's (verify, first order) or a buyer's. */
export function welcomeSteps(accountType: string | null | undefined) {
  return WELCOME_STEPS[accountType === "store" ? "store" : "buyer"];
}

/* ---------------------------------------------------------------- links into the home */

/** The words a link to the communities view carries on (the website's home reads the same). */
const COMMUNITY_PARAMS = ["community", "subject", "compose", "share_dispute", "share"] as const;

/**
 * A link to the website's home that opens its Communautés view (`/home?feed=community`, or one of
 * the composer's openers `?compose=`, `?share_dispute=`, `&community=<slug>`): on the phone it is
 * the Communautés tab, with the same words. Null for the Litiges view.
 */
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

/** "Dans une communauté" on a card: the Communautés tab's composer, with this dispute. */
export function shareDisputeHref(caseNumber: string): string {
  return `${ROUTES.communities}?share_dispute=${encodeURIComponent(caseNumber)}`;
}
