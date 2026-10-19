import type { IconName } from "@/components/ui";
import type { dashboardHref } from "@/lib/routes";

export const SAMPLES = ["dress", "jacket", "linen", "perfume"] as const;

export const BUY_FACTS = ["cod", "trace", "level"] as const;

export const VIEWS = ["disputes", "communities", "market"] as const;
export type View = (typeof VIEWS)[number];

export const VIEW_HREF: Record<Exclude<View, "market">, string> = {
  disputes: "/home",
  communities: "/communities",
};

export const GOV_KEY = "tl_market_gov";

export const CATEGORIES_SHOWN = 4;

export const LAYOUTS = ["feed", "grid"] as const;
export type Layout = (typeof LAYOUTS)[number];

export const PROMISES = ["cod", "kept", "returns"] as const;

export const THREAD_FILTERS = ["all", "questions", "buyers"] as const;
export type ThreadFilter = (typeof THREAD_FILTERS)[number];
export const THREAD_SORTS = ["best", "new"] as const;
export type ThreadSort = (typeof THREAD_SORTS)[number];
export const COMMENT_KINDS = ["question", "comment"] as const;
export type CommentKind = (typeof COMMENT_KINDS)[number];
export const COMMENT_MAX = 1000;

export const PHOTO_SOURCES = [
  { id: "camera", icon: "image" },
  { id: "library", icon: "picture" },
] as const satisfies readonly { id: string; icon: IconName }[];

export const GALLERIES = ["shop", "buyers"] as const;
export type GalleryKind = (typeof GALLERIES)[number];

export const DISPUTES_SHOWN = 3;

export const COMPARE_ROWS = [
  "price",
  "toCourier",
  "delivery",
  "store",
  "level",
  "asPictured",
  "sizes",
  "condition",
  "preparation",
] as const;
export type CompareRow = (typeof COMPARE_ROWS)[number];

export const STORE_TODO_KINDS = [
  "order_confirm",
  "orders_to_ship",
  "rating_unanswered",
  "photo_elsewhere",
] as const;
export type StoreTodoKind = (typeof STORE_TODO_KINDS)[number];
export const TODO_TAB: Record<StoreTodoKind, Parameters<typeof dashboardHref>[0]> = {
  order_confirm: "orders",
  orders_to_ship: "orders",
  rating_unanswered: "reputation",
  photo_elsewhere: "today",
};
export const TODO_SHOWN = 5;

export const QUANTITY_MAX = 99;

export const TYPEAHEAD = {
  minChars: 2,
  debounceMs: 450,
  products: 4,
  savedShown: 5,
} as const;

export const REPORT_NEEDS_NOTE: readonly string[] = ["other"];
export const REPORT_NOTE = { min: 3, max: 300 } as const;

export const SWIPE = { distance: 64, slope: 2 } as const;
