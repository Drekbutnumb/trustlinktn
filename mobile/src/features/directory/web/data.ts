import type { IconName } from "@/components/ui";

export const SORTS = ["name", "followers", "active"] as const;
export type Sort = (typeof SORTS)[number];
export const DEFAULT_SORT: Sort = "name";

export const PAGE_SIZE = 20;

export const PARAMS = {
  q: "q",
  platform: "platform",
  community: "community",
  sort: "sort",
} as const;

export const NATIVE_PLATFORM = "trustlinktn";

export const KINDS = ["social", "native"] as const;
export type Kind = (typeof KINDS)[number];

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

export const SEARCH_DELAY_MS = 300;
