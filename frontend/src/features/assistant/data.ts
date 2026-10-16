import { ANCHORS, dashboardHref, isBuiltRoute, ROUTES, settingsHref } from "@/lib/routes";

import type { AssistantEngine } from "./types";

/**
 * The engines the backend can answer with (api map 11) and their message keys
 * under `assistant.engine.*`. Adding one = one item here + the three JSON files.
 */
export const ENGINES: readonly { code: AssistantEngine; labelKey: `engine.${AssistantEngine}` }[] =
  [
    { code: "internal", labelKey: "engine.internal" },
    { code: "external", labelKey: "engine.external" },
    { code: "rules", labelKey: "engine.rules" },
  ];

export function engineLabelKey(code: AssistantEngine): `engine.${AssistantEngine}` | null {
  return ENGINES.find((e) => e.code === code)?.labelKey ?? null;
}

/* ------------------------------------------------------------------ */
/* Action buttons: backend route -> app page                            */
/* ------------------------------------------------------------------ */

/** An `href` for the i18n `Link`: the app path, its query and hash (next-intl localises the path). */
export interface ActionHref {
  pathname: string;
  query?: Record<string, string>;
  hash?: string;
}

/**
 * Where an answer's action buttons go (`actions[].route`, api map 11.1).
 *
 * The backend's help base (backend/app/services/ai/data/help_kb.json, `actions.*.route`)
 * names its routes after the API (`/check`, `/signin`, `/me/orders`...); the web app names
 * its pages in English (`@/lib/routes`, docs/frontend-architecture.md section 15). This
 * table translates one into the other.
 *
 * Key = the route exactly as the backend sends it. Value = the app page it means (from
 * `ROUTES` or its helpers `dashboardHref()` / `settingsHref()`, never a spelled path), or
 * `null` when the app has no page for it yet. A route absent from the table has no page
 * either (`actionRoutes.test.ts` checks the help base against this table).
 *
 * The table only translates. Whether the button is shown is decided by `actionHref()`:
 * a page that is not built yet (`isBuiltRoute()` in `@/lib/routes`: `BUILT_ROUTES`, a tab of
 * Ma boutique, a section of Paramètres) would open the 404 page, so its button is hidden.
 * Nothing changes here when such a page lands: its route is added to `BUILT_ROUTES` and the
 * button appears. A line goes from `null` to a page only when the app gets one for it.
 *
 * A route is first looked up whole, then by its path with the query string kept: so
 * `/claims/new?helper=1` follows the `/claims/new` line and the claim form still receives
 * `helper=1`; the help base's `direction` becomes the claim window's `about`
 * (`DIRECTION_ABOUT`: `to_delivery` -> `about=company`).
 */
export const ACTION_ROUTES: Readonly<Record<string, ActionHref | null>> = {
  // The scanner is the landing page; a number is checked on its own page (api map 5.8),
  // delivery companies have theirs (api map 3.2).
  "/check": { pathname: ROUTES.landing },
  "/check?tab=phone": { pathname: ROUTES.check },
  "/check?tab=delivery": { pathname: ROUTES.delivery },
  "/claims/new": { pathname: ROUTES.newClaim },
  "/communities": { pathname: ROUTES.communities },
  "/signin": { pathname: ROUTES.signIn },
  // "Mon profil" / "Mon espace": the signed-in home (api map 5.1).
  "/me": { pathname: ROUTES.home },
  // "Mes commandes" (api map 5.6).
  "/me/orders": { pathname: ROUTES.orders },
  // Store ownership verification (api map 6.1).
  "/stores/verify": { pathname: ROUTES.setup },
  // "Les niveaux expliqués": the level map sits in the landing's "Comment on vérifie"
  // section, the same anchor the header's nav item links to (`ANCHORS` in `@/lib/routes`).
  "/help/tiers": { pathname: ROUTES.landing, hash: ANCHORS.verify },
  // "Aide" of Paramètres.
  "/help": { pathname: settingsHref("help") },
  // "Mes litiges" holds both sides: the claims she filed and the ones about her.
  "/me/claims": { pathname: ROUTES.disputes },
  "/me/claims-against": { pathname: ROUTES.disputes },
  // "Ma boutique" (a store not verified yet is sent on to the new-store page there).
  "/me/stores": { pathname: ROUTES.dashboard },
  "/notifications": { pathname: ROUTES.notifications },
  "/store/orders": { pathname: dashboardHref("orders") },
  "/store/card": { pathname: dashboardHref("reputation"), query: { sub: "card" } },
  // The moderator pages guard themselves (staff only).
  "/moderation": { pathname: ROUTES.moderation },
  // No page in the app for these yet (docs/frontend-architecture.md, section 15): hidden.
  "/me/appeals": null,
  "/store/photos": null,
};

