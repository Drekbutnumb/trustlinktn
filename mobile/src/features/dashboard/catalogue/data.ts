// SYNCED FROM frontend/src/features/dashboard/../catalogue/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the product window, as data (adding one is adding one item, with its words in
 * `messages/catalogue.json`).
 */

/** What the server says is missing before publishing (`missing[]` codes); others read as is. */
export const MISSING = [
  "name",
  "category",
  "type",
  "photo",
  "stock",
  "price",
  "description",
  "brand",
] as const;

/** "Trois conseils" under the photos (drawing). */
export const TIPS = ["shape", "perColour", "own"] as const;

/** Warranty choices in months (0 = none); the store or the maker gives it. */
export const WARRANTIES = [0, 3, 6, 12, 24] as const;

/** A product's states (lookup `product_statuses`): the window's kicker and its status line. */
export const STATUSES = [
  "draft",
  "review",
  "scheduled",
  "published",
  "paused",
  "refused",
  "removed",
] as const;
export type ProductStatus = (typeof STATUSES)[number];

/** The product window's delivery toggles (drawing dashboard-desktop, section "Livraison"), in order. */
export const DELIVERY_TERMS = ["free_delivery", "exchange", "own_delivery", "shop_pickup"] as const;
