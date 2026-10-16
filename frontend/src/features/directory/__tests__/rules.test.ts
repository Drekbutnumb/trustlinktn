import { describe, expect, it } from "vitest";

import { DEFAULT_SORT, PAGE_SIZE } from "../data";
import {
  filterKey,
  filtersOf,
  handleOf,
  hrefOf,
  initialsOf,
  isFiltered,
  nameOf,
  NO_FILTERS,
  queryOf,
  searchOf,
  tagOf,
} from "../rules";

const params = (q: string) => new URLSearchParams(q);

describe("the filters in the URL", () => {
  it("reads them back, the default sort for an unknown one", () => {
    expect(filtersOf(params(""))).toEqual(NO_FILTERS);
    expect(
      filtersOf(params("q=%20chic%20&platform=instagram&community=mode&sort=followers")),
    ).toEqual({ q: "chic", platform: "instagram", community: "mode", sort: "followers" });
    // never by claims: a sort the API does not offer is the neutral default
    expect(filtersOf(params("sort=claims")).sort).toBe(DEFAULT_SORT);
    expect(filtersOf(params("sort=recommended")).sort).toBe(DEFAULT_SORT);
  });

  it("keeps the API's lengths", () => {
    const long = "x".repeat(300);
    const f = filtersOf(params(`q=${long}&platform=${long}&community=${long}`));
    expect(f.q).toHaveLength(128);
    expect(f.platform).toHaveLength(32);
    expect(f.community).toHaveLength(48);
  });

  it("writes only what is set, and round-trips", () => {
    expect(searchOf(NO_FILTERS)).toBe("");
    const f = { q: "safa", platform: "trustlinktn", community: null, sort: "active" as const };
    expect(searchOf(f)).toBe("?q=safa&platform=trustlinktn&sort=active");
    expect(filtersOf(params(searchOf(f).slice(1)))).toEqual(f);
  });

  it("gives one key per list, so a cursor never crosses filters", () => {
    expect(filterKey(NO_FILTERS)).toBe("all");
    expect(filterKey({ ...NO_FILTERS, sort: "followers" })).not.toBe(filterKey(NO_FILTERS));
    expect(filterKey({ ...NO_FILTERS, q: "a" })).not.toBe(filterKey({ ...NO_FILTERS, q: "b" }));
  });

  it("knows when the list is narrowed (the sort alone narrows nothing)", () => {
    expect(isFiltered(NO_FILTERS)).toBe(false);
    expect(isFiltered({ ...NO_FILTERS, sort: "active" })).toBe(false);
    expect(isFiltered({ ...NO_FILTERS, q: "  " })).toBe(false);
    expect(isFiltered({ ...NO_FILTERS, community: "mode" })).toBe(true);
  });
});

describe("the API query", () => {
  it("drops the @ of a handle and sends only what is set", () => {
    expect(queryOf({ ...NO_FILTERS, q: " @chic.store " }, null, PAGE_SIZE)).toEqual({
      q: "chic.store",
      platform: undefined,
      community: undefined,
      sort: "name",
      cursor: undefined,
      limit: PAGE_SIZE,
    });
    expect(queryOf({ ...NO_FILTERS, platform: "tiktok" }, "c1", 20)).toMatchObject({
      platform: "tiktok",
      cursor: "c1",
    });
  });
});

describe("a store's tag", () => {
  it("never gives a store born here the plain tag", () => {
    expect(tagOf({ verified: true, verification_kind: "native", platform: "trustlinktn" })).toBe(
      "native",
    );
    // even when the API leaves the kind out
    expect(tagOf({ verified: true, verification_kind: null, platform: "trustlinktn" })).toBe(
      "native",
    );
  });

  it("gives a page proved by its code the plain tag", () => {
    expect(tagOf({ verified: true, verification_kind: "social", platform: "instagram" })).toBe(
      "social",
    );
    expect(tagOf({ verified: true, platform: "facebook" })).toBe("social");
    expect(tagOf({ verified: false, verification_kind: null, platform: "tiktok" })).toBeNull();
  });
});

describe("a card", () => {
  const card = {
    display_name: "@chic.store.demo",
    handle: "chic.store.demo",
    url: "https://instagram.com/chic.store.demo/",
  };

  it("names the store by its page's name when known", () => {
    expect(nameOf(card, { name: "Chic Store" })).toBe("Chic Store");
    expect(nameOf(card, { name: "  " })).toBe("@chic.store.demo");
    expect(nameOf(card, null)).toBe("@chic.store.demo");
  });

  it("leads to its page, else to its report in Vérifier", () => {
    expect(hrefOf(card, "chic-store")).toBe("/stores/chic-store");
    expect(hrefOf(card, null)).toBe("/check?q=https%3A%2F%2Finstagram.com%2Fchic.store.demo%2F");
  });

  it("shows the handle, else the link without its scheme", () => {
    expect(handleOf(card)).toBe("@chic.store.demo");
    expect(handleOf({ handle: null, url: "https://www.tayara.tn/shop/x/" })).toBe(
      "www.tayara.tn/shop/x",
    );
  });

  it("makes two letters for the mark", () => {
    expect(initialsOf("Chic Store")).toBe("CS");
    expect(initialsOf("@safa")).toBe("SA");
    expect(initialsOf("dar.rayhana")).toBe("DR");
    expect(initialsOf("")).toBe("?");
  });
});
