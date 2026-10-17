/**
 * The Marché's lists, as data (the website's constants of frontend/src/features/market/components:
 * MarketScreen, ProductWindow, Thread, Compare, SideBoxes, SearchPanel, Report). Adding one is
 * adding one item, with its words in the website's `market` namespace.
 */
import type { IconName } from "@/components/ui";
import type { dashboardHref } from "@/lib/routes";

/** "Essayer :" (the search box's examples, as on the website): keys of `market.samples.*`, so each
 * language has its own (a price, a size, a colour, Derja) that finds something in the demo. */
export const SAMPLES = ["dress", "jacket", "linen", "perfume"] as const;

/** "Acheter ici, c'est": the three facts (`market.buy.<k>`). */
export const BUY_FACTS = ["cod", "trace", "level"] as const;

/** The home's three views (`market.views.<v>`); the Marché is one of them. */
export const VIEWS = ["disputes", "communities", "market"] as const;
export type View = (typeof VIEWS)[number];

/** Where each other view lives on the phone (the communities have their own tab here). */
export const VIEW_HREF: Record<Exclude<View, "market">, string> = {
  disputes: "/home",
  communities: "/communities",
};

/** The governorate chosen on this phone (the website's localStorage key; the account keeps it too). */
export const GOV_KEY = "tl_market_gov";

/** Categories in sight; the others behind "Toutes les catégories". */
export const CATEGORIES_SHOWN = 4;

/** Feed or grid (`market.layout.<l>`). */
export const LAYOUTS = ["feed", "grid"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** The product's three promises (`market.window.promises.<k>`). */
export const PROMISES = ["cod", "kept", "returns"] as const;

/** The thread's filters and sorts (`market.thread.filters.<f>`, `market.thread.sorts.<s>`). */
export const THREAD_FILTERS = ["all", "questions", "buyers"] as const;
export type ThreadFilter = (typeof THREAD_FILTERS)[number];
export const THREAD_SORTS = ["best", "new"] as const;
export type ThreadSort = (typeof THREAD_SORTS)[number];
/** What a buyer writes (`market.thread.kinds.<k>`); the store only answers. */
export const COMMENT_KINDS = ["question", "comment"] as const;
export type CommentKind = (typeof COMMENT_KINDS)[number];
/** The thread's message length (the website cuts at 1000). */
export const COMMENT_MAX = 1000;

/** Where "Chercher avec une photo" takes its picture (app words `app.market.photoFrom.<k>`). */
export const PHOTO_SOURCES = [
  { id: "camera", icon: "image" },
  { id: "library", icon: "picture" },
] as const satisfies readonly { id: string; icon: IconName }[];

/** The product's two sets of photos (`market.window.gallery.<g>`): the store's, what buyers got. */
export const GALLERIES = ["shop", "buyers"] as const;
export type GalleryKind = (typeof GALLERIES)[number];

/** How many of the store's public disputes the product lists (the store page has them all). */
export const DISPUTES_SHOWN = 3;

/** "Comparer": the table's rows (`market.compare.rows.<r>`), in the drawing's order: facts side by
 * side, nothing ranked. Adding a row is adding a code here, its words and its value in logic.ts. */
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

/** The kinds of "À vous" a store sees on the Marché (orders and its store; `market.todo.kinds`). */
export const STORE_TODO_KINDS = [
  "order_confirm",
  "orders_to_ship",
  "rating_unanswered",
  "photo_elsewhere",
] as const;
export type StoreTodoKind = (typeof STORE_TODO_KINDS)[number];
/** Where each kind goes when it has no order of its own: a tab of "Ma boutique". */
export const TODO_TAB: Record<StoreTodoKind, Parameters<typeof dashboardHref>[0]> = {
  order_confirm: "orders",
  orders_to_ship: "orders",
  rating_unanswered: "reputation",
  photo_elsewhere: "today",
};
/** How many of them the Marché lists (the rest is in "Ma boutique"). */
export const TODO_SHOWN = 5;

/** The most of one basket line (the API's own limit). */
export const QUANTITY_MAX = 99;

/** The search box's answers while typing (the website's SearchPanel). */
export const TYPEAHEAD = {
  /** Words shorter than this wait (one letter finds everything). */
  minChars: 2,
  debounceMs: 450,
  products: 4,
  savedShown: 5,
} as const;

/** A report reason that needs a few words (the lookup's "other") and the note's bounds. */
export const REPORT_NEEDS_NOTE: readonly string[] = ["other"];
export const REPORT_NOTE = { min: 3, max: 300 } as const;

/** Swiping between the products of the Marché's list: how far, and how flat the move must be. */
export const SWIPE = { distance: 64, slope: 2 } as const;
