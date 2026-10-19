import type { IconName } from "@/components/ui";

import type { SavedKind } from "./api";

export const KINDS: SavedKind[] = ["all", "product", "post", "dispute", "search", "store"];

export function kindOf(param: string | null | undefined): SavedKind {
  return KINDS.find((k) => k === param) ?? "all";
}

export const PAGE_SIZE = 20;
export const PAGE_MAX = 60;

export const UNDO_MS = 5000;

export const SEARCH_NAME_MAX = 60;
export const LIST_NAME_MAX = 40;

export const KIND_LOOK: Record<Exclude<SavedKind, "all">, { icon: IconName; color: string }> = {
  product: { icon: "tag", color: "var(--step-amber)" },
  post: { icon: "chat", color: "var(--step-blue)" },
  dispute: { icon: "claims", color: "var(--step-mint)" },
  search: { icon: "search", color: "var(--step-review)" },
  store: { icon: "storefront", color: "var(--red-text)" },
};
