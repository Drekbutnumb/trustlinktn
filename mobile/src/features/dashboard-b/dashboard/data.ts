// SYNCED FROM frontend/src/features/dashboard-b/../dashboard/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * "Ma boutique" lists as data (drawing dashboard-desktop): the task kinds of "Aujourd'hui" (icon,
 * colour, where the action is done), the time ruler's groups, the tiles. Adding a kind = one entry
 * here + its words in messages/dashboard.json.
 */
import type { IconName } from "@/components/ui";

import type { TaskKind } from "./api";

export const TASK_LOOK: Record<TaskKind, { icon: IconName; color: string }> = {
  order_to_confirm: { icon: "orders", color: "var(--red-text)" },
  order_to_ship: { icon: "parcel", color: "var(--warn-text)" },
  dispute_to_answer: { icon: "claims", color: "var(--red-text)" },
  question: { icon: "chat", color: "var(--step-blue)" },
  review_to_answer: { icon: "star", color: "var(--step-blue)" },
  order_finished: { icon: "check", color: "var(--green)" },
  low_stock: { icon: "box", color: "var(--warn-text)" },
  call_before: { icon: "phone", color: "var(--warn-text)" },
};

/** The time ruler: each group sits at its deadline. */
export const GROUPS = ["tonight", "tomorrow", "anytime"] as const;
export const GROUP_COLOR: Record<(typeof GROUPS)[number], string> = {
  tonight: "var(--red-text)",
  tomorrow: "var(--warn-text)",
  anytime: "var(--faint)",
};

/** The tiles at the top of "Aujourd'hui", as drawn: orders today, to ship, the cash the carriers
 * hold, the reply time shown on the store's page. */
export const TILES = ["orders_today", "to_ship", "cash", "reply"] as const;

/** Livraison: the cash older than this many days is shown apart (setting `cash_waiting_days`). */
export const CASH_LATE_DAYS = 7;

/** Analyse and Audience: the periods (days), each compared with the one before. */
export const PERIODS = [7, 30, 90] as const;

/** The reasons a parcel comes back (setting `analysis_return_reasons`), each with its words. */
export const RETURN_REASONS = [
  "unreachable",
  "refused_at_door",
  "wrong_address",
  "changed_mind",
  "damaged",
  "other",
] as const;

/** Where a product can be seen (setting `product_view_places`), each with its words. */
export const VIEW_PLACES = [
  "market_feed",
  "market_search",
  "store_page",
  "community_post",
  "product_window",
  "saved",
  "home",
] as const;

/** Réputation › Avis: the drawn filters and sorts. */
export const REVIEW_FILTERS = ["all", "photos", "not_as_described"] as const;
export const REVIEW_SORTS = ["newest", "useful"] as const;

/* ---- holes 2026-10-16 ---- */

/** Aujourd'hui: how long "Annuler" holds a task's action before it is sent (ms). */
export const UNDO_MS = 6000;

/** Aujourd'hui: the keys of the queue, as drawn (J next, K previous, Enter its first action). */
export const QUEUE_KEYS = { next: "j", prev: "k", run: "Enter" } as const;

/** Aujourd'hui, "Chez les boutiques suivies": how many of the watch's events the side shows. */
export const WATCH_MINI = 2;

/** Réputation › Carte: the three formats as drawn (preview size in px) and the image each one
 * downloads (the bio card is shared as its QR code). */
export const CARD_FORMATS = [
  { key: "card", w: 420, h: 250, image: "qr" },
  { key: "post", w: 340, h: 340, image: "post" },
  { key: "story", w: 270, h: 460, image: "story" },
] as const;
export type CardFormat = (typeof CARD_FORMATS)[number]["key"];

/** Livraison: a parcel on the way this many days or more can be reported (the late ones). */
export const LATE_DAYS = 5;

/** Livraison › L'argent: the columns of "Exporter la liste" (each with its words). */
export const CASH_COLUMNS = ["reference", "carrier", "amount", "delivered_at", "days"] as const;

/** "Ma boutique › Messages": the drawn filters, in order. */
export const INBOX_FILTERS = ["all", "todo", "order", "question", "review"] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];
/** The kinds of thread the inbox holds (each with its words). */
export const INBOX_KINDS = ["order", "question", "comment", "review"] as const;
