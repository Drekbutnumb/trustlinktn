/**
 * The phone's lists for the basket, the ordering steps and the orders (adding one is adding one item;
 * the words are the website's `checkout`, `orders` and `market.basket` namespaces). The website's own
 * lists come synced in `./checkout/data.ts` and `./orders/data.ts`.
 */
import type { IconName } from "@/components/ui";

/** Where the Marché keeps the reader's "Livré à" (the website's key, so both read the same value). */
export const GOV_KEY = "tl_market_gov";

/** "Mes commandes": the tabs (words `orders.tabs.<id>`) and the groups in their order. */
export const ORDER_TABS = ["all", "toYou", "onTheWay", "done"] as const;
export type OrderTab = (typeof ORDER_TABS)[number];
export const ORDER_GROUPS = ["toYou", "onTheWay", "done"] as const;

/** The four facts above the list (words `orders.facts.<id>`). */
export const ORDER_FACTS = ["toYou", "onTheWay", "cash", "done"] as const;

/** The line icon a product placeholder shows for its category (the website's brand ProductPhoto). */
export const CATEGORY_ICONS: Record<string, IconName> = {
  fashion: "dress",
  beauty: "sparkles",
  home: "box",
  electronics: "phone",
  food_craft: "bag",
  kids: "star",
  books: "clipboard",
};

/** The route line's icon for a step not reached yet (drawing orders-desktop), in `STEPS` order. */
export const STEP_ICONS: readonly IconName[] = ["orders", "verify", "orders", "truck", "home"];
/** The status whose time each step of the route line shows, in `STEPS` order. */
export const STEP_STATUS = ["pending_confirmation", "confirmed", "shipped", "delivered", "received"] as const;

/** What a store can display, inside the order only (each display logged and shown to the buyer). */
export const CONTACT_FIELDS = ["phone", "address"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

/** The buyer's record inside a confirmed order (words `orders.record.<key>`). */
export const RECORD_ROWS = [
  { key: "received", field: "orders_received" },
  { key: "returned", field: "orders_returned" },
  { key: "notPickedUp", field: "not_picked_up" },
] as const;

/** The days a store can set when it answers a proposed day (the website: a free date field). */
export const STORE_DAY_CHOICES = 14;

/** Photos of a review (shown once a moderator checked them) and the note's length on the slip. */
export const REVIEW_MAX_PHOTOS = 3;
export const REVIEW_TEXT_MAX = 1000;
export const NOTE_MAX = 160;
export const ANOTHER_DAY_NOTE_MAX = 300;
export const TRACKING_MAX = 64;
