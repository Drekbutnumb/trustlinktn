// SYNCED FROM frontend/src/features/saved/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the saved page (drawing saved-desktop), as data: adding one is adding one item, with its
 * words in `messages/saved.json`.
 */
import type { IconName } from "@/components/ui";

import type { SavedKind } from "./api";

/** The tabs (each a kind of saved thing). */
export const KINDS: SavedKind[] = ["all", "product", "post", "dispute", "search", "store"];

/** Each kind's corner ribbon colour and icon. */
export const KIND_LOOK: Record<Exclude<SavedKind, "all">, { icon: IconName; color: string }> = {
  product: { icon: "tag", color: "var(--step-amber)" },
  post: { icon: "chat", color: "var(--step-blue)" },
  dispute: { icon: "claims", color: "var(--step-mint)" },
  search: { icon: "search", color: "var(--step-review)" },
  store: { icon: "storefront", color: "var(--red-text)" },
};
