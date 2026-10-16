// SYNCED FROM frontend/src/lib/routes.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Every route of the web app, spelled once.
 *
 * English route names (CLAUDE.md "Frontend rules", docs/frontend-architecture.md section 2), the
 * same in every language: next-intl's `Link` adds the locale prefix (`/ar/sign-in`). Renaming a
 * route = editing this file and moving its page folder under src/app/[locale]/. Features pick
 * from here: their data files map actions to routes (chrome `NAV_ITEMS`, console `CONSOLE_ROUTES`,
 * roles `ROLE_ROUTES`) but never spell a path. `BUILT_ROUTES` below says which of these routes
 * have a page yet (docs/frontend-architecture.md section 15 lists who links to the others).
 *
 * Pages the backend links to (`/c/{slug}`, `/r/{number}`, `/o/{token}`, `/check/s/{code}`,
 * `/verify-email?token=`): the backend builds their links from `PUBLIC_BASE_URL`, the web app
 * serves them (`src/features/public-links`); the helpers at the bottom spell them once.
 */
export const ROUTES = {
  /** The landing page and its scanner (visitors). */
  landing: "/",
  /** OTP sign-in (api map 2.1, 4.1); `?next=<path>` brings the visitor back (src/lib/auth/guard.tsx). */
  signIn: "/sign-in",
  /** Account creation (api map 2.1, 4.1). */
  signUp: "/sign-up",
  /** The e-mail confirmation link (`?token=`, api map 4.0): the backend's e-mail opens it. */
  verifyEmail: "/verify-email",

  /* ---- the app (signed-in pages and their guest versions), inside the app frame ---- */
  /** "Accueil": the two feeds (Litiges, `?feed=community`) (drawing home-desktop). */
  home: "/home",
  /** "Vérifier": a store link or a number, the scan and the report (drawing verify-desktop).
   * A store link may travel as `?q=` (`checkReportHref()`); a number never does (api map 2.7). */
  check: "/check",
  /** "Mes litiges" (drawing disputes-desktop); one thread is `disputeHref(id)`. */
  disputes: "/disputes",
  /** The claim window, "Déposer une réclamation" (drawing claim-desktop, api map 5.4). */
  newClaim: "/disputes/new",
  /** "Mes commandes" (buyer, drawing orders-desktop, api map 5.6); one order is `orderHref(id)`. */
  orders: "/orders",
  /** "Mes preuves": the proof locker and the in-app recorder (no drawing; project-context 14). */
  proofs: "/proofs",
  /** Conversations (drawing messages-desktop). */
  messages: "/messages",
  moderation: "/moderation",
  /** Every notification ("Voir toutes les notifications" under the bell, e-mails, push notices). */
  notifications: "/notifications",
  /** Communities (api map 3.7): merged into the home, so the page sends on to `?feed=community`
   * (`?community=<slug>` and `?subject=` kept; decisions "Communautés merged into the home"). */
  communities: "/communities",
  /** "Enregistrés" (drawing saved-desktop). */
  saved: "/saved",
  /** "Paramètres" (drawing settings-desktop). */
  settings: "/settings",
  /** "Ma boutique": the store's dashboard (drawing dashboard-desktop). */
  dashboard: "/dashboard",
  /** New store: verification window, lock, "Mise en route" (drawing start-desktop, api map 6.1). */
  setup: "/setup",
  /** The Marché feed (home-desktop, Marché view); one product is `productHref(id)`. */
  market: "/market",
  /** The ordering steps: basket, order slip (drawing order-desktop). */
  checkout: "/checkout",
  /** Delivery companies (api map 3.2). */
  delivery: "/delivery",
  /** The directory of verified stores (opt-in, both kinds side by side); one store is `storeHref(slug)`. */
  stores: "/stores",
  /** "Règles des litiges": how a dispute goes, its turns, public states, outcomes and appeals. */
  rules: "/rules",
  /** "Confidentialité": who sees what (originals, masked copies, numbers, records). */
  privacy: "/privacy",
  /** "Aide" for everyone (the help topics); signed in, the footer's "Aide" is `settingsHref("help")`. */
  help: "/help",
} as const;

export type RouteName = keyof typeof ROUTES;
export type RoutePath = (typeof ROUTES)[RouteName];

