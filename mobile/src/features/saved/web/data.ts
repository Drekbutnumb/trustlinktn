// SYNCED FROM frontend/src/features/saved/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the saved page (drawing saved-desktop), as data: adding one is adding one item, with its
 * words in `messages/saved.json`.
 */
import type { IconName } from "@/components/ui";

import type { SavedKind } from "./api";

/** The tabs (each a kind of saved thing); the open one is `?kind=` in the address. */
export const KINDS: SavedKind[] = ["all", "product", "post", "dispute", "search", "store"];

/** The tab an address names (`?kind=search` from the Marché), else "Tout". */
export function kindOf(param: string | null | undefined): SavedKind {
  return KINDS.find((k) => k === param) ?? "all";
}

/** How many saved things a page brings ("Voir plus" brings the next ones); the API's most is 60. */
export const PAGE_SIZE = 20;
export const PAGE_MAX = 60;

/** How long "Annuler" stays after taking something off (drawing: five seconds). */
export const UNDO_MS = 5000;

/** The longest name of a saved search and of a list (the API's limits). */
export const SEARCH_NAME_MAX = 60;
export const LIST_NAME_MAX = 40;

/** Each kind's corner ribbon colour and icon. */
export const KIND_LOOK: Record<Exclude<SavedKind, "all">, { icon: IconName; color: string }> = {
  product: { icon: "tag", color: "var(--step-amber)" },
  post: { icon: "chat", color: "var(--step-blue)" },
  dispute: { icon: "claims", color: "var(--step-mint)" },
  search: { icon: "search", color: "var(--step-review)" },
  store: { icon: "storefront", color: "var(--red-text)" },
};
