import type { IconName } from "@/components/ui";
import { ANCHORS, ROUTES } from "@/lib/routes";

export type NavId = "scanner" | "delivery" | "communities" | "howWeVerify";
export type TabId = "scanner" | "communities" | "delivery" | "account";

export interface ChromeHref {
  pathname: string;
  hash?: string;
}

export type NavMatch = "exact" | "prefix" | "never";

export type ChromeModule = "communities";

export interface NavItem {
  id: NavId;
  href: ChromeHref;
  match: NavMatch;
  module?: ChromeModule;
}

export interface TabItem {
  id: TabId;
  icon: IconName;
  href: ChromeHref;
  match: NavMatch;
  module?: ChromeModule;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: "scanner", href: { pathname: ROUTES.landing }, match: "exact" },
  { id: "delivery", href: { pathname: ROUTES.delivery }, match: "prefix" },
  {
    id: "communities",
    href: { pathname: ROUTES.communities },
    match: "prefix",
    module: "communities",
  },
  { id: "howWeVerify", href: { pathname: ROUTES.landing, hash: ANCHORS.verify }, match: "never" },
];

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

export const FOOTER_PRINCIPLES = ["evidence", "claims", "reply"] as const;

export const FOOTER_LINKS = ["rules", "privacy", "transparency", "help"] as const;
