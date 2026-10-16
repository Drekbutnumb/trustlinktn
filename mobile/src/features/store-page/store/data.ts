// SYNCED FROM frontend/src/features/store-page/../store/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the store page (drawing store-desktop), as data: adding one is adding one item, with
 * its words in `messages/store.json`.
 */
import type { IconName } from "@/components/ui";

/** The page's tabs. */
export const TABS = ["showcase", "products", "posts", "buyers", "disputes", "infos"] as const;
export type Tab = (typeof TABS)[number];

/** The showcase's blocks, in their default order (the owner reorders or hides them). */
export const BLOCKS = ["pinned", "new", "most_ordered", "latest_posts"] as const;
export type Block = (typeof BLOCKS)[number];

/** The facts record's four instruments after the evidence seal. */
export const FACTS = ["orders", "asPictured", "reply", "ratings"] as const;

/** "D'où viennent ces chiffres ?" */
export const WHYS = ["orders", "asPictured", "evidence"] as const;

/** The six tints (`--tint-<key>` / `--tint-<key>-deep`). */
export const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;

/** The products tab's sorts (neutral: never "recommended"). */
export const SORTS = ["new", "price_asc", "price_desc", "most_ordered"] as const;
export type Sort = (typeof SORTS)[number];

/** The side cards of the showcase, as drawn. */
export const SIDE_CARDS: {
  key: "you" | "delivery" | "shop" | "active" | "returns";
  icon: IconName;
}[] = [
  { key: "you", icon: "eyeOff" },
  { key: "delivery", icon: "truck" },
  { key: "shop", icon: "mapPin" },
  { key: "active", icon: "clock" },
  { key: "returns", icon: "returns" },
];

/** The days of a shop's hours, Monday first (the API's keys). */
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export const PINS_MAX = 5;

/** The Avis tab's filters and sorts (drawing store-desktop), in order. */
export const REVIEW_FILTERS = ["all", "photos", "not_as_described"] as const;
export const REVIEW_SORTS = ["newest", "useful"] as const;