/**
 * In-page anchors other places link to, spelled once: the value is the `id` of the section,
 * without `#`. The section takes it as its `id`; a link takes it as the `hash` of an i18n `Link`
 * href (`{ pathname: ROUTES.landing, hash: ANCHORS.verify }`) or as `#${ANCHORS.verify}` on the page
 * that holds the section. On that page the link must be a plain `<a href="#id">`, never the
 * router `Link`: see `inPageHash()` below.
 */
export const ANCHORS = {
  /**
   * "Comment on vérifie" on the landing page (the drawing links to `#verif`): the journey section,
   * which also holds the level map. Read by the header nav, the hero's scroll hint and
   * "Pourquoi ?" link, the assistant's "Les niveaux expliqués" action and the section itself.
   */
  verify: "verif",
} as const;

export type AnchorName = keyof typeof ANCHORS;
export type AnchorId = (typeof ANCHORS)[AnchorName];

/** Where a link goes: a path or `#hash` string, or the `{ pathname, hash }` of an i18n `Link`. */
export type LinkTarget = string | { pathname: string; hash?: string };

/**
 * `"#id"` when `href` points at a section of the page the visitor is already on, else `null`.
 *
 * Such a link must be a plain `<a href="#id">`, not the router `Link`: only the browser's own
 * fragment navigation moves the keyboard's starting point to the section, so the next Tab goes
 * on from there. The router scrolls but leaves focus on the link (now off screen), and the next
 * Tab jumps back up the page. Lenis still glides plain anchors (`anchors: true`).
 *
 * `pathname` is the current locale-free path (`usePathname()` from `@/i18n/navigation`); a bare
 * `"#id"` string is on the current page by definition and needs none.
 *
 *   const hash = inPageHash(item.href, pathname);
 *   return hash ? <a href={hash}>…</a> : <Link href={item.href}>…</Link>;
 */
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
  // A query changes the page content: leave those to the router.
  if (pathname === undefined || targetPath.includes("?")) return null;
  return barePath(targetPath) === barePath(pathname) ? `#${hash}` : null;
}

/** "/delivery/" -> "/delivery", "" -> "/". */
function barePath(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}

/**
 * The routes of `ROUTES` that have a page today (a `page.tsx` under src/app/[locale]/).
 *
 * A link the app itself decides to offer (the assistant's action buttons) asks `isBuiltRoute()`
 * first, so it never opens the 404 page. The links of the approved drawing (header, gates, role
 * cards) stay visible whatever this list says: docs/frontend-architecture.md section 15.
 *
 * When a page lands, add its route here: one line. `src/lib/__tests__/routes.test.ts` compares
 * this list with the page folders and fails while the two differ, in either direction.
 */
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
  ROUTES.settings,
  ROUTES.saved,
  ROUTES.notifications,
  ROUTES.communities,
  ROUTES.delivery,
  ROUTES.stores,
  ROUTES.rules,
  ROUTES.privacy,
  ROUTES.help,
]);

/** The tabs of "Ma boutique" that have a page (`/dashboard/<tab>`, drawing dashboard-desktop). */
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

/** The sections of "Paramètres" (`/settings/<section>`, drawing settings-desktop). */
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

/** The pages under a built route, by their parent: `/dashboard/<tab>`, `/settings/<section>`. */
const SUB_PAGES: Readonly<Record<string, readonly string[]>> = {
  [ROUTES.dashboard]: DASHBOARD_TABS,
  [ROUTES.settings]: SETTINGS_SECTIONS,
};

/**
 * Does this app path (locale-free, no query, no hash) have a page today? A route of
 * `BUILT_ROUTES`, or one tab of "Ma boutique" / one section of "Paramètres".
 */
export function isBuiltRoute(pathname: string): boolean {
  if ((BUILT_ROUTES as ReadonlySet<string>).has(pathname)) return true;
  const at = pathname.lastIndexOf("/");
  if (at <= 0) return false;
  const children = SUB_PAGES[pathname.slice(0, at)];
  return children !== undefined && children.includes(pathname.slice(at + 1));
}

/**
 * "Rapport complet" / permalink of a store scan: `/check?q=<store link>`. Store links are public,
 * so the link may travel in the query; phone numbers never do (api map 2.7), so callers only
 * pass store inputs.
 */
