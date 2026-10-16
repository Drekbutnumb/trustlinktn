/**
 * The assistant's data on the phone: who answered (engines), where an answer's action buttons
 * go (backend route -> the app's screen, or the website for pages the app does not have), and
 * which screens the app has today (from Expo Router's own route tree).
 *
 * Website: frontend/src/features/assistant/data.ts (`ACTION_ROUTES`, `actionTarget`,
 * `actionHref`, `MODULE_PAGES`). The phone keeps its rules: a route without a screen, or a screen
 * of a switchable module that is off, shows no button. Lists are data: one item = one line.
 */
import { dashboardHref, ROUTES, settingsHref } from "@/lib/routes";

import type { AssistantEngine } from "./types";

/* ------------------------------------------------------------------ */
/* Engines                                                              */
/* ------------------------------------------------------------------ */

/** The engines the backend can answer with and their words under `assistant.engine.*`. */
export const ENGINES: readonly { code: AssistantEngine; labelKey: `engine.${AssistantEngine}` }[] =
  [
    { code: "internal", labelKey: "engine.internal" },
    { code: "external", labelKey: "engine.external" },
    { code: "rules", labelKey: "engine.rules" },
  ];

export function engineLabelKey(code: AssistantEngine): `engine.${AssistantEngine}` | null {
  return ENGINES.find((e) => e.code === code)?.labelKey ?? null;
}

/** How many help topics the empty chat offers as chips (the rest: "Toutes les questions"). */
export const TOPICS_SHOWN = 5;

/* ------------------------------------------------------------------ */
/* Action buttons: backend route -> app screen (or the website)         */
/* ------------------------------------------------------------------ */

/** The Profil tab: the phone's account hub ("Mon profil"; the website sends it to its home). */
export const PROFILE_TAB = "/profile";

/** Where a button goes: a screen of the app, or a page of the website (opened in the browser). */
export type ActionTarget =
  | { kind: "app"; pathname: string; query?: Record<string, string> }
  | { kind: "web"; pathname: string; hash?: string };

const app = (pathname: string, query?: Record<string, string>): ActionTarget =>
  query ? { kind: "app", pathname, query } : { kind: "app", pathname };
const web = (pathname: string, hash?: string): ActionTarget =>
  hash ? { kind: "web", pathname, hash } : { kind: "web", pathname };

/**
 * Key = the route exactly as the backend sends it (backend/app/services/ai/data/help_kb.json,
 * `actions.*.route`). Value = the phone screen it means, a website page for what stays on the
 * website (the moderator pages), or `null` when neither has a page. A route is first looked up
 * whole, then by its path with the query kept, so
 * `/claims/new?direction=to_delivery` follows `/claims/new` and the claim flow receives it.
 * Whether the button shows is `actionLink()`'s call (screen built, module on).
 */
export const ACTION_ROUTES: Readonly<Record<string, ActionTarget | null>> = {
  // The scanner is the Vérifier tab (the website: its landing page).
  "/check": app(ROUTES.check),
  "/check?tab=phone": app(ROUTES.check),
  // The delivery companies, as on the website (/delivery).
  "/check?tab=delivery": app(ROUTES.delivery),
  "/claims/new": app(ROUTES.newClaim),
  "/communities": app(ROUTES.communities),
  "/signin": app(ROUTES.signIn),
  "/me": app(PROFILE_TAB),
  "/me/orders": app(ROUTES.orders),
  // "Mes litiges" holds the claims I filed and the ones about me.
  "/me/claims": app(ROUTES.disputes),
  "/me/claims-against": app(ROUTES.disputes),
  "/notifications": app(ROUTES.notifications),
  // Store ownership verification ("Mise en route"): shown once the app has the screen.
  "/stores/verify": app(ROUTES.setup),
  // "Ma boutique › Commandes": shown once the app has the screen.
  "/store/orders": app(dashboardHref("orders")),
  // "Les niveaux expliqués": the app's own « Comment on vérifie » (the website's landing section
  // `#verif`: the five steps, the public states and the level map), `/how-we-verify`.
  "/help/tiers": app("/how-we-verify"),
  // Moderator pages stay on the website (mobile/CLAUDE.md).
  "/moderation": web(ROUTES.moderation),
  // Paramètres › Aide, "Ma boutique" and its trust card, as on the website.
  "/help": app(settingsHref("help")),
  "/me/stores": app(ROUTES.dashboard),
  "/store/card": app(dashboardHref("reputation"), { sub: "card" }),
  // No page anywhere yet: always hidden.
  "/me/appeals": null,
  "/store/photos": null,
};

const ROUTE_TABLE = new Map(Object.entries(ACTION_ROUTES));

/** The modules the backend can switch off that an action can open. */
export type ActionModule = "communities";

/** Screens of a switchable module: their button shows only while the module is on. */
export const MODULE_PAGES: Readonly<Record<string, ActionModule>> = {
  [ROUTES.communities]: "communities",
};

/** Which switchable modules are on (feature detection); a missing one counts as off. */
export type ActionModules = Readonly<Partial<Record<ActionModule, boolean>>>;

const MODULE_PAGE_TABLE = new Map(Object.entries(MODULE_PAGES));

/** `/check?tab=phone#x` -> `["/check", "tab=phone"]`. */
function splitRoute(route: string): [pathname: string, search: string] {
  const [beforeHash = ""] = route.split("#");
  const [pathname = "", ...searchParts] = beforeHash.split("?");
  return [pathname, searchParts.join("?")];
}

/** Leading slash, no trailing slash (`check/` -> `/check`, `/` stays). */
function normalizePathname(pathname: string): string {
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return withSlash.replace(/\/+$/, "") || "/";
}

