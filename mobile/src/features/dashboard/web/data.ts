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

export const GROUPS = ["tonight", "tomorrow", "anytime"] as const;
export const GROUP_COLOR: Record<(typeof GROUPS)[number], string> = {
  tonight: "var(--red-text)",
  tomorrow: "var(--warn-text)",
  anytime: "var(--faint)",
};

export const TILES = ["orders_today", "to_ship", "cash", "reply"] as const;

export const CASH_LATE_DAYS = 7;

export const PERIODS = [7, 30, 90] as const;

export const RETURN_REASONS = [
  "unreachable",
  "refused_at_door",
  "wrong_address",
  "changed_mind",
  "damaged",
  "other",
] as const;

export const VIEW_PLACES = [
  "market_feed",
  "market_search",
  "store_page",
  "community_post",
  "product_window",
  "saved",
  "home",
] as const;

export const REVIEW_FILTERS = ["all", "photos", "not_as_described"] as const;
export const REVIEW_SORTS = ["newest", "useful"] as const;

export const UNDO_MS = 6000;

export const QUEUE_KEYS = { next: "j", prev: "k", run: "Enter" } as const;

export const WATCH_MINI = 2;

export const CARD_FORMATS = [
  { key: "card", w: 420, h: 250, image: "qr" },
  { key: "post", w: 340, h: 340, image: "post" },
  { key: "story", w: 270, h: 460, image: "story" },
] as const;
export type CardFormat = (typeof CARD_FORMATS)[number]["key"];

export const LATE_DAYS = 5;

export const CASH_COLUMNS = ["reference", "carrier", "amount", "delivered_at", "days"] as const;

export const INBOX_FILTERS = ["all", "todo", "order", "question", "review"] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];
export const INBOX_KINDS = ["order", "question", "comment", "review"] as const;
