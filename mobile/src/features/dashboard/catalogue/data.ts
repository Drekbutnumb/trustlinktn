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

export const TIPS = ["shape", "perColour", "own"] as const;

export const WARRANTIES = [0, 3, 6, 12, 24] as const;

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

export const DELIVERY_TERMS = ["free_delivery", "exchange", "own_delivery", "shop_pickup"] as const;
