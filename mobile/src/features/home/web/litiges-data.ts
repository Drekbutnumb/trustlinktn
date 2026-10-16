// SYNCED FROM frontend/src/features/home/litiges-data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The Litiges view's lists and tunables, as data (website holes 2026-10-16): the welcome card's three
 * ways to start, the home tour's steps, the agenda's and the store news' kinds, the feed's keys and
 * how often it looks for newer disputes. Words live in `messages/home-*.json`; here only codes,
 * icons, routes and colour tokens. Adding a step or a kind is adding one item.
 */
import type { IconName } from "@/components/ui";
import { dashboardHref, ROUTES } from "@/lib/routes";

/** Pages of 50 read for the stores the reader follows (the cards' "Suivre la boutique"). */
export const FOLLOWED_PAGES = 4;

/** How often the feed looks for newer disputes ("N nouveaux litiges"), while the page is shown. */
export const NEW_POLL_MS = 60_000;

/** The guided tour's key (`PUT /me/tours/{key}`); the profile replays it (`DELETE`). */
export const HOME_TOUR_KEY = "home";

/** `?tour=home` on the home starts the tour at once (the profile's "Relancer la visite"). */
export const TOUR_PARAM = "tour";

/**
 * "BIENVENUE" (drawing `welcomeSteps`): three ways to start, a buyer's or a store's. `href` is a
 * route; `#side-news` is the right column's "Boutiques vérifiées" on this page.
 */
export const WELCOME_STEPS: Record<
  "buyer" | "store",
  readonly {
    key: "check" | "follow" | "community" | "verify" | "firstOrder";
    icon: IconName;
    href: string;
  }[]
> = {
  buyer: [
    { key: "check", icon: "search", href: ROUTES.check },
    { key: "follow", icon: "star", href: "#side-news" },
    { key: "community", icon: "users", href: `${ROUTES.home}?feed=community` },
  ],
  store: [
    { key: "verify", icon: "verify", href: ROUTES.setup },
    { key: "firstOrder", icon: "orders", href: dashboardHref("orders") },
    { key: "community", icon: "users", href: `${ROUTES.home}?feed=community` },
  ],
};

/**
 * The home tour: one step per part of the page, each found by its selector. A part that is not on
 * the page or not shown (the right column under 1180px, nothing due yet) is skipped.
 */
export const HOME_TOUR = [
  { key: "hub", selector: '[data-tour="hub"]' },
  { key: "feed", selector: '[data-tour="feed"]' },
  { key: "states", selector: 'section[aria-labelledby="side-guide"]' },
  { key: "agenda", selector: 'section[aria-labelledby="side-agenda"]' },
  { key: "claim", selector: '[data-tour="claim"]' },
] as const;
export type HomeTourStep = (typeof HOME_TOUR)[number];

/** How long the page settles before the tour looks for its parts (ms). */
export const TOUR_SETTLE_MS = 300;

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
