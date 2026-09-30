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
 * Pages the backend links to (`/c/{slug}`, `/r/{number}`, `/o/{token}`) are built by the backend
 * and are not listed here.
 */
export const ROUTES = {
  /** The landing page and its scanner. */
  home: "/",
  /** OTP sign-in (api map 2.1, 4.1); `?next=<path>` brings the visitor back (src/lib/auth/guard.tsx). */
  signIn: "/sign-in",
  /** Account creation (api map 2.1, 4.1). */
  signUp: "/sign-up",
  /** "Mon espace": the signed-in home (api map 5.1). */
  account: "/account",
  /** Delivery companies (api map 3.2). */
  delivery: "/delivery",
  /** Communities (api map 3.7). */
  communities: "/communities",
  /** Buyer: "Vérifier un numéro" (api map 5.8). The number is typed there, never carried in the URL. */
  checkNumber: "/check-number",
  /** My orders, "Vous avez commandé ici ? Ajoutez votre reçu" (api map 5.6). */
  orders: "/orders",
  /** File a claim, "Déposez une réclamation" / "Envoyer une capture" (api map 5.4). */
  newClaim: "/claims/new",
  /** The full scanner page; `scanReportHref()` adds the store link. */
  scan: "/scan",
  /** Store ownership verification, inside the account (api map 6.1). */
  storeVerification: "/store/verification",
} as const;

export type RouteName = keyof typeof ROUTES;
export type RoutePath = (typeof ROUTES)[RouteName];

/**
 * In-page anchors other places link to, spelled once: the value is the `id` of the section,
 * without `#`. The section takes it as its `id`; a link takes it as the `hash` of an i18n `Link`
 * href (`{ pathname: ROUTES.home, hash: ANCHORS.verify }`) or as `#${ANCHORS.verify}` on the page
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
  ROUTES.home,
  ROUTES.signIn,
  ROUTES.signUp,
]);

/** Does this app path (locale-free, no query, no hash) have a page today? */
export function isBuiltRoute(pathname: string): boolean {
  return (BUILT_ROUTES as ReadonlySet<string>).has(pathname);
}

/**
 * "Rapport complet" / permalink of a store scan: `/scan?q=<store link>`. Store links are public,
 * so the link may travel in the query; phone numbers never do (api map 2.7), so callers only
 * pass store inputs.
 */
export function scanReportHref(input: string): string {
  return `${ROUTES.scan}?q=${encodeURIComponent(input)}`;
}
