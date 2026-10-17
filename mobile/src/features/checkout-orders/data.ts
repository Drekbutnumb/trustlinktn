/**
 * The phone's lists for the basket, the ordering steps and the orders (adding one is adding one item;
 * the words are the website's `checkout`, `orders` and `market.basket` namespaces). The website's own
 * lists come synced in `./checkout/data.ts` and `./orders/data.ts`.
 */
import type { IconName } from "@/components/ui";

import { LIST_TABS, type ListTab } from "./orders/data";
import type { Group } from "./orders/rules";

/** Where the Marché keeps the reader's "Livré à" (the website's key, so both read the same value). */
export const GOV_KEY = "tl_market_gov";

/** "Mes commandes": the tabs (words `orders.tabs.<id>`, each asks the API for its group, the
 * website's `LIST_TABS`) and the groups of "Toutes" in their order. */
export const ORDER_TABS = Object.keys(LIST_TABS) as ListTab[];
export type OrderTab = ListTab;
export const ORDER_GROUPS: readonly Group[] = ["toYou", "waiting", "onTheWay", "done"];

/** The five facts above the list (words `orders.facts.<id>`), from `GET /me/orders/summary`:
 * "En attente" is the store's move (not shipped yet), "En route" the shipped orders only. */
export const ORDER_FACTS = ["toYou", "waiting", "onTheWay", "cash", "done"] as const;
/** The phone shows four of them as one row of chips ("Terminées" has its count on its tab). */
export const ORDER_CHIPS = ["toYou", "waiting", "onTheWay", "cash"] as const;
export type OrderChip = (typeof ORDER_CHIPS)[number];

/** The search of "Mes commandes" waits this long after the last letter (website: 250 ms). */
export const ORDERS_SEARCH_DEBOUNCE_MS = 250;
/** A deadline (`confirm_by`) counts down on screen, read again this often (website: 30 s). */
export const COUNTDOWN_MS = 30_000;
/** An open order looks for new messages this often while its screen is in front (website: 15 s). */
export const TALK_POLL_MS = 15_000;
/** The newest items of the order's thread shown on the order page (website: 8). */
export const TALK_ITEMS = 8;

/** The route line's icon for a step not reached yet (drawing orders-desktop), in `STEPS` order. */
export const STEP_ICONS: readonly IconName[] = ["orders", "verify", "orders", "truck", "home"];
/** The status whose time each step of the route line shows, in `STEPS` order. */
export const STEP_STATUS = [
  "pending_confirmation",
  "confirmed",
  "shipped",
  "delivered",
  "received",
] as const;

/** What a store can display, inside the order only (each display logged and shown to the buyer). */
export const CONTACT_FIELDS = ["phone", "address"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

/** The buyer's record inside a confirmed order (words `orders.record.<key>`). */
export const RECORD_ROWS = [
  { key: "received", field: "orders_received" },
  { key: "returned", field: "orders_returned" },
  { key: "notPickedUp", field: "not_picked_up" },
] as const;

/** The states of an order whose store can issue its numbered receipt ("Reçu PDF"). */
export const RECEIPT_STATES = ["confirmed", "shipped", "delivered"] as const;

/** The days a store can set when it answers a proposed day (the website: a free date field). */
export const STORE_DAY_CHOICES = 14;

/** Photos of a review (shown once a moderator checked them) and the note's length on the slip. */
export const REVIEW_MAX_PHOTOS = 3;
export const REVIEW_TEXT_MAX = 1000;
export const NOTE_MAX = 160;
export const ANOTHER_DAY_NOTE_MAX = 300;
export const TRACKING_MAX = 64;
/** The store's private note on an order ("Note pour vous", website: 1000 characters). */
export const PRIVATE_NOTE_MAX = 1000;
/** The most of one basket line (the API's own limit). */
export const QUANTITY_MAX = 99;
