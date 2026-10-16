// SYNCED FROM frontend/src/features/messages/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the Messages page, as data (adding one is adding one item, with its words in
 * `messages/messages.json`).
 */
import type { IconName } from "@/components/ui";

/** The list's filters; "todo" (à répondre) only for a store. */
export const FILTERS = ["all", "orders", "questions", "unread", "todo"] as const;
export type Filter = (typeof FILTERS)[number];

/** The five steps of an order's rail (drawing: passée, confirmée, expédiée, arrivée, reçue). */
export const RAIL = ["placed", "confirmed", "shipped", "arrived", "received"] as const;

/** "Qui voit quoi", at the foot of the context column. */
export const RULES: { key: "only" | "dispute" | "report"; icon: IconName }[] = [
  { key: "only", icon: "eye" },
  { key: "dispute", icon: "scale" },
  { key: "report", icon: "flag" },
];

/** The icon of an order's event line inside the conversation. */
export const EVENT_ICON: Record<string, IconName> = {
  pending_confirmation: "box",
  confirmed: "check",
  shipped: "truck",
  delivered: "parcel",
  cancelled: "close",
  declined: "close",
  returned: "returns",
  refused: "returns",
  not_picked_up: "returns",
};

/**
 * Words that hint a store is asking to be paid first (a hint under the composer only: the server
 * decides the flag with its own list, the setting `pay_first_phrases`).
 */
export const PAY_FIRST_HINTS = ["d17", "flouci", "acompte", "avance", "virement", "mandat"];

/** The longest message (setting `message_max_chars` on the server). */
export const MAX_CHARS = 2000;
