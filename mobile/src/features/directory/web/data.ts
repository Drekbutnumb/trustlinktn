// SYNCED FROM frontend/src/features/directory/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the directory of verified stores, as data (adding one is adding one item, with its
 * words in `messages/directory.json`).
 */
import type { IconName } from "@/components/ui";

/** The orders the API offers (`GET /directory/stores?sort=`): neutral, never by claims. */
export const SORTS = ["name", "followers", "active"] as const;
export type Sort = (typeof SORTS)[number];
export const DEFAULT_SORT: Sort = "name";

/** Stores per page (the API answers 1-50). */
export const PAGE_SIZE = 20;

/** The page's query keys (a filtered directory is a link that can be shared). */
export const PARAMS = {
  q: "q",
  platform: "platform",
  community: "community",
  sort: "sort",
} as const;

/** The platform code of a store born on TrustLinkTN (`profiles.platform_code`). */
export const NATIVE_PLATFORM = "trustlinktn";

/** How a store proved it is its owner's: the two tags, in the order the side explains them. */
export const KINDS = ["social", "native"] as const;
export type Kind = (typeof KINDS)[number];

/** "Comment cet annuaire est fait": the facts of the list, one line each. */
export const HOW: readonly {
  key: "optIn" | "neutral" | "noClaims" | "facts" | "people";
  icon: IconName;
}[] = [
  { key: "optIn", icon: "bookmark" },
  { key: "neutral", icon: "sliders" },
  { key: "noClaims", icon: "scale" },
  { key: "facts", icon: "eye" },
  { key: "people", icon: "users" },
];

/** Milliseconds between the last key typed in the search and the new list. */
export const SEARCH_DELAY_MS = 300;
