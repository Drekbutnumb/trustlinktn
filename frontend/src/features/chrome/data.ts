/**
 * Everything the site chrome lists, as data: the header pill nav, the phone tab bar and the
 * footer principles. Adding a nav item = adding one entry here plus its label under
 * `header.nav.*` in messages/{fr,ar,en}.json. An item of a module that can be switched off
 * says so with `module` (see `ChromeModule`).
 *
 * Paths and in-page anchors come from `@/lib/routes` (`ROUTES`, `ANCHORS`), the one file that
 * spells them; this file only says where each nav item and tab goes.
 *
 * Source: docs/design/landing-desktop.dc.html (header, footer, scroll hint) and
 * landing-mobile.dc.html (phone header, bottom tab bar). The short locale labels of the
 * pill and the phone header (FR · ع · EN) are `localeLabels` in src/i18n/routing.ts.
 */
import type { IconName } from "@/components/ui";
import { ANCHORS, ROUTES } from "@/lib/routes";

export type NavId = "scanner" | "delivery" | "communities" | "howWeVerify";
export type TabId = "scanner" | "communities" | "delivery" | "account";

/** Where a chrome link goes. next-intl's `Link` localises the pathname; the hash is kept. */
export interface ChromeHref {
  pathname: string;
  hash?: string;
}

/**
 * How the current pathname marks an item active:
 * - `exact`: only that path (the landing);
 * - `prefix`: that path and everything below it (a section of the site);
 * - `never`: an in-page anchor, never highlighted.
 */
export type NavMatch = "exact" | "prefix" | "never";

/**
 * A part of the product the backend can switch off in `.env` (api map intro). An item tied
 * to one is feature-detected: it is a link only once the module answered, and it is gone
 * when the module is off (`useModules()` reads the probes, `itemState()` decides).
 * - `communities`: `COMMUNITY_ENABLED`, probed with `GET /community/reference` (404 = off).
 */
export type ChromeModule = "communities";

export interface NavItem {
  id: NavId;
  href: ChromeHref;
  match: NavMatch;
  /** The switchable module this item belongs to; none = always shown. */
  module?: ChromeModule;
}

export interface TabItem {
  id: TabId;
  /** The tab's icon: a name of the shared table (`ICONS` in `@/components/ui`). */
  icon: IconName;
  href: ChromeHref;
  match: NavMatch;
  /** The switchable module this tab belongs to; none = always shown. */
  module?: ChromeModule;
}

/** Header pill nav, in the drawing's order (label: `header.nav.<id>`). */
export const NAV_ITEMS: readonly NavItem[] = [
  { id: "scanner", href: { pathname: ROUTES.landing }, match: "exact" },
  { id: "delivery", href: { pathname: ROUTES.delivery }, match: "prefix" },
  {
    id: "communities",
    href: { pathname: ROUTES.communities },
    match: "prefix",
    module: "communities",
  },
  // "Comment on vérifie": the landing's section (drawing: `#verif`), not a page.
  { id: "howWeVerify", href: { pathname: ROUTES.landing, hash: ANCHORS.verify }, match: "never" },
];

/**
 * Phone bottom tab bar, in the mobile drawing's order (label: `header.nav.<id>`, icon: the
 * mobile drawing's, by name). The "account" tab goes to the sign-in page for visitors (see
 * MobileTabBar).
 */
export const TAB_ITEMS: readonly TabItem[] = [
  { id: "scanner", icon: "search", href: { pathname: ROUTES.landing }, match: "exact" },
  {
    id: "communities",
    icon: "message",
    href: { pathname: ROUTES.communities },
    match: "prefix",
    module: "communities",
  },
  { id: "delivery", icon: "truck", href: { pathname: ROUTES.delivery }, match: "prefix" },
  { id: "account", icon: "user", href: { pathname: ROUTES.home }, match: "prefix" },
];

/** Footer principles, joined with `common.separator` (label: `footer.principles.<id>`). */
export const FOOTER_PRINCIPLES = ["evidence", "claims", "reply"] as const;

/**
 * The fact pages linked from the footer (label: `footer.links.<id>`): the same pages as the
 * drawings' footer line in the app (`@/features/info`); "Aide" goes where `helpHref()` says.
 */
export const FOOTER_LINKS = ["rules", "privacy", "help"] as const;
