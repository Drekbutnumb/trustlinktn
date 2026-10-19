import { ANCHORS, dashboardHref, isBuiltRoute, ROUTES, settingsHref } from "@/lib/routes";

import type { AssistantEngine } from "./types";

export const ENGINES: readonly { code: AssistantEngine; labelKey: `engine.${AssistantEngine}` }[] =
  [
    { code: "internal", labelKey: "engine.internal" },
    { code: "external", labelKey: "engine.external" },
    { code: "rules", labelKey: "engine.rules" },
  ];

export function engineLabelKey(code: AssistantEngine): `engine.${AssistantEngine}` | null {
  return ENGINES.find((e) => e.code === code)?.labelKey ?? null;
}

export interface ActionHref {
  pathname: string;
  query?: Record<string, string>;
  hash?: string;
}

export const ACTION_ROUTES: Readonly<Record<string, ActionHref | null>> = {
  "/check": { pathname: ROUTES.landing },
  "/check?tab=phone": { pathname: ROUTES.check },
  "/check?tab=delivery": { pathname: ROUTES.delivery },
  "/claims/new": { pathname: ROUTES.newClaim },
  "/communities": { pathname: ROUTES.communities },
  "/signin": { pathname: ROUTES.signIn },
  "/me": { pathname: ROUTES.home },
  "/me/orders": { pathname: ROUTES.orders },
  "/stores/verify": { pathname: ROUTES.setup },
  "/help/tiers": { pathname: ROUTES.landing, hash: ANCHORS.verify },
  "/help": { pathname: settingsHref("help") },
  "/me/claims": { pathname: ROUTES.disputes },
  "/me/claims-against": { pathname: ROUTES.disputes },
  "/me/stores": { pathname: ROUTES.dashboard },
  "/notifications": { pathname: ROUTES.notifications },
  "/store/orders": { pathname: dashboardHref("orders") },
  "/store/card": { pathname: dashboardHref("reputation"), query: { sub: "card" } },
  "/moderation": { pathname: ROUTES.moderation },
  "/me/appeals": null,
  "/store/photos": null,
};

export const DIRECTION_ABOUT: Readonly<Record<string, string>> = {
  buyer_to_seller: "store",
  seller_to_buyer: "buyer",
  to_delivery: "company",
};

const ROUTE_TABLE = new Map(Object.entries(ACTION_ROUTES));

export type ActionModule = "communities";

export const MODULE_PAGES: Readonly<Record<string, ActionModule>> = {
  [ROUTES.communities]: "communities",
};

export type ActionModules = Readonly<Partial<Record<ActionModule, boolean>>>;

const NO_MODULES: ActionModules = {};
const MODULE_PAGE_TABLE = new Map(Object.entries(MODULE_PAGES));

function moduleIsOn(target: ActionHref, modules: ActionModules): boolean {
  const needed = MODULE_PAGE_TABLE.get(target.pathname);
  return needed === undefined || modules[needed] === true;
}

function splitRoute(route: string): [pathname: string, search: string] {
  const [beforeHash] = route.split("#");
  const [pathname, ...searchParts] = beforeHash.split("?");
  return [pathname, searchParts.join("?")];
}

function normalizePathname(pathname: string): string {
  const withSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const trimmed = withSlash.replace(/\/+$/, "");
  return trimmed || "/";
}

function queryOf(search: string, pathname: string): Record<string, string> | undefined {
  if (!search) return undefined;
  const query: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(search)) {
    const about = DIRECTION_ABOUT[value];
    if (key === "direction" && pathname === ROUTES.newClaim && about) query.about = about;
    else query[key] = value;
  }
  return Object.keys(query).length > 0 ? query : undefined;
}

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

function copyOf(target: ActionHref): ActionHref {
  return target.query ? { ...target, query: { ...target.query } } : { ...target };
}

export function actionHref(route: string, modules: ActionModules = NO_MODULES): ActionHref | null {
  const target = actionTarget(route);
  if (!target || !isBuiltRoute(target.pathname)) return null;
  return moduleIsOn(target, modules) ? target : null;
}
