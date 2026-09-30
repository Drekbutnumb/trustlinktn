// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { ANCHORS, isBuiltRoute, ROUTES } from "@/lib/routes";
import { appPagePaths } from "@/test/app-pages";

import { ACTION_ROUTES, actionHref, actionTarget, type ActionModules } from "../data";

/** The translation alone: which app page a backend route means, built or not. */
describe("actionTarget", () => {
  it("translates the help base's routes into the app's pages", () => {
    expect(actionTarget("/check")).toEqual({ pathname: "/" });
    expect(actionTarget("/check?tab=phone")).toEqual({ pathname: "/check-number" });
    expect(actionTarget("/check?tab=delivery")).toEqual({ pathname: "/delivery" });
    expect(actionTarget("/signin")).toEqual({ pathname: "/sign-in" });
    expect(actionTarget("/me")).toEqual({ pathname: "/account" });
    expect(actionTarget("/me/orders")).toEqual({ pathname: "/orders" });
    expect(actionTarget("/stores/verify")).toEqual({ pathname: "/store/verification" });
    expect(actionTarget("/claims/new")).toEqual({ pathname: "/claims/new" });
    expect(actionTarget("/communities")).toEqual({ pathname: "/communities" });
  });

  it("sends 'Les niveaux expliqués' to the level map of the landing page", () => {
    expect(actionTarget("/help/tiers")).toEqual({ pathname: "/", hash: ANCHORS.verify });
  });

  it("keeps the query string of a route matched by its path", () => {
    expect(actionTarget("/claims/new?helper=1")).toEqual({
      pathname: "/claims/new",
      query: { helper: "1" },
    });
    expect(actionTarget("/claims/new?direction=to_delivery")).toEqual({
      pathname: "/claims/new",
      query: { direction: "to_delivery" },
    });
    expect(actionTarget("/claims/new?direction=seller_to_buyer")).toEqual({
      pathname: "/claims/new",
      query: { direction: "seller_to_buyer" },
    });
  });

  it("has no page for the routes the app has no route for yet", () => {
    expect(actionTarget("/help")).toBeNull();
    expect(actionTarget("/me/claims")).toBeNull();
    expect(actionTarget("/me/claims-against")).toBeNull();
    expect(actionTarget("/notifications")).toBeNull();
    expect(actionTarget("/store/orders")).toBeNull();
    expect(actionTarget("/moderation")).toBeNull();
    // With a query string too.
    expect(actionTarget("/me/claims?status=open")).toBeNull();
  });

  it("has no page for routes the table does not know, whatever their shape", () => {
    expect(actionTarget("/nowhere")).toBeNull();
    expect(actionTarget("")).toBeNull();
    expect(actionTarget("https://example.test/check")).toBeNull();
    // Object.prototype names are not routes.
    expect(actionTarget("constructor")).toBeNull();
    expect(actionTarget("/toString")).toBeNull();
  });

  it("tolerates a trailing slash, a missing leading slash and spaces", () => {
    expect(actionTarget("/check/")).toEqual({ pathname: "/" });
    expect(actionTarget("check")).toEqual({ pathname: "/" });
    expect(actionTarget("  /signin  ")).toEqual({ pathname: "/sign-in" });
  });

  it("only points at pages of the app (paths spelled in @/lib/routes, never here)", () => {
    const known = new Set<string>(Object.values(ROUTES));
    for (const [route, target] of Object.entries(ACTION_ROUTES)) {
      if (target === null) continue;
      const found = actionTarget(route);
      expect(found, route).not.toBeNull();
      expect(known.has(found!.pathname), `${route} -> ${found!.pathname}`).toBe(true);
    }
  });

  it("hands out a copy, so a caller cannot change the table", () => {
    expect(actionTarget("/check")).not.toBe(ACTION_ROUTES["/check"]);
    expect(actionTarget("/claims/new?helper=1")).not.toBe(ACTION_ROUTES["/claims/new"]);
    expect(actionHref("/check")).not.toBe(ACTION_ROUTES["/check"]);
  });
});

/**
 * The button: shown only when its page exists, so it never opens the 404 page. The
 * switchable modules are all on here: what changes when one is off is in
 * actionModules.test.tsx.
 */
describe("actionHref", () => {
  const MODULES_ON: ActionModules = { communities: true };

  it("shows the actions of the landing page, which is always built", () => {
    expect(actionHref("/check")).toEqual({ pathname: "/" });
    expect(actionHref("/check/")).toEqual({ pathname: "/" });
    expect(actionHref("/help/tiers")).toEqual({ pathname: "/", hash: ANCHORS.verify });
  });

  it("is the translation when the page is built, nothing when it is not", () => {
    const routes = [
      ...Object.keys(ACTION_ROUTES),
      "/claims/new?helper=1",
      "/claims/new?direction=to_delivery",
      "/me/claims?status=open",
      "  /signin  ",
      "/nowhere",
      "",
    ];
    for (const route of routes) {
      const target = actionTarget(route);
      const expected = target && isBuiltRoute(target.pathname) ? target : null;
      expect(actionHref(route, MODULES_ON), route).toEqual(expected);
    }
  });

  it("never offers a button whose page folder does not exist (it would open the 404 page)", () => {
    const pages = appPagePaths();
    expect(pages.has(ROUTES.home)).toBe(true);
    const shown = Object.keys(ACTION_ROUTES).flatMap((route) => {
      const href = actionHref(route, MODULES_ON);
      return href ? [{ route, pathname: href.pathname }] : [];
    });
    expect(shown.length).toBeGreaterThan(0);
    const broken = shown.filter(({ pathname }) => !pages.has(pathname));
    expect(broken).toEqual([]);
    // And the other way round: a page that exists is not kept hidden.
    const hidden = Object.keys(ACTION_ROUTES).filter((route) => {
      const target = actionTarget(route);
      return (
        target !== null && pages.has(target.pathname) && actionHref(route, MODULES_ON) === null
      );
    });
    expect(hidden).toEqual([]);
  });

  it("hides the routes without an app route and the unknown ones", () => {
    expect(actionHref("/help")).toBeNull();
    expect(actionHref("/moderation")).toBeNull();
    expect(actionHref("/me/claims?status=open")).toBeNull();
    expect(actionHref("/nowhere")).toBeNull();
    expect(actionHref("")).toBeNull();
    expect(actionHref("constructor")).toBeNull();
  });
});

/**
 * The backend's help base is the source of the routes: every action it can emit must be
 * a line of the table (a page, or `null` while there is none), so a new backend action
 * shows up here instead of as a 404 during a demo. Skipped when the backend checkout is
 * not beside the frontend.
 */
describe("help base coverage", () => {
  // Vitest runs from frontend/ (vitest.config.mts); the backend checkout sits beside it.
  const kbPath = resolve(process.cwd(), "../backend/app/services/ai/data/help_kb.json");

  it.skipIf(!existsSync(kbPath))("every action route of help_kb.json is in ACTION_ROUTES", () => {
    const kb = JSON.parse(readFileSync(kbPath, "utf8")) as {
      actions: Record<string, { route: string }>;
    };
    const routes = Object.values(kb.actions).map((action) => action.route);
    expect(routes.length).toBeGreaterThan(0);
    const missing = routes.filter((route) => {
      const pathname = route.split("?")[0];
      return !(route in ACTION_ROUTES) && !(pathname in ACTION_ROUTES);
    });
    expect(missing).toEqual([]);
  });
});
