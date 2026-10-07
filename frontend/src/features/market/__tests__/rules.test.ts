import { describe, expect, it } from "vitest";

import { chipsOf, isDrop, montage, queryOf, SORTS } from "../rules";

describe("montage", () => {
  it("one big, two small, +n for the rest", () => {
    const photos = [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}`, width: 600, height: 800 }));
    const m = montage(photos);
    expect(m.big?.id).toBe("p1");
    expect(m.small.map((p) => p.id)).toEqual(["p2", "p3"]);
    expect(m.more).toBe(2);
    expect(m.portrait).toBe(true);
  });

  it("counts photos the card did not receive", () => {
    expect(montage([{ id: "a" }], 4).more).toBe(3);
    expect(montage([]).big).toBeNull();
  });
});

describe("words", () => {
  it("says only a real price drop", () => {
    expect(isDrop({ from: "99.000", to: "89.000", at: "2026-09-28" })).toBe(true);
    expect(isDrop({ from: "89", to: "99", at: "2026-09-28" })).toBe(false);
    expect(isDrop(null)).toBe(false);
  });

  it("turns what was understood into chips", () => {
    expect(
      chipsOf({ price_max: "100", size: "m", hashtags: ["lin"], price_min: null }).map(
        (c) => c.kind,
      ),
    ).toEqual(["priceMax", "size", "hashtag"]);
    expect(chipsOf(null)).toEqual([]);
  });

  it("keeps neutral sorts only and drops empty query values", () => {
    expect(SORTS).toEqual(["newest", "price_asc", "price_desc", "followed"]);
    expect(queryOf({ category: "fashion", size: "", in_stock: false, page: 0 })).toEqual({
      category: "fashion",
      page: 0,
    });
  });
});
