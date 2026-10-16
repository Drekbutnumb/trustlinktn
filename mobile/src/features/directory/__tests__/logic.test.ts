/**
 * The directory's phone rules (the route's keys, the sheet's count, the platforms, paging, each
 * card's page) and the website's rules it leans on (the tag, the name, where a card leads).
 */
import { describe, expect, it } from "@jest/globals";

import {
  appendCards,
  cardsToLookUp,
  pagesOf,
  paramOf,
  platformChoices,
  routeParamsOf,
  sheetFilters,
} from "../logic";
import { DEFAULT_SORT, SORTS } from "../web/data";
import { filtersOf, hrefOf, nameOf, NO_FILTERS, tagOf } from "../web/rules";

describe("the filters in the route", () => {
  it("write only what is set (the default order is left out)", () => {
    expect(routeParamsOf(NO_FILTERS)).toEqual({
      q: undefined,
      platform: undefined,
      community: undefined,
      sort: undefined,
    });
    expect(
      routeParamsOf({ q: "  chic ", platform: "instagram", community: "mode", sort: "followers" }),
    ).toEqual({ q: "chic", platform: "instagram", community: "mode", sort: "followers" });
  });

  it("round-trip through the website's reader", () => {
    const f = { q: "chic", platform: "trustlinktn", community: "mode", sort: "active" as const };
    const back = routeParamsOf(f);
    expect(filtersOf({ get: (k) => back[k as keyof typeof back] ?? null })).toEqual(f);
  });

  it("never sort by claims: an unknown order is the neutral default", () => {
    expect(SORTS).not.toContain("claims");
    expect(filtersOf({ get: (k) => (k === "sort" ? "claims" : null) }).sort).toBe(DEFAULT_SORT);
  });

  it("read one value of a route param", () => {
    expect(paramOf(undefined)).toBeNull();
    expect(paramOf("mode")).toBe("mode");
    expect(paramOf(["a", "b"])).toBe("a");
  });

  it("count the sheet's filters (the search stays on the screen)", () => {
    expect(sheetFilters(NO_FILTERS)).toBe(0);
    expect(sheetFilters({ ...NO_FILTERS, q: "chic" })).toBe(0);
    expect(sheetFilters({ ...NO_FILTERS, platform: "tiktok", community: "mode" })).toBe(2);
  });
});

describe("the platforms of the sheet", () => {
  it("are none until the reference answers", () => {
    expect(platformChoices(null)).toEqual([]);
  });

  it("add the stores born here when the reference does not list them", () => {
    expect(platformChoices([{ code: "instagram", name: "Instagram" }])).toEqual([
      { code: "instagram", fallback: "Instagram" },
      { code: "trustlinktn", fallback: "TrustLinkTN" },
    ]);
    expect(
      platformChoices([{ code: "trustlinktn", name: "TrustLinkTN" }]).filter(
        (p) => p.code === "trustlinktn",
      ),
    ).toHaveLength(1);
  });
});

describe("paging and pages", () => {
  const a = { profile_id: "a" };
  const b = { profile_id: "b" };
  const c = { profile_id: "c" };

  it("a next page never shows a store twice", () => {
    expect(appendCards([a, b], [b, c])).toEqual([a, b, c]);
  });

  it("a card's own page wins; only cards without one are asked for", () => {
    const cards = [
      { profile_id: "a", page_slug: "chic-store", page_name: "Chic Store" },
      { profile_id: "b", page_slug: null },
      { profile_id: "c" },
    ];
    expect(cardsToLookUp(cards)).toEqual(["b", "c"]);
    const pages = pagesOf(cards, new Map([["b", null]]));
    expect(pages.get("a")).toEqual({ slug: "chic-store", name: "Chic Store" });
    expect(pages.get("b")).toBeNull();
    expect(pages.has("c")).toBe(false);
  });
});

describe("the website's card rules", () => {
  it("never give the plain tag to a store born here", () => {
    expect(tagOf({ verified: true, verification_kind: "social", platform: "trustlinktn" })).toBe(
      "native",
    );
    expect(tagOf({ verified: true, verification_kind: null, platform: "trustlinktn" })).toBe(
      "native",
    );
    expect(tagOf({ verified: true, verification_kind: "social", platform: "instagram" })).toBe(
      "social",
    );
    expect(tagOf({ verified: false, verification_kind: null, platform: "instagram" })).toBeNull();
  });

  it("lead to the store's page, else to its report in Vérifier", () => {
    const card = { url: "https://www.instagram.com/chic.store.demo/", display_name: "@chic" };
    expect(hrefOf(card, "chic-store")).toBe("/stores/chic-store");
    expect(hrefOf(card, null)).toMatch(/^\/check\?q=/);
    expect(nameOf({ display_name: "@chic" }, { name: "Chic Store" })).toBe("Chic Store");
    expect(nameOf({ display_name: "@chic" }, null)).toBe("@chic");
  });
});
