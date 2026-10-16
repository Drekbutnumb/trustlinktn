/**
 * The app's frame, from the website's (frontend/src/features/shell/data.ts):
 *
 * - the audience: guest / buyer / store (a store account, verified or not);
 * - the bottom bar of the website's phone drawing (`hm-tabbar`, words `shell.tabs`): Accueil, Vérifier, Réclamer,
 *   Communautés, Profil (a guest: Accueil, Vérifier, Communautés);
 * - the rest of the website's left menu (Mes litiges, Mes commandes or Ma boutique, Messages,
 *   Enregistrés, Paramètres, Modération for staff) lives in the Profil tab's account menu.
 */
import type { IconName } from "@/components/ui";
import type { Me } from "@/lib/api";

export type Audience = "guest" | "buyer" | "store";

export function audienceOf(me: Me | null | undefined): Audience {
  if (!me) return "guest";
  return me.account_type === "store" || me.verified_store === true ? "store" : "buyer";
}

export type TabId = "home" | "check" | "claim" | "communities" | "profile";

export interface TabItem {
  id: TabId;
  icon: IconName;
  /** The word: `shell.tabs.<id>`, as on the website. */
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

/** The account menu (the website's left menu minus the bottom bar), in the website's order. */
export type MenuId =
  "disputes" | "orders" | "dashboard" | "messages" | "saved" | "settings" | "moderation";

export interface MenuItem {
  id: MenuId;
  icon: IconName;
  href: string;
  /** The counter of `GET /me/counters` shown on it (the website's `badge`). */
  badge?:
    "disputes_to_answer" | "orders_to_act" | "store_to_do" | "messages_unread" | "saved_unseen";
}

const MENU: Record<MenuId, MenuItem> = {
  disputes: { id: "disputes", icon: "claims", href: "/disputes", badge: "disputes_to_answer" },
  orders: { id: "orders", icon: "orders", href: "/orders", badge: "orders_to_act" },
  dashboard: { id: "dashboard", icon: "verify", href: "/dashboard", badge: "store_to_do" },
  messages: { id: "messages", icon: "chat", href: "/messages", badge: "messages_unread" },
  saved: { id: "saved", icon: "bookmark", href: "/saved", badge: "saved_unseen" },
  settings: { id: "settings", icon: "sliders", href: "/settings" },
  moderation: { id: "moderation", icon: "moderator", href: "/moderation" },
};

export function menuFor(audience: Audience, staff: boolean): MenuItem[] {
  if (audience === "guest") return [];
  const ids: MenuId[] =
    audience === "store"
      ? ["disputes", "dashboard", "messages", "saved", "settings"]
      : ["disputes", "orders", "messages", "saved", "settings"];
  return [...ids, ...(staff ? (["moderation"] as const) : [])].map((id) => MENU[id]);
}
