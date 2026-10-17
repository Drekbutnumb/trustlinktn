// SYNCED FROM frontend/src/features/checkout-orders/../orders/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the orders' pages, as data (adding one is adding one item, with its words in
 * `messages/orders.json`).
 */

/** Why a parcel came back (codes of the setting `analysis_return_reasons`; "Ma boutique › Analyse"
 * counts them). Written in the move's note as "reason: <code>". */
export const RETURN_REASONS = [
  "unreachable",
  "refused_at_door",
  "wrong_address",
  "changed_mind",
  "damaged",
  "other",
] as const;

/** Why a store declines an order (codes of the setting `order_decline_reasons`). */
export const DECLINE_REASONS = [
  "out_of_stock",
  "price_error",
  "cannot_deliver",
  "buyer_unreachable",
  "other",
] as const;

/** "Ma boutique › Commandes": the board's columns, in the drawing's order (keys of
 * `GET /me/store/orders/board`), and the colour of each one's dot (tokens). */
export const BOARD_COLUMNS = [
  "to_confirm",
  "to_prepare",
  "with_carrier",
  "awaiting_buyer",
  "done",
] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];
export const BOARD_DOT: Record<BoardColumn, string> = {
  to_confirm: "var(--warn-text)",
  to_prepare: "var(--red-text)",
  with_carrier: "var(--step-blue)",
  awaiting_buyer: "var(--faint)",
  done: "var(--green)",
};

/** Where an off-Marché order was taken (codes of the lookup `order_channels`), as drawn first. */
export const CHANNELS = [
  "facebook",
  "instagram",
  "tiktok",
  "phone",
  "whatsapp",
  "shop",
  "other",
] as const;

/** Why a store cancels a confirmed order (codes of the setting `order_store_cancel_reasons`). */
export const STORE_CANCEL_REASONS = [
  "out_of_stock",
  "buyer_asked",
  "cannot_deliver",
  "other",
] as const;

/** "Je ne serai pas là": the days a buyer can propose, from tomorrow (setting
 * `order_another_day_max_days`). */
export const ANOTHER_DAY_MAX = 7;

/** "Mes commandes": the page's tabs and the group each one asks the API for (`tab`). */
export const LIST_TABS = {
  all: "all",
  toYou: "to_do",
  waiting: "waiting",
  onTheWay: "on_the_way",
  done: "done",
} as const;
export type ListTab = keyof typeof LIST_TABS;

/** Orders read per page ("Voir plus" asks for the next ones). */
export const ORDERS_PAGE = 50;

/** The states a reviewed claim of a buyer report can be in (codes of `claims.status`), each with
 * its words in `messages/orders-more.json`; an unknown one shows its code. */
export const CLAIM_STATES = [
  "submitted",
  "awaiting_response",
  "disputed",
  "resolved_by_agreement",
  "unanswered",
  "closed_by_moderation",
] as const;