function queryOf(search: string): Record<string, string> | undefined {
  if (!search) return undefined;
  const query: Record<string, string> = {};
  for (const part of search.split("&")) {
    if (!part) continue;
    const [rawKey = "", ...rawValue] = part.split("=");
    try {
      const key = decodeURIComponent(rawKey.replace(/\+/g, " "));
      if (key) query[key] = decodeURIComponent(rawValue.join("=").replace(/\+/g, " "));
    } catch {
      // a malformed escape: that pair is dropped
    }
  }
  return Object.keys(query).length > 0 ? query : undefined;
}

/** The target a backend action route means, built or not; `null` = no page for it. */
export function actionTarget(route: string): ActionTarget | null {
  const trimmed = route.trim();
  if (ROUTE_TABLE.has(trimmed)) {
    const target = ROUTE_TABLE.get(trimmed);
    return target ? { ...target } : null;
  }
  const [pathname, search] = splitRoute(trimmed);
  const target = ROUTE_TABLE.get(normalizePathname(pathname));
  if (!target) return null;
  const query = target.kind === "app" ? queryOf(search) : undefined;
  return query && target.kind === "app"
    ? { ...target, query: { ...target.query, ...query } }
    : { ...target };
}

/** A button ready to be shown: an app href for the router, or a website path. */
export type ActionLink = { kind: "app"; href: string } | { kind: "web"; path: string };

export interface ActionContext {
  /** The app's screens (`appRoutePatterns()` of the sitemap); `null` = not known, all allowed. */
  routes: readonly RoutePattern[] | null;
  modules: ActionModules;
}

function hrefOf(pathname: string, query?: Record<string, string>): string {
  if (!query) return pathname;
  const search = Object.entries(query)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
  return search ? `${pathname}?${search}` : pathname;
}

/**
 * The button of an action, or `null` when it must not be shown: a route without a page, an app
 * screen the app does not have yet, or a screen of a module that is not known to be on.
 */
export function actionLink(route: string, context: ActionContext): ActionLink | null {
  const target = actionTarget(route);
  if (!target) return null;
  if (target.kind === "web") {
    return {
      kind: "web",
      path: target.hash ? `${target.pathname}#${target.hash}` : target.pathname,
    };
  }
  if (context.routes && !routeExists(context.routes, target.pathname)) return null;
  const needed = MODULE_PAGE_TABLE.get(target.pathname);
  if (needed !== undefined && context.modules[needed] !== true) return null;
  return { kind: "app", href: hrefOf(target.pathname, target.query) };
}

/* ------------------------------------------------------------------ */
/* The app's screens (Expo Router's sitemap)                            */
/* ------------------------------------------------------------------ */

/** One screen's path as segments; `[id]` matches any one segment. */
export type RoutePattern = readonly string[];

/** The part of Expo Router's `useSitemap()` node this reads. */
export interface SitemapNode {
  href: unknown;
  filename: string;
  isInternal: boolean;
  isGenerated: boolean;
  children: readonly SitemapNode[];
}

const isGroup = (segment: string) => /^\(.+\)$/.test(segment);
const isDynamic = (segment: string) => /^\[[^.\]][^\]]*\]$/.test(segment);
const isCatchAll = (segment: string) => segment.startsWith("[...");

function hrefString(href: unknown): string | null {
  if (typeof href === "string") return href;
  if (
    href &&
    typeof href === "object" &&
    typeof (href as { pathname?: unknown }).pathname === "string"
  ) {
    return (href as { pathname: string }).pathname;
  }
  return null;
}

/**
 * The screens of the route tree: its leaves without groups (`/(tabs)/home` -> `home`), leaving out
 * layouts, generated and internal routes (`_sitemap`, `+not-found`) and catch-alls (they match
 * everything, so a missing screen would look built).
 */
export function appRoutePatterns(root: SitemapNode | null): RoutePattern[] | null {
  if (!root) return null;
  const out: RoutePattern[] = [];
  const walk = (node: SitemapNode) => {
    if (node.children.length > 0) {
      node.children.forEach(walk);
      return;
    }
    if (node.isInternal || node.isGenerated) return;
    const base = node.filename.split("/").pop() ?? "";
    if (base.startsWith("_") || base.startsWith("+")) return;
    const href = hrefString(node.href);
    if (href === null) return;
    const segments = href
      .split(/[?#]/, 1)[0]!
      .split("/")
      .filter((s) => s && !isGroup(s));
    if (segments.some(isCatchAll)) return;
    out.push(segments);
  };
  walk(root);
  return out;
}

/** Does the app have a screen for this path (no query, no hash)? */
export function routeExists(patterns: readonly RoutePattern[], pathname: string): boolean {
  const segments = normalizePathname(pathname).split("/").filter(Boolean);
  return patterns.some(
    (pattern) =>
      pattern.length === segments.length &&
      pattern.every((p, i) => p === segments[i] || isDynamic(p)),
  );
}

/* ------------------------------------------------------------------ */
/* Doors                                                                */
/* ------------------------------------------------------------------ */

/** The assistant's own screen. */
export const ASSISTANT_ROUTE = "/assistant";

/** The link that opens the assistant from a screen: the screen's path goes along as `from`. */
export function assistantHref(from?: string | null): string {
  const path = from?.split(/[?#]/, 1)[0];
  if (!path || path === ASSISTANT_ROUTE) return ASSISTANT_ROUTE;
  return `${ASSISTANT_ROUTE}?from=${encodeURIComponent(path)}`;
}
