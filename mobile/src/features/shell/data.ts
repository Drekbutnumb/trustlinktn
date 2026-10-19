import type { IconName } from "@/components/ui";
import type { Me } from "@/lib/api";
import { profileHref, ROUTES, settingsHref } from "@/lib/routes";

export type Audience = "guest" | "buyer" | "store";

export function audienceOf(me: Me | null | undefined): Audience {
  if (!me) return "guest";
  return me.account_type === "store" || me.verified_store === true ? "store" : "buyer";
}

export function ownProfileHref(me: Pick<Me, "nickname"> | null | undefined): string | null {
  if (!me) return null;
  return me.nickname ? profileHref(me.nickname) : settingsHref("account");
}

export type TabId = "home" | "check" | "claim" | "communities" | "profile";

export interface TabItem {
  id: TabId;
  icon: IconName;
  route: `/(tabs)/${TabId}`;
}

const TABS: readonly TabItem[] = [
  { id: "home", icon: "home", route: "/(tabs)/home" },
  { id: "check", icon: "search", route: "/(tabs)/check" },
  { id: "claim", icon: "plus", route: "/(tabs)/claim" },
  { id: "communities", icon: "users", route: "/(tabs)/communities" },
  { id: "profile", icon: "user", route: "/(tabs)/profile" },
];

export function tabsFor(audience: Audience): TabItem[] {
  return audience === "guest"
    ? TABS.filter((t) => t.id !== "claim" && t.id !== "profile")
    : [...TABS];
}

export const RAISED_TAB: TabId = "claim";

const BARLESS: ReadonlySet<string> = new Set<string>(["claim"]);

export function hidesTabBar(route: string | undefined): boolean {
  return route !== undefined && BARLESS.has(route);
}

export const VIEW_TABS = ["market"] as const;

export const TAB_SCREENS: readonly string[] = [...TABS.map((t) => t.id), ...VIEW_TABS];

export function hasRaisedTab(audience: Audience): boolean {
  return tabsFor(audience).some((t) => t.id === RAISED_TAB);
}

export type MenuId =
  | "notifications"
  | "disputes"
  | "orders"
  | "dashboard"
  | "messages"
  | "saved"
  | "settings"
  | "moderation";

export type MenuBadge =
  | "notifications_unread"
  | "disputes_to_answer"
  | "orders_to_act"
  | "store_to_do"
  | "messages_unread"
  | "saved_unseen";

export interface MenuItem {
  id: MenuId;
  icon: IconName;
  href: string;
  badge?: MenuBadge;
  web?: true;
}

const MENU: Record<MenuId, MenuItem> = {
  notifications: {
    id: "notifications",
    icon: "bell",
    href: ROUTES.notifications,
    badge: "notifications_unread",
  },
  disputes: { id: "disputes", icon: "claims", href: "/disputes", badge: "disputes_to_answer" },
  orders: { id: "orders", icon: "orders", href: "/orders", badge: "orders_to_act" },
  dashboard: { id: "dashboard", icon: "verify", href: "/dashboard", badge: "store_to_do" },
  messages: { id: "messages", icon: "chat", href: "/messages", badge: "messages_unread" },
  saved: { id: "saved", icon: "bookmark", href: "/saved", badge: "saved_unseen" },
  settings: { id: "settings", icon: "sliders", href: "/settings" },
  moderation: { id: "moderation", icon: "moderator", href: ROUTES.moderation, web: true },
};

export function menuFor(audience: Audience, staff: boolean): MenuItem[] {
  if (audience === "guest") return [];
  const ids: MenuId[] =
    audience === "store"
      ? ["disputes", "dashboard", "messages", "saved", "settings"]
      : ["disputes", "orders", "messages", "saved", "settings"];
  return [...ids, ...(staff ? (["moderation"] as const) : [])].map((id) => MENU[id]);
}

export function hubMenuFor(audience: Audience, staff: boolean): MenuItem[] {
  if (audience === "guest") return [];
  return [MENU.notifications, ...menuFor(audience, staff)];
}

export type MenuTarget = { kind: "app"; href: string } | { kind: "web"; url: string };

export function menuTarget(item: MenuItem, webOrigin: string): MenuTarget {
  return item.web
    ? { kind: "web", url: `${webOrigin.replace(/\/+$/, "")}${item.href}` }
    : { kind: "app", href: item.href };
}

export function badgeIsHot(badge: MenuBadge): boolean {
  return badge !== "saved_unseen";
}
