export const ROUTES = {
  landing: "/",
  signIn: "/sign-in",
  signUp: "/sign-up",
  verifyEmail: "/verify-email",

  home: "/home",
  check: "/check",
  disputes: "/disputes",
  newClaim: "/disputes/new",
  orders: "/orders",
  proofs: "/proofs",
  messages: "/messages",
  moderation: "/moderation",
  consoleSignIn: "/moderation/sign-in",
  consoleAccess: "/moderation/access",
  consoleStaff: "/moderation/staff",
  notifications: "/notifications",
  communities: "/communities",
  saved: "/saved",
  settings: "/settings",
  dashboard: "/dashboard",
  setup: "/setup",
  market: "/market",
  checkout: "/checkout",
  delivery: "/delivery",
  stores: "/stores",
  rules: "/rules",
  privacy: "/privacy",
  help: "/help",
  transparency: "/transparency",
} as const;

export type RouteName = keyof typeof ROUTES;
export type RoutePath = (typeof ROUTES)[RouteName];

export const ANCHORS = {
  verify: "verif",
} as const;

export type AnchorName = keyof typeof ANCHORS;
export type AnchorId = (typeof ANCHORS)[AnchorName];

export type LinkTarget = string | { pathname: string; hash?: string };

export function inPageHash(href: LinkTarget, pathname?: string): string | null {
  let targetPath: string;
  let hash: string;
  if (typeof href === "string") {
    const at = href.indexOf("#");
    if (at === -1) return null;
    targetPath = href.slice(0, at);
    hash = href.slice(at + 1);
  } else {
    targetPath = href.pathname;
    hash = href.hash?.replace(/^#/, "") ?? "";
  }
  if (hash === "") return null;
  if (targetPath === "") return `#${hash}`;
  if (pathname === undefined || targetPath.includes("?")) return null;
  return barePath(targetPath) === barePath(pathname) ? `#${hash}` : null;
}

function barePath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}

export const BUILT_ROUTES: ReadonlySet<RoutePath> = new Set<RoutePath>([
  ROUTES.landing,
  ROUTES.signIn,
  ROUTES.signUp,
  ROUTES.verifyEmail,
  ROUTES.home,
  ROUTES.setup,
  ROUTES.check,
  ROUTES.disputes,
  ROUTES.newClaim,
  ROUTES.market,
  ROUTES.dashboard,
  ROUTES.checkout,
  ROUTES.orders,
  ROUTES.proofs,
  ROUTES.messages,
  ROUTES.moderation,
  ROUTES.consoleSignIn,
  ROUTES.consoleAccess,
  ROUTES.consoleStaff,
  ROUTES.settings,
  ROUTES.saved,
  ROUTES.notifications,
  ROUTES.communities,
  ROUTES.delivery,
  ROUTES.stores,
  ROUTES.rules,
  ROUTES.privacy,
  ROUTES.help,
  ROUTES.transparency,
]);

export const DASHBOARD_TABS = [
  "today",
  "orders",
  "products",
  "analysis",
  "market",
  "delivery",
  "reputation",
  "settings",
  "stock",
  "releases",
  "inbox",
] as const;

export const SETTINGS_SECTIONS = [
  "account",
  "shop",
  "privacy",
  "notifications",
  "delivery",
  "selling",
  "security",
  "tickets",
  "help",
  "restrictions",
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const SUB_PAGES: Readonly<Record<string, readonly string[]>> = {
  [ROUTES.dashboard]: DASHBOARD_TABS,
  [ROUTES.settings]: SETTINGS_SECTIONS,
};

export function isBuiltRoute(pathname: string): boolean {
  if ((BUILT_ROUTES as ReadonlySet<string>).has(pathname)) return true;
  const at = pathname.lastIndexOf("/");
  if (at <= 0) return false;
  const children = SUB_PAGES[pathname.slice(0, at)];
  return children !== undefined && children.includes(pathname.slice(at + 1));
}

export function scanReportHref(input: string): string {
  return `${ROUTES.check}?q=${encodeURIComponent(input)}`;
}

export const RECEIPT_PARAM = "receipt";

export function addReceiptHref(input: string): string {
  return `${scanReportHref(input)}&${RECEIPT_PARAM}=1`;
}

export function deliveryCompanyHref(code: string): string {
  return `${ROUTES.delivery}?company=${encodeURIComponent(code)}`;
}

export function settingsHref(section: SettingsSection): string {
  return `${ROUTES.settings}/${section}`;
}

export function helpHref(signedIn: boolean): string {
  return signedIn ? settingsHref("help") : ROUTES.help;
}

export function dashboardHref(
  tab:
    | "today"
    | "orders"
    | "products"
    | "posts"
    | "analysis"
    | "market"
    | "delivery"
    | "reputation"
    | "settings"
    | "stock"
    | "releases"
    | "inbox",
): string {
  return `${ROUTES.dashboard}/${tab}`;
}

export function disputeHref(id: string): string {
  return `${ROUTES.disputes}/${encodeURIComponent(id)}`;
}

export function orderHref(id: string): string {
  return `${ROUTES.orders}/${encodeURIComponent(id)}`;
}

export function storeOrderHref(id: string): string {
  return `${orderHref(id)}?as=store`;
}

export function storeHref(slug: string): string {
  return `${ROUTES.stores}/${encodeURIComponent(slug)}`;
}

export function profileHref(nickname: string): string {
  return `/profile/${encodeURIComponent(nickname.replace(/^@/, ""))}`;
}

export function postHref(id: string): string {
  return `/posts/${encodeURIComponent(id)}`;
}

export function productHref(id: string): string {
  return `/products/${encodeURIComponent(id)}`;
}

export function checkoutHref(storeProfileId: string): string {
  return `${ROUTES.checkout}?store=${encodeURIComponent(storeProfileId)}`;
}

export function sharedReportHref(code: string): string {
  return `${ROUTES.check}/s/${encodeURIComponent(code)}`;
}

export function trustCardHref(slug: string): string {
  return `/c/${encodeURIComponent(slug)}`;
}

export function receiptHref(number: string): string {
  return `/r/${encodeURIComponent(number)}`;
}

export function orderLinkHref(token: string): string {
  return `/o/${encodeURIComponent(token)}`;
}

export function moderationHref(
  section:
    | "claims"
    | "evidence"
    | "appeals"
    | "tickets"
    | "users"
    | "community"
    | "market"
    | "reviews"
    | "stores"
    | "identity"
    | "buyer-reports"
    | "staff"
    | "ai"
    | "system",
  id?: string,
): string {
  return id
    ? `${ROUTES.moderation}/${section}/${encodeURIComponent(id)}`
    : `${ROUTES.moderation}/${section}`;
}
