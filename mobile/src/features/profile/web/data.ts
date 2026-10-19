import type { IconName } from "@/components/ui";

export const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;
export type Tint = (typeof TINTS)[number];
export const DEFAULT_TINT: Tint = "terracotta";

export const EYES: { key: "me" | "public" | "store"; icon: IconName }[] = [
  { key: "me", icon: "user" },
  { key: "public", icon: "eye" },
  { key: "store", icon: "storefront" },
];
export type Eye = (typeof EYES)[number]["key"];

export const MATRIX: { key: string; pub: boolean | "switch"; store: boolean }[] = [
  { key: "profile", pub: true, store: true },
  { key: "phoneFact", pub: true, store: true },
  { key: "finished", pub: "switch", store: true },
  { key: "record", pub: false, store: true },
  { key: "contact", pub: false, store: true },
  { key: "disputes", pub: false, store: false },
];

export const WHYS = ["orders", "wentWell", "reports"] as const;

export const SHORTCUTS: { key: "orders" | "disputes" | "saved" | "basket"; icon: IconName }[] = [
  { key: "orders", icon: "orders" },
  { key: "disputes", icon: "claims" },
  { key: "saved", icon: "bookmark" },
  { key: "basket", icon: "bag" },
];

export const TABS = ["posts", "reviews", "communities"] as const;
export type Tab = (typeof TABS)[number];

export const OWN_TABS = ["myPosts", "myComments"] as const;
export type OwnTab = (typeof OWN_TABS)[number];
export type AnyTab = Tab | OwnTab;

export const MODERATED = ["hidden", "removed"] as const;

export const BIO_MAX = 120;

export const NICK_MIN = 3;
export const NICK_MAX = 20;