/**
 * The claim form of the help base names who a claim is about by the claim type's direction
 * (`/claims/new?direction=to_delivery`); the claim window reads `?about=` (store, number,
 * company, buyer). Adding a direction = one entry.
 */
export const DIRECTION_ABOUT: Readonly<Record<string, string>> = {
  buyer_to_seller: "store",
  seller_to_buyer: "buyer",
  to_delivery: "company",
};

const ROUTE_TABLE = new Map(Object.entries(ACTION_ROUTES));

/** The modules the backend can switch off in `.env` (api map intro) that an action can open. */
export type ActionModule = "communities";

/**
 * Pages that belong to a switchable module: an action going there is shown only while the
 * module is on (`GET /community/reference` answering 404 = off, the button is hidden like
 * the header's link). Key = the app page (from `ROUTES`).
 */
export const MODULE_PAGES: Readonly<Record<string, ActionModule>> = {
  [ROUTES.communities]: "communities",
};

/** Which switchable modules are on (from the feature detection); a missing one counts as off. */
export type ActionModules = Readonly<Partial<Record<ActionModule, boolean>>>;

const NO_MODULES: ActionModules = {};
const MODULE_PAGE_TABLE = new Map(Object.entries(MODULE_PAGES));

function moduleIsOn(target: ActionHref, modules: ActionModules): boolean {
  const needed = MODULE_PAGE_TABLE.get(target.pathname);
  return needed === undefined || modules[needed] === true;
}

/** `/check?tab=phone#x` -> `["/check", "tab=phone"]` (a hash is dropped, a missing part is ""). */
function splitRoute(route: string): [pathname: string, search: string] {
  const [beforeHash] = route.split("#");
  const [pathname, ...searchParts] = beforeHash.split("?");
  return [pathname, searchParts.join("?")];
}

/** Leading slash, no trailing slash (`check/` -> `/check`, `/` stays). */
function normalizePathname(pathname: string): string {
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const trimmed = withSlash.replace(/\/+$/, "");
  return trimmed || "/";
}

function queryOf(search: string, pathname: string): Record<string, string> | undefined {
  if (!search) return undefined;
  const query: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(search)) {
    // The claim window: the help base's `direction` becomes the window's `about`.
    const about = DIRECTION_ABOUT[value];
    if (key === "direction" && pathname === ROUTES.newClaim && about) query.about = about;
    else query[key] = value;
  }
  return Object.keys(query).length > 0 ? query : undefined;
}

/**
 * The app page a backend action route means, built or not: the translation alone. `null`
 * for a route the table does not know or has no app route for. Buttons use `actionHref()`.
 */
export function actionTarget(route: string): ActionHref | null {
  const trimmed = route.trim();
  if (ROUTE_TABLE.has(trimmed)) {
    const target = ROUTE_TABLE.get(trimmed);
    return target ? copyOf(target) : null;
  }
  const [pathname, search] = splitRoute(trimmed);
  const target = ROUTE_TABLE.get(normalizePathname(pathname));
  if (!target) return null;
  const query = queryOf(search, target.pathname);
  return query ? { ...target, query: { ...target.query, ...query } } : copyOf(target);
}

/** A copy a caller may change without changing the table (its query too). */
function copyOf(target: ActionHref): ActionHref {
  return target.query ? { ...target, query: { ...target.query } } : { ...target };
}

/**
 * The `href` of an action button, or `null` when the button must not be shown: a route the
 * table does not know, one without an app route, one whose page is not built yet (it
 * would open the 404 page), or a page of a switchable module that `modules` does not say
 * is on (switched off, or not detected yet).
 */
export function actionHref(route: string, modules: ActionModules = NO_MODULES): ActionHref | null {
  const target = actionTarget(route);
  if (!target || !isBuiltRoute(target.pathname)) return null;
  return moduleIsOn(target, modules) ? target : null;
}
