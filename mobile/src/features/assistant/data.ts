import { dashboardHref, ROUTES, settingsHref } from "@/lib/routes";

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

export const TOPICS_SHOWN = 5;

export const PROFILE_TAB = "/profile";

export type ActionTarget =
  | { kind: "app"; pathname: string; query?: Record<string, string> }
  | { kind: "web"; pathname: string; hash?: string };

const app = (pathname: string, query?: Record<string, string>): ActionTarget =>
  query ? { kind: "app", pathname, query } : { kind: "app", pathname };
const web = (pathname: string, hash?: string): ActionTarget =>
  hash ? { kind: "web", pathname, hash } : { kind: "web", pathname };

export const ACTION_ROUTES: Readonly<Record<string, ActionTarget | null>> = {
  "/check": app(ROUTES.check),
  "/check?tab=phone": app(ROUTES.check),
  "/check?tab=delivery": app(ROUTES.delivery),
  "/claims/new": app(ROUTES.newClaim),
  "/communities": app(ROUTES.communities),
  "/signin": app(ROUTES.signIn),
  "/me": app(PROFILE_TAB),
  "/me/orders": app(ROUTES.orders),
  "/me/claims": app(ROUTES.disputes),
  "/me/claims-against": app(ROUTES.disputes),
  "/notifications": app(ROUTES.notifications),
  "/stores/verify": app(ROUTES.setup),
  "/store/orders": app(dashboardHref("orders")),
  "/help/tiers": app("/how-we-verify"),
  "/moderation": web(ROUTES.moderation),
  "/help": app(settingsHref("help")),
  "/me/stores": app(ROUTES.dashboard),
  "/store/card": app(dashboardHref("reputation"), { sub: "card" }),
  "/me/appeals": null,
  "/store/photos": null,
};

const ROUTE_TABLE = new Map(Object.entries(ACTION_ROUTES));

export type ActionModule = "communities";

export const MODULE_PAGES: Readonly<Record<string, ActionModule>> = {
  [ROUTES.communities]: "communities",
};

export type ActionModules = Readonly<Partial<Record<ActionModule, boolean>>>;

const MODULE_PAGE_TABLE = new Map(Object.entries(MODULE_PAGES));

function splitRoute(route: string): [pathname: string, search: string] {
  const [beforeHash = ""] = route.split("#");
  const [pathname = "", ...searchParts] = beforeHash.split("?");
  return [pathname, searchParts.join("?")];
}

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
    } catch {}
  }
  return Object.keys(query).length > 0 ? query : undefined;
}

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

export type ActionLink = { kind: "app"; href: string } | { kind: "web"; path: string };

export interface ActionContext {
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

export type RoutePattern = readonly string[];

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

export function routeExists(patterns: readonly RoutePattern[], pathname: string): boolean {
  const segments = normalizePathname(pathname).split("/").filter(Boolean);
  return patterns.some(
    (pattern) =>
      pattern.length === segments.length &&
      pattern.every((p, i) => p === segments[i] || isDynamic(p)),
  );
}

export const ASSISTANT_ROUTE = "/assistant";

export function assistantHref(from?: string | null): string {
  const path = from?.split(/[?#]/, 1)[0];
  if (!path || path === ASSISTANT_ROUTE) return ASSISTANT_ROUTE;
  return `${ASSISTANT_ROUTE}?from=${encodeURIComponent(path)}`;
}
