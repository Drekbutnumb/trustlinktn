// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { ANCHORS, isBuiltRoute, ROUTES, SETTINGS_SECTIONS } from "@/lib/routes";
import { APP_PAGES_DIR, appPagePaths } from "@/test/app-pages";

import { ACTION_ROUTES, actionHref, actionTarget, type ActionModules } from "../data";

/** The translation alone: which app page a backend route means, built or not. */
describe("actionTarget", () => {
  it("translates the help base's routes into the app's pages", () => {
    expect(actionTarget("/check")).toEqual({ pathname: "/" });
    expect(actionTarget("/check?tab=phone")).toEqual({ pathname: "/check" });
    expect(actionTarget("/check?tab=delivery")).toEqual({ pathname: "/delivery" });
    expect(actionTarget("/signin")).toEqual({ pathname: "/sign-in" });
    expect(actionTarget("/me")).toEqual({ pathname: "/home" });
    expect(actionTarget("/me/orders")).toEqual({ pathname: "/orders" });
    expect(actionTarget("/stores/verify")).toEqual({ pathname: "/setup" });
    expect(actionTarget("/claims/new")).toEqual({ pathname: "/disputes/new" });
    expect(actionTarget("/communities")).toEqual({ pathname: "/communities" });
    expect(actionTarget("/me/claims")).toEqual({ pathname: "/disputes" });
    expect(actionTarget("/me/claims-against")).toEqual({ pathname: "/disputes" });
    expect(actionTarget("/me/stores")).toEqual({ pathname: "/dashboard" });
    expect(actionTarget("/store/orders")).toEqual({ pathname: "/dashboard/orders" });
    expect(actionTarget("/store/card")).toEqual({
      pathname: "/dashboard/reputation",
      query: { sub: "card" },
    });
    expect(actionTarget("/notifications")).toEqual({ pathname: "/notifications" });
    expect(actionTarget("/moderation")).toEqual({ pathname: "/moderation" });
    expect(actionTarget("/help")).toEqual({ pathname: "/settings/help" });
  });

  it("sends 'Les niveaux expliqués' to the level map of the landing page", () => {
    expect(actionTarget("/help/tiers")).toEqual({ pathname: "/", hash: ANCHORS.verify });
  });

  it("keeps the query string of a route matched by its path", () => {
    expect(actionTarget("/claims/new?helper=1")).toEqual({
      pathname: "/disputes/new",
      query: { helper: "1" },
    });
    expect(actionTarget("/me/claims?status=open")).toEqual({
      pathname: "/disputes",
      query: { status: "open" },
    });
  });

  it("opens the claim window on the right target: the direction becomes `about`", () => {
    expect(actionTarget("/claims/new?direction=to_delivery")).toEqual({
      pathname: "/disputes/new",
      query: { about: "company" },
    });
    expect(actionTarget("/claims/new?direction=seller_to_buyer")).toEqual({
      pathname: "/disputes/new",
      query: { about: "buyer" },
    });
    expect(actionTarget("/claims/new?direction=buyer_to_seller&helper=1")).toEqual({
      pathname: "/disputes/new",
      query: { about: "store", helper: "1" },
    });
    // an unknown direction stays as it came; elsewhere `direction` means nothing special
    expect(actionTarget("/claims/new?direction=nowhere")).toEqual({
      pathname: "/disputes/new",
      query: { direction: "nowhere" },
    });
    expect(actionTarget("/me/claims?direction=to_delivery")).toEqual({
      pathname: "/disputes",
      query: { direction: "to_delivery" },
    });
  });

  it("has no page for the routes the app has no page for yet", () => {
    expect(actionTarget("/me/appeals")).toBeNull();
    expect(actionTarget("/store/photos")).toBeNull();
    // With a query string too.
    expect(actionTarget("/me/appeals?status=open")).toBeNull();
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
      // a route of ROUTES, or a tab / section under one (`dashboardHref`, `settingsHref`)
      const ok = known.has(found!.pathname) || isBuiltRoute(found!.pathname);
      expect(ok, `${route} -> ${found!.pathname}`).toBe(true);
    }
  });

  it("hands out a copy, so a caller cannot change the table", () => {
    expect(actionTarget("/check")).not.toBe(ACTION_ROUTES["/check"]);
    expect(actionTarget("/claims/new?helper=1")).not.toBe(ACTION_ROUTES["/claims/new"]);
    expect(actionHref("/check")).not.toBe(ACTION_ROUTES["/check"]);
    expect(actionTarget("/store/card")!.query).not.toBe(ACTION_ROUTES["/store/card"]!.query);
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
    const fixed = appPagePaths();
    expect(fixed.has(ROUTES.landing)).toBe(true);
    // the sections of Paramètres share one page folder (`settings/[section]`)
    const sections = existsSync(resolve(APP_PAGES_DIR, "(app)/settings/[section]/page.tsx"));
    const pages = {
      has: (pathname: string) =>
        fixed.has(pathname) ||
        (sections &&
          pathname.startsWith(`${ROUTES.settings}/`) &&
          (SETTINGS_SECTIONS as readonly string[]).includes(
            pathname.slice(ROUTES.settings.length + 1),
          )),
    };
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

  it("shows the buttons of the pages that landed", () => {
    expect(actionHref("/help")).toEqual({ pathname: "/settings/help" });
    expect(actionHref("/store/orders")).toEqual({ pathname: "/dashboard/orders" });
    expect(actionHref("/notifications")).toEqual({ pathname: "/notifications" });
    expect(actionHref("/check?tab=delivery")).toEqual({ pathname: "/delivery" });
    expect(actionHref("/claims/new?direction=to_delivery")).toEqual({
      pathname: "/disputes/new",
      query: { about: "company" },
    });
  });

  it("hides the routes without an app page and the unknown ones", () => {
    expect(actionHref("/me/appeals")).toBeNull();
    expect(actionHref("/store/photos")).toBeNull();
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
