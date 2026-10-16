/**
 * The app's frame, from the website's (frontend/src/features/shell/data.ts):
 *
 * - the audience: guest / buyer / store (a store account, verified or not);
 * - the bottom bar of the website's phone drawing (`hm-tabbar`, words `shell.tabs`): Accueil, Vérifier, Réclamer,
 *   Communautés, Profil (a guest: Accueil, Vérifier, Communautés);
 * - the rest of the website's left menu (Mes litiges, Mes commandes or Ma boutique, Messages,
 *   Enregistrés, Paramètres, Modération for staff) lives in the Profil tab's account menu, after
 *   the notifications (the website's bell, in every page's title row).
 */
import type { IconName } from "@/components/ui";
import type { Me } from "@/lib/api";
import { profileHref, ROUTES, settingsHref } from "@/lib/routes";

export type Audience = "guest" | "buyer" | "store";

export function audienceOf(me: Me | null | undefined): Audience {
  if (!me) return "guest";
  return me.account_type === "store" || me.verified_store === true ? "store" : "buyer";
}

/**
 * Where "Profil" (her own profile) goes, as the website's `hrefFor`: her public page by her
 * nickname; an account without one opens Paramètres > Compte, where she picks it. A path is never
 * built from a display name or a phone. A guest has none.
 */
export function ownProfileHref(me: Pick<Me, "nickname"> | null | undefined): string | null {
  if (!me) return null;
  return me.nickname ? profileHref(me.nickname) : settingsHref("account");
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

/** The tab drawn as the raised red button in the middle of the bar: the main action, Réclamer. */
export const RAISED_TAB: TabId = "claim";

/**
 * The tabs that hide the bar while they are open: a form, where a tap on another tab would lose
 * the work (Réclamer: its own close button and the phone's back lead out of it).
 */
const BARLESS: ReadonlySet<string> = new Set<string>(["claim"]);

export function hidesTabBar(route: string | undefined): boolean {
  return route !== undefined && BARLESS.has(route);
}

/**
 * Screens shown as tabs without a button of their own in the bar: the home's other view, the
 * Marché (`/market`, a sibling of Litiges and Communautés in their view switch). The bar stays
 * under it and its title row is a tab's (assistant, bell); no tab of the bar is lit.
 */
export const VIEW_TABS = ["market"] as const;

/** Every screen of the tabs' layout, in its order: the bar's tabs, then the views. */
export const TAB_SCREENS: readonly string[] = [...TABS.map((t) => t.id), ...VIEW_TABS];

/**
 * Whether the bar has a raised button for this audience (a guest has no Réclamer): the room a tab
 * screen's footer keeps above the bar.
 */
export function hasRaisedTab(audience: Audience): boolean {
  return tabsFor(audience).some((t) => t.id === RAISED_TAB);
}

/** The account menu (the website's left menu minus the bottom bar), in the website's order. */
export type MenuId =
  | "notifications"
  | "disputes"
  | "orders"
  | "dashboard"
  | "messages"
  | "saved"
  | "settings"
  | "moderation";

/** A counter of `GET /me/counters` shown on a menu row (the website's `badge`, and the bell's). */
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
  /** The counter of `GET /me/counters` shown on it (the website's `badge`). */
  badge?: MenuBadge;
  /** Only the website has the page (the moderator pages): it opens there, in the browser. */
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
  // Moderator pages stay on the website (mobile/CLAUDE.md).
  moderation: { id: "moderation", icon: "moderator", href: ROUTES.moderation, web: true },
};

/** The website's left menu below the bottom bar: Mes litiges ... Paramètres, Modération for staff. */
export function menuFor(audience: Audience, staff: boolean): MenuItem[] {
  if (audience === "guest") return [];
  const ids: MenuId[] =
    audience === "store"
      ? ["disputes", "dashboard", "messages", "saved", "settings"]
      : ["disputes", "orders", "messages", "saved", "settings"];
  return [...ids, ...(staff ? (["moderation"] as const) : [])].map((id) => MENU[id]);
}

/**
 * The Profil tab's account menu: the notifications first (the website's bell, on top of every
 * page), then `menuFor`. A guest has none.
 */
export function hubMenuFor(audience: Audience, staff: boolean): MenuItem[] {
  if (audience === "guest") return [];
  return [MENU.notifications, ...menuFor(audience, staff)];
}

/** Where a menu row goes: a screen of the app, or a page of the website opened in the browser. */
export type MenuTarget = { kind: "app"; href: string } | { kind: "web"; url: string };

export function menuTarget(item: MenuItem, webOrigin: string): MenuTarget {
  return item.web
    ? { kind: "web", url: `${webOrigin.replace(/\/+$/, "")}${item.href}` }
    : { kind: "app", href: item.href };
}

/** Whether a badge's number is red (something waits for the reader), as on the website. */
export function badgeIsHot(badge: MenuBadge): boolean {
  return badge !== "saved_unseen";
}
