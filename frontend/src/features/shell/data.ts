import type { IconName } from "@/components/ui";
import type { Counters } from "@/lib/api";
import { profileHref, ROUTES, settingsHref } from "@/lib/routes";

export type FrameAudience = "guest" | "buyer" | "store";

export type MenuItemId =
  | "home"
  | "check"
  | "disputes"
  | "orders"
  | "dashboard"
  | "messages"
  | "communities"
  | "saved"
  | "profile"
  | "moderation";

export type BadgeSource =
  "disputes_to_answer" | "orders_to_act" | "store_to_do" | "messages_unread" | "saved_unseen";

export interface MenuItem {
  id: MenuItemId;
  icon: IconName;
  href: string;
  badge?: BadgeSource;
  match: readonly string[];
}

const ITEMS: Record<MenuItemId, MenuItem> = {
  home: { id: "home", icon: "home", href: ROUTES.home, match: [ROUTES.home] },
  check: { id: "check", icon: "verify", href: ROUTES.check, match: [ROUTES.check] },
  disputes: {
    id: "disputes",
    icon: "claims",
    href: ROUTES.disputes,
    badge: "disputes_to_answer",
    match: [ROUTES.disputes],
  },
  orders: {
    id: "orders",
    icon: "orders",
    href: ROUTES.orders,
    badge: "orders_to_act",
    match: [ROUTES.orders, ROUTES.checkout],
  },
  dashboard: {
    id: "dashboard",
    icon: "verify",
    href: ROUTES.dashboard,
    badge: "store_to_do",
    match: [ROUTES.dashboard, ROUTES.setup],
  },
  messages: {
    id: "messages",
    icon: "chat",
    href: ROUTES.messages,
    badge: "messages_unread",
    match: [ROUTES.messages],
  },
  communities: {
    id: "communities",
    icon: "users",
    href: ROUTES.communities,
    match: [ROUTES.communities, "/posts"],
  },
  saved: {
    id: "saved",
    icon: "bookmark",
    href: ROUTES.saved,
    badge: "saved_unseen",
    match: [ROUTES.saved],
  },
  profile: { id: "profile", icon: "user", href: "/profile", match: ["/profile"] },
  moderation: {
    id: "moderation",
    icon: "moderator",
    href: ROUTES.moderation,
    match: [ROUTES.moderation],
  },
};

const MENUS: Record<FrameAudience, readonly MenuItemId[]> = {
  guest: ["home", "check", "communities"],
  buyer: ["home", "check", "disputes", "orders", "messages", "communities", "saved", "profile"],
  store: ["home", "check", "disputes", "dashboard", "messages", "communities", "saved", "profile"],
};

export function menuFor(audience: FrameAudience, staff = false): MenuItem[] {
  const items = MENUS[audience].map((id) => ITEMS[id]);
  return staff && audience !== "guest" ? [...items, ITEMS.moderation] : items;
}

export type TabId = "home" | "check" | "claim" | "communities" | "profile";

export interface TabItem {
  id: TabId;
  icon: IconName;
  href: string;
  match: readonly string[];
}

export function tabsFor(audience: FrameAudience): TabItem[] {
  const tabs: TabItem[] = [
    { id: "home", icon: "home", href: ROUTES.home, match: [ROUTES.home] },
    { id: "check", icon: "search", href: ROUTES.check, match: [ROUTES.check] },
    { id: "claim", icon: "plus", href: ROUTES.newClaim, match: [ROUTES.newClaim] },
    { id: "communities", icon: "users", href: ROUTES.communities, match: [ROUTES.communities] },
    { id: "profile", icon: "user", href: "/profile", match: ["/profile"] },
  ];
  return audience === "guest" ? tabs.filter((t) => t.id !== "claim" && t.id !== "profile") : tabs;
}

export function badgeCount(item: { badge?: BadgeSource }, counters: Counters | null): number {
  if (!item.badge || !counters) return 0;
  const value = counters[item.badge];
  return typeof value === "number" && value > 0 ? value : 0;
}

export function hrefFor(
  item: { id: string; href: string },
  account: { handle?: string | null; kind?: string } | null,
): string {
  if (item.id === "profile" && account) {
    return account.handle ? profileHref(account.handle) : settingsHref("account");
  }
  if (item.id === "dashboard" && account?.kind === "storeUnverified") return ROUTES.setup;
  return item.href;
}

export function isCurrent(item: { match: readonly string[] }, pathname: string): boolean {
  return item.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export type AccountActionId = "guide" | "settings" | "moderator" | "signOut";

export interface AccountAction {
  id: AccountActionId;
  icon: IconName;
  href?: string;
}

export const ACCOUNT_ACTIONS: readonly AccountAction[] = [
  { id: "guide", icon: "flag" },
  { id: "settings", icon: "sliders", href: ROUTES.settings },
  { id: "moderator", icon: "moderator" },
  { id: "signOut", icon: "leave" },
];

export function initialOf(name: string | null | undefined): string {
  const letter = (name ?? "").replace(/^@/, "").trim().charAt(0);
  return letter ? letter.toLocaleUpperCase("fr") : "";
}
