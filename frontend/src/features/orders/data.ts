/**
 * Lists of the orders' pages, as data (adding one is adding one item, with its words in
 * `messages/orders.json`).
 */

/** Why a store declines an order (codes of the setting `order_decline_reasons`). */
export const DECLINE_REASONS = [
  "out_of_stock",
  "price_error",
  "cannot_deliver",
  "buyer_unreachable",
  "other",
] as const;
