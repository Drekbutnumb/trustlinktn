/**
 * The app frame's lists, as data (docs/design/home-desktop.dc.html: the left menu, the account
 * menu, the phone tab bar; the guest rail of dispute-desktop). Adding a menu item = one entry.
 *
 * One left menu on every page (decisions.md, "one left menu everywhere"): Accueil, Vérifier,
 * Mes litiges, Mes commandes (buyer) or Ma boutique (store), Messages, Communautés, Enregistrés,
 * Profil. A guest gets Accueil, Vérifier, Communautés and the two ways in.
 */
import type { IconName } from "@/components/ui";
import type { Counters } from "@/lib/api";
import { profileHref, ROUTES, settingsHref } from "@/lib/routes";

/** Who the frame is drawn for. */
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

/** Which number of `GET /me/counters` the item's badge shows (none = no badge). */
export type BadgeSource =
  "disputes_to_answer" | "orders_to_act" | "store_to_do" | "messages_unread" | "saved_unseen";

export interface MenuItem {
  id: MenuItemId;
  icon: IconName;
  /** Where it goes; `profile` is resolved from the nickname (see `menuHref`). */
  href: string;
  badge?: BadgeSource;
  /** Path prefixes that light this item (the page and its children). */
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
  // The drawing gives "Ma boutique" the same shield as "Vérifier".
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

/** The left menu of this audience, in the drawing's order; staff also get "Modération". */
export function menuFor(audience: FrameAudience, staff = false): MenuItem[] {
  const items = MENUS[audience].map((id) => ITEMS[id]);
  return staff && audience !== "guest" ? [...items, ITEMS.moderation] : items;
}

/** The phone's bottom bar (drawing `hm-tabbar`): Accueil, Vérifier, Réclamer, Communautés, Profil. */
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
  // A guest has no claim to file and no profile: the bar keeps the three open places.
  return audience === "guest" ? tabs.filter((t) => t.id !== "claim" && t.id !== "profile") : tabs;
}

/** The badge number of an item, or 0 (no badge) when there is none or nothing to do. */
export function badgeCount(item: { badge?: BadgeSource }, counters: Counters | null): number {
  if (!item.badge || !counters) return 0;
  const value = counters[item.badge];
  return typeof value === "number" && value > 0 ? value : 0;
}

/**
 * Where a menu entry goes for this account: "Profil" to the member's own profile (by her public
 * nickname, `handle`; an account without one goes to Paramètres > Compte, where she picks it: a
 * path is never built from a display name or a phone), "Ma boutique" to the new-store page while
 * the store is not verified (option A, decisions "Build section 0").
 */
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

/** Is `pathname` (locale-free) this item's page or one of its children? */
export function isCurrent(item: { match: readonly string[] }, pathname: string): boolean {
  return item.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** The account menu (opens upward from the account button). */
export type AccountActionId = "guide" | "settings" | "moderator" | "signOut";

export interface AccountAction {
  id: AccountActionId;
  icon: IconName;
  /** A link; `guide`, `moderator` and `signOut` are actions. */
  href?: string;
}

/**
 * "Guide de démarrage" opens the guide "Premiers pas" (`@/features/guide`, its words
 * `guide.menu`); "Contacter un modérateur" opens the ticket window (build map TKT-1).
 */
export const ACCOUNT_ACTIONS: readonly AccountAction[] = [
  { id: "guide", icon: "flag" },
  { id: "settings", icon: "sliders", href: ROUTES.settings },
  { id: "moderator", icon: "moderator" },
  { id: "signOut", icon: "leave" },
];

/** First letter of a nickname, for the round avatar ("@amira" -> "A"). */
export function initialOf(name: string | null | undefined): string {
  const letter = (name ?? "").replace(/^@/, "").trim().charAt(0);
  return letter ? letter.toLocaleUpperCase("fr") : "";
}
