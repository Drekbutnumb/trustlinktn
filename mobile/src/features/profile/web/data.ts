// SYNCED FROM frontend/src/features/profile/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the buyer profile (drawing profile-desktop), as data: adding one is adding one item,
 * with its words in `messages/profile.json`.
 */
import type { IconName } from "@/components/ui";

/** The six profile colours: the store tints (`--tint-<key>` and `--tint-<key>-deep`). */
export const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;
export type Tint = (typeof TINTS)[number];
export const DEFAULT_TINT: Tint = "terracotta";

/** Whose eyes the owner borrows: hers, the public's, a store's inside a confirmed order. */
export const EYES: { key: "me" | "public" | "store"; icon: IconName }[] = [
  { key: "me", icon: "user" },
  { key: "public", icon: "eye" },
  { key: "store", icon: "storefront" },
];
export type Eye = (typeof EYES)[number]["key"];

/** "Qui voit quoi": [the line, the public sees it, a store in an order sees it] (she always does). */
export const MATRIX: { key: string; pub: boolean | "switch"; store: boolean }[] = [
  { key: "profile", pub: true, store: true },
  { key: "phoneFact", pub: true, store: true },
  { key: "finished", pub: "switch", store: true },
  { key: "record", pub: false, store: true },
  { key: "contact", pub: false, store: true },
  { key: "disputes", pub: false, store: false },
];

/** "D'où viennent ces chiffres ?" */
export const WHYS = ["orders", "wentWell", "reports"] as const;

/** The owner's shortcuts on the side. */
export const SHORTCUTS: { key: "orders" | "disputes" | "saved" | "basket"; icon: IconName }[] = [
  { key: "orders", icon: "orders" },
  { key: "disputes", icon: "claims" },
  { key: "saved", icon: "bookmark" },
  { key: "basket", icon: "bag" },
];

/** The profile's tabs. */
export const TABS = ["posts", "reviews", "communities"] as const;
export type Tab = (typeof TABS)[number];

/** Her own lists, on her own profile only (her eyes): with what a moderator did to them. */
export const OWN_TABS = ["myPosts", "myComments"] as const;
export type OwnTab = (typeof OWN_TABS)[number];
export type AnyTab = Tab | OwnTab;

/** The statuses her own lists show a stamp for (a visible one shows none). */
export const MODERATED = ["hidden", "removed"] as const;

/** The home's guided tour, replayed from her profile (`DELETE /me/tours/{key}`). */
export const HOME_TOUR = "home";

export const BIO_MAX = 120;

/** A nickname (sign-up rules): 3 to 20 of a-z, 0-9, "." and "_"; the server stays the judge. */
export const NICK_MIN = 3;
export const NICK_MAX = 20;
