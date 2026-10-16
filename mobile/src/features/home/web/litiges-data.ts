// SYNCED FROM frontend/src/features/home/litiges-data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The Litiges view's lists and tunables, as data (website holes 2026-10-16): the agenda's and the
 * store news' kinds, the feed's keys and how often it looks for newer disputes (the welcome card
 * and the home tour became the guide "Premiers pas", `@/features/guide`). Words live in
 * `messages/home-*.json`; here only codes, icons, routes and colour tokens. Adding a kind is
 * adding one item.
 */

/** Pages of 50 read for the stores the reader follows (the cards' "Suivre la boutique"). */
export const FOLLOWED_PAGES = 4;

/** How often the feed looks for newer disputes ("N nouveaux litiges"), while the page is shown. */
export const NEW_POLL_MS = 60_000;

/** A public dispute in the ticket window: its subject and kind (services/tickets/targets.py). */
export const DISPUTE_REPORT = { subject: "personal_info", targetType: "dispute" } as const;

/** The feed's keys (drawing): J / K walk the disputes, O opens the one in the viewfinder. */
export const FEED_KEYS = { next: "j", previous: "k", open: "o" } as const;

/** The dot before a store's news (drawing `storeNews`: the dispute's edge colours, then facts). */
export const NEWS_DOT = {
  dispute_new: "var(--amber)",
  dispute_answered: "var(--blue)",
  dispute_resolved: "var(--green)",
  dispute_decided: "var(--blue)",
  product_new: "var(--step-review)",
  product_price: "var(--step-review)",
  product_back: "var(--step-review)",
  order_milestone: "var(--step-review)",
} as const;