export function scanReportHref(input: string): string {
  return `${ROUTES.check}?q=${encodeURIComponent(input)}`;
}

/** The query key that opens "Ajouter une preuve d'achat" over a store's report. */
export const RECEIPT_PARAM = "receipt";

/**
 * "Ajouter une preuve d'achat" for a store bought from outside the Marché: its report with the
 * proof-of-purchase window open (`/check?q=<store link>&receipt=1`). Store links only.
 */
export function addReceiptHref(input: string): string {
  return `${scanReportHref(input)}&${RECEIPT_PARAM}=1`;
}

/** A delivery company's public page: `/delivery?company=<code>` (a code of `GET /reference` carriers). */
export function deliveryCompanyHref(code: string): string {
  return `${ROUTES.delivery}?company=${encodeURIComponent(code)}`;
}

/* ---- sections of a page (build map: `/settings/{section}`, `/dashboard/{tab}`) ---- */

/** One section of "Paramètres" (drawing settings-desktop): `tickets` holds "Contacter un modérateur". */
export function settingsHref(section: SettingsSection): string {
  return `${ROUTES.settings}/${section}`;
}

/**
 * Where "Aide" goes (the footer of the drawings, the site footer): Paramètres › Aide when signed
 * in, the public help page otherwise. One rule for every footer.
 */
export function helpHref(signedIn: boolean): string {
  return signedIn ? settingsHref("help") : ROUTES.help;
}

/** One tab of "Ma boutique" (drawing dashboard-desktop). */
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

/* ---- pages of one thing (ids and slugs are URL-safe: uuids, slugs, nicknames) ---- */

/** One dispute thread (drawing dispute-desktop). */
export function disputeHref(id: string): string {
  return `${ROUTES.disputes}/${encodeURIComponent(id)}`;
}

/** One order (drawing orders-desktop, the order window). */
export function orderHref(id: string): string {
  return `${ROUTES.orders}/${encodeURIComponent(id)}`;
}

/** One order of my store, in the store's view (`?as=store`): every link from "Ma boutique" says so,
 * or the page first asks the buyer's side and logs its 404. */
export function storeOrderHref(id: string): string {
  return `${orderHref(id)}?as=store`;
}

/** A store's public page (drawing store-desktop). */
export function storeHref(slug: string): string {
  return `${ROUTES.stores}/${encodeURIComponent(slug)}`;
}

/** A member's public profile (drawing profile-desktop); the "@" of a nickname is not in the URL. */
export function profileHref(nickname: string): string {
  return `/profile/${encodeURIComponent(nickname.replace(/^@/, ""))}`;
}

/** One community post (drawing post-desktop). */
export function postHref(id: string): string {
  return `/posts/${encodeURIComponent(id)}`;
}

/** One product of the Marché (the product window, drawing home-desktop). */
export function productHref(id: string): string {
  return `/products/${encodeURIComponent(id)}`;
}

/** The ordering page for one store of the basket (drawing order-desktop; opens in a new tab). */
export function checkoutHref(storeProfileId: string): string {
  return `${ROUTES.checkout}?store=${encodeURIComponent(storeProfileId)}`;
}

/* ---- pages behind links the backend sends (api map 1 "Pages the backend links to") ---- */

/** The neutral preview behind "Partager" on a store's report (`POST /lookup/store/share`). */
export function sharedReportHref(code: string): string {
  return `${ROUTES.check}/s/${encodeURIComponent(code)}`;
}

/** A store's trust card (api map 3.3): its link, QR code and story image open it. */
export function trustCardHref(slug: string): string {
  return `/c/${encodeURIComponent(slug)}`;
}

/** The receipt check (api map 3.5): the QR code printed on a receipt opens it. */
export function receiptHref(number: string): string {
  return `/r/${encodeURIComponent(number)}`;
}

/** The order of a WhatsApp message (api map 3.6): what the buyer opens to confirm or answer. */
export function orderLinkHref(token: string): string {
  return `/o/${encodeURIComponent(token)}`;
}

/** A moderator page: a section (`/moderation/claims`) or one item of it (`/moderation/claims/<id>`). */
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
    | "ai"
    | "system",
  id?: string,
): string {
  return id
    ? `${ROUTES.moderation}/${section}/${encodeURIComponent(id)}`
    : `${ROUTES.moderation}/${section}`;
}
