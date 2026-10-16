// SYNCED FROM frontend/src/features/communities/../home/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The home's lists, as data (adding a tab, a platform or a kind of claim is adding one item).
 * Words live in `messages/home-*.json`; here only codes, icons and colour tokens.
 */
import type { IconName } from "@/components/ui";
import { ROUTES } from "@/lib/routes";

import type { CardStatus, FeedTab, PlatformFilter, PublicState } from "./types";

/**
 * The disputes feed's tabs (drawing: Pour vous / Récents / En cours / Résolus; "Sans réponse" is the
 * reading guide's filter in the right column). "Pour vous" first (signed in only: her follows,
 * orders and saves order the feed, never a ranking).
 */
export const FEED_TABS: readonly FeedTab[] = ["for_you", "latest", "open", "resolved"];

/** The platform filter's chips; `delivery` = disputes against delivery companies. */
export const PLATFORMS: readonly PlatformFilter[] = [
  "all",
  "facebook",
  "instagram",
  "tiktok",
  "tayara",
  "delivery",
];

/** "Réclamation ▾": who the claim is about (drawing `claimKinds`), each to the claim window. */
export const CLAIM_KINDS: readonly {
  key: "store" | "number" | "company" | "buyer";
  icon: IconName;
  href: string;
  storeOnly?: boolean;
}[] = [
  { key: "store", icon: "storefront", href: `${ROUTES.newClaim}?about=store` },
  { key: "number", icon: "phone", href: `${ROUTES.newClaim}?about=number` },
  { key: "company", icon: "van", href: `${ROUTES.newClaim}?about=company` },
  { key: "buyer", icon: "userCheck", href: `${ROUTES.newClaim}?about=buyer`, storeOnly: true },
];

/** How a public state's badge looks (border tone, icon). */
export const STATE_LOOK: Record<
  PublicState,
  { icon: IconName; border: "ok" | "warn" | "dashed"; text: string }
> = {
  verified: { icon: "verify", border: "ok", text: "text-green" },
  final_review: { icon: "sparkles", border: "warn", text: "text-warn-text" },
  unverified: { icon: "clock", border: "dashed", text: "text-muted" },
};

/** A card's left edge: where the dispute stands (drawing `NOWCOL` + the reading guide's edges). */
export const EDGE: Record<CardStatus, string> = {
  awaiting: "var(--muted)",
  unanswered: "var(--amber)",
  disputed: "var(--blue)",
  resolved: "var(--green)",
  decided: "var(--blue)",
};

/** The five steps of a dispute, as on its page. */
export const STEPS = ["filed", "verified", "answer", "reply", "outcome"] as const;

/** The step a card stands on (1…5). */
export function stepOf(status: CardStatus, answered: boolean): number {
  if (status === "resolved" || status === "decided") return 5;
  if (status === "disputed") return 4;
  return answered ? 3 : 2;
}

/** The communities view's tabs, as the feed API names them ("Litiges partagés" comes with COM-3). */
export const COMMUNITY_TABS = ["for_you", "latest", "unanswered", "following"] as const;

/** The composer's three ways to start a question (drawing: "nothing typed yet"). */
export const QUICK_STARTS = ["store", "size", "delay"] as const;

/** How many cards a page of the feed asks for. */
export const FEED_PAGE = 12;
