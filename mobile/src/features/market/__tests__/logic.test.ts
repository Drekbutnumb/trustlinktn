import { describe, expect, it } from "@jest/globals";

import { TINTS } from "../data";
import {
  absoluteUrl,
  activeFilters,
  agoOf,
  cleanPrice,
  initials,
  isAvailable,
  priceStory,
  productUrl,
  termParts,
  tintOf,
  withAlpha,
} from "../logic";
import { chipsOf, montage, queryOf } from "../web/rules";

const NOW = Date.parse("2026-10-16T12:00:00Z");
const before = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

describe("agoOf", () => {
  it("counts minutes (at least one), hours, days, then gives up for a date", () => {
    expect(agoOf(before(0), NOW)).toEqual({ unit: "minutes", n: 1 });
    expect(agoOf(before(42), NOW)).toEqual({ unit: "minutes", n: 42 });
    expect(agoOf(before(60 * 5 + 10), NOW)).toEqual({ unit: "hours", n: 5 });
    expect(agoOf(before(1440 * 3), NOW)).toEqual({ unit: "days", n: 3 });
    expect(agoOf(before(1440 * 8), NOW)).toBeNull();
  });

  it("never goes negative for a date in the future", () => {
    expect(agoOf(new Date(NOW + 60_000).toISOString(), NOW)).toEqual({ unit: "minutes", n: 1 });
  });
});

describe("initials", () => {
  it("takes the first letters of two words, or two letters of one", () => {
    expect(initials("Chic Store")).toBe("CS");
    expect(initials("zina")).toBe("ZI");
    expect(initials("  Dar   el Bey ")).toBe("DE");
    expect(initials("")).toBe("?");
  });
});

describe("tintOf", () => {
  it("is stable and always one of the six tints", () => {
    expect(tintOf("abc")).toBe(tintOf("abc"));
    for (const seed of ["a", "product-1", "01a11954-ea0a-75d7"]) expect(TINTS).toContain(tintOf(seed));
  });
});

describe("isAvailable", () => {
  const cells = [
    { options: { colour: "green", size: "m" }, in_stock: true },
    { options: { colour: "green", size: "l" }, in_stock: false },
    { options: { colour: "red", size: "l" }, in_stock: true },
  ];

  it("allows everything without variants", () => {
    expect(isAvailable([], {}, "size", "xl")).toBe(true);
  });

  it("follows the stock and what is chosen on the other axes", () => {
    expect(isAvailable(cells, {}, "size", "m")).toBe(true);
    expect(isAvailable(cells, {}, "size", "l")).toBe(true);
    expect(isAvailable(cells, { colour: "green" }, "size", "l")).toBe(false);
    expect(isAvailable(cells, { colour: "red" }, "size", "m")).toBe(false);
    // the axis being picked does not limit itself
    expect(isAvailable(cells, { size: "m" }, "size", "l")).toBe(true);
  });
});

describe("priceStory", () => {
  it("sorts oldest first and says a real drop only", () => {
    const s = priceStory([
      { price: "89.000", at: "2026-10-02T00:00:00Z" },
      { price: "99.000", at: "2026-09-01T00:00:00Z" },
    ]);
    expect(s.points.map((p) => p.price)).toEqual(["99.000", "89.000"]);
    expect(s.dropped).toBe(true);
    expect(priceStory([{ price: "50", at: "2026-01-01" }, { price: "60", at: "2026-02-01" }]).dropped).toBe(false);
    expect(priceStory(null)).toEqual({ points: [], dropped: false });
  });
});

describe("termParts", () => {
  const base = {
    preparation: { hours: 24 },
    free_delivery: false,
    exchange: false,
    exchange_days: 7,
    shop_pickup: false,
    own_delivery: false,
  };

  it("lists the terms in the website's order", () => {
    expect(termParts(base)).toEqual([{ key: "prepared", h: 24 }]);
    expect(
      termParts({ ...base, preparation: { hours: null }, free_delivery: true, exchange: true, shop_pickup: true, own_delivery: true }),
    ).toEqual([{ key: "madeToOrder" }, { key: "free" }, { key: "exchange", n: 7 }, { key: "pickup" }, { key: "own" }]);
    expect(termParts(null)).toEqual([]);
  });
});

describe("urls", () => {
  it("builds the product's website address", () => {
    expect(productUrl("http://127.0.0.1:3000/", "a b")).toBe("http://127.0.0.1:3000/products/a%20b");
  });

  it("keeps absolute image URLs and prefixes relative ones", () => {
    expect(absoluteUrl("https://x.test/a.jpg", "http://api")).toBe("https://x.test/a.jpg");
    expect(absoluteUrl("/media/a.jpg", "http://api:8000/")).toBe("http://api:8000/media/a.jpg");
    expect(absoluteUrl(null, "http://api")).toBeNull();
  });
});

describe("filters", () => {
  it("counts what is on", () => {
    expect(activeFilters({ condition: "", priceMax: " ", inStock: false })).toBe(0);
    expect(activeFilters({ condition: "new", priceMax: "100", inStock: true })).toBe(3);
  });

  it("keeps a price a phone keyboard may have spoiled", () => {
    expect(cleanPrice("89,5")).toBe("89.5");
    expect(cleanPrice("1 250 DT")).toBe("1250");
    expect(cleanPrice("1.2.3456")).toBe("1.234");
    expect(cleanPrice("")).toBe("");
  });
});

describe("withAlpha", () => {
  it("turns a hex token into rgba and leaves other colours", () => {
    expect(withAlpha("#000000", 0.55)).toBe("rgba(0, 0, 0, 0.55)");
    expect(withAlpha("#ffffff", 2)).toBe("rgba(255, 255, 255, 1)");
    expect(withAlpha("rgba(1, 2, 3, 0.5)", 0.2)).toBe("rgba(1, 2, 3, 0.5)");
  });
});

describe("the website's rules, as the phone uses them", () => {
  it("makes the montage: one big photo, two small, the rest counted", () => {
    const photos = [1, 2, 3, 4, 5].map((n) => ({ id: String(n) }));
    const m = montage(photos);
    expect(m.big?.id).toBe("1");
    expect(m.small.map((p) => p.id)).toEqual(["2", "3"]);
    expect(m.more).toBe(2);
  });

  it("turns what the search understood into chips and drops empty query values", () => {
    expect(chipsOf({ price_max: "100", size: "m", hashtags: ["lin"] })).toEqual([
      { kind: "priceMax", value: "100" },
      { kind: "size", value: "m" },
      { kind: "hashtag", value: "lin" },
    ]);
    expect(queryOf({ a: "", b: null, c: false, d: 0, e: "x" })).toEqual({ d: 0, e: "x" });
  });
});
