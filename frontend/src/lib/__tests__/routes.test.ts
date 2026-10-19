import { describe, expect, it } from "vitest";

import {
  ANCHORS,
  BUILT_ROUTES,
  DASHBOARD_TABS,
  inPageHash,
  isBuiltRoute,
  ROUTES,
  scanReportHref,
  SETTINGS_SECTIONS,
  storeOrderHref,
} from "@/lib/routes";
import { APP_PAGES_DIR, appPagePaths } from "@/test/app-pages";

describe("ANCHORS", () => {
  it("spells each in-page anchor once, as an element id (no #)", () => {
    expect(ANCHORS.verify).toBe("verif");
    for (const [name, id] of Object.entries(ANCHORS)) {
      expect(id, name).toMatch(/^[a-z][a-z0-9-]*$/);
    }
    expect(new Set(Object.values(ANCHORS)).size).toBe(Object.keys(ANCHORS).length);
  });
});

describe("inPageHash", () => {
  const verify = { pathname: ROUTES.landing, hash: ANCHORS.verify };

  it("gives the plain #hash for a section of the page the visitor is on", () => {
    expect(inPageHash("#verif")).toBe("#verif");
    expect(inPageHash("#verif", "/delivery")).toBe("#verif");
    expect(inPageHash(verify, "/")).toBe("#verif");
    expect(inPageHash("/#verif", "/")).toBe("#verif");
    expect(inPageHash({ pathname: "/delivery", hash: "#top" }, "/delivery/")).toBe("#top");
  });

  it("leaves a link to another page, or without a hash, to the router", () => {
    expect(inPageHash(verify, "/delivery")).toBeNull();
    expect(inPageHash("/#verif", "/delivery/colisexpress")).toBeNull();
    expect(inPageHash(verify)).toBeNull();
    expect(inPageHash({ pathname: ROUTES.landing }, "/")).toBeNull();
    expect(inPageHash(ROUTES.signUp, ROUTES.signUp)).toBeNull();
    expect(inPageHash("#", "/")).toBeNull();
    expect(inPageHash("/scan?q=x#facts", "/scan")).toBeNull();
  });
});

describe("ROUTES", () => {
  it("spells every path once: English, lowercase, absolute, locale-free, no trailing slash", () => {
    for (const [name, path] of Object.entries(ROUTES)) {
      expect(path, name).toMatch(/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/);
      expect(path, name).not.toMatch(/^\/(?:fr|ar|en)(?:\/|$)/);
    }
    expect(new Set(Object.values(ROUTES)).size).toBe(Object.keys(ROUTES).length);
  });

  it("builds the store scan permalink with the link encoded once", () => {
    expect(scanReportHref("tiktok.com/@bestdeals.tn.demo")).toBe(
      "/check?q=tiktok.com%2F%40bestdeals.tn.demo",
    );
    expect(scanReportHref("a b&c")).toBe("/check?q=a%20b%26c");
  });
});

describe("BUILT_ROUTES", () => {
  it("lists exactly the routes that have a page folder under src/app/[locale]", () => {
    const pages = appPagePaths();
    expect(pages.has(ROUTES.landing), `no page found under ${APP_PAGES_DIR}`).toBe(true);

    const withPage = Object.values(ROUTES)
      .filter((path) => pages.has(path))
      .sort();
    expect([...BUILT_ROUTES].sort()).toEqual(withPage);
  });

  it("answers for an app path, and only for a whole one", () => {
    expect(isBuiltRoute(ROUTES.landing)).toBe(true);
    for (const path of Object.values(ROUTES)) {
      expect(isBuiltRoute(path), path).toBe(BUILT_ROUTES.has(path));
    }
    expect(isBuiltRoute("/nowhere")).toBe(false);
    expect(isBuiltRoute("")).toBe(false);
    expect(isBuiltRoute("/?q=x")).toBe(false);
    expect(isBuiltRoute("/ar")).toBe(false);
  });

  it("also answers for a tab of Ma boutique and a section of Paramètres", () => {
    const pages = appPagePaths();
    for (const tab of DASHBOARD_TABS) {
      expect(pages.has(`${ROUTES.dashboard}/${tab}`), tab).toBe(true);
      expect(isBuiltRoute(`${ROUTES.dashboard}/${tab}`), tab).toBe(true);
    }
    for (const section of SETTINGS_SECTIONS) {
      expect(isBuiltRoute(`${ROUTES.settings}/${section}`), section).toBe(true);
    }
    expect(isBuiltRoute("/dashboard/nowhere")).toBe(false);
    expect(isBuiltRoute("/dashboard/products/x")).toBe(false);
    expect(isBuiltRoute("/settings/")).toBe(false);
    expect(isBuiltRoute("/orders/today")).toBe(false);
  });
});

describe("storeOrderHref", () => {
  it("opens an order of my store in the store's view at once", () => {
    expect(storeOrderHref("01a1-x")).toBe(`${ROUTES.orders}/01a1-x?as=store`);
  });
});
