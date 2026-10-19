import type { IconName } from "@/components/ui";

import { LIST_TABS, type ListTab } from "./orders/data";
import type { Group } from "./orders/rules";

export const GOV_KEY = "tl_market_gov";

export const ORDER_TABS = Object.keys(LIST_TABS) as ListTab[];
export type OrderTab = ListTab;
export const ORDER_GROUPS: readonly Group[] = ["toYou", "waiting", "onTheWay", "done"];

export const ORDER_FACTS = ["toYou", "waiting", "onTheWay", "cash", "done"] as const;
export const ORDER_CHIPS = ["toYou", "waiting", "onTheWay", "cash"] as const;
export type OrderChip = (typeof ORDER_CHIPS)[number];

export const ORDERS_SEARCH_DEBOUNCE_MS = 250;
export const COUNTDOWN_MS = 30_000;
export const TALK_POLL_MS = 15_000;
export const TALK_ITEMS = 8;

export const STEP_ICONS: readonly IconName[] = ["orders", "verify", "orders", "truck", "home"];
export const STEP_STATUS = [
  "pending_confirmation",
  "confirmed",
  "shipped",
  "delivered",
  "received",
] as const;

export const CONTACT_FIELDS = ["phone", "address"] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

export const RECORD_ROWS = [
  { key: "received", field: "orders_received" },
  { key: "returned", field: "orders_returned" },
  { key: "notPickedUp", field: "not_picked_up" },
] as const;

export const RECEIPT_STATES = ["confirmed", "shipped", "delivered"] as const;

export const STORE_DAY_CHOICES = 14;

export const REVIEW_MAX_PHOTOS = 3;
export const REVIEW_TEXT_MAX = 1000;
export const NOTE_MAX = 160;
export const ANOTHER_DAY_NOTE_MAX = 300;
export const TRACKING_MAX = 64;
export const PRIVATE_NOTE_MAX = 1000;
export const QUANTITY_MAX = 99;
