import { describe, expect, it } from "vitest";

import {
  ageLevel,
  applyFilter,
  boxStyle,
  countBy,
  DECISIONS,
  decisionsOf,
  groupByRating,
  matches,
  moveBy,
  needsCare,
  nextAfter,
  partOf,
  PHOTO_FILTERS,
  photoKey,
  RATING_FILTERS,
  READY_REASONS,
  reasonOk,
  SHORTCUTS,
  shortcutFor,
  shortId,
  storeLine,
  zoneCount,
  type PhotoLike,
  type RatingLike,
} from "../data";

const H = 3_600_000;
const NOW = Date.parse("2026-10-07T12:00:00Z");

function photo(over: Partial<PhotoLike> = {}): PhotoLike {
  return {
    rating_id: "r1",
    media_id: "m1",
    stars: 4,
    text: "La couleur est plus claire que sur les photos",
    order_reference: "ORD-2NYQEY",
    store: { name: "Chic Store", slug: "chic-store" },
    check: { state: "ok", phones: [], faces: [] },
    ...over,
  };
}

function rating(over: Partial<RatingLike> = {}): RatingLike {
  return {
    id: "a",
    shape: "criteria",
    stars: 4,
    comment: "Bon produit",
    order_reference: null,
    store: {
      platform: "instagram",
      handle: "chic.store.demo",
      url: "https://www.instagram.com/chic.store.demo/",
    },
    ...over,
  };
}

describe("parts", () => {
  it("reads the part from the address, photos by default", () => {
    expect(partOf("ratings")).toBe("ratings");
    expect(partOf("photos")).toBe("photos");
    expect(partOf(null)).toBe("photos");
    expect(partOf("other")).toBe("photos");
  });
});

describe("ageLevel", () => {
  it("colours after the thresholds", () => {
    expect(ageLevel(new Date(NOW - 2 * H).toISOString(), NOW)).toBe("fresh");
    expect(ageLevel(new Date(NOW - 49 * H).toISOString(), NOW)).toBe("warn");
    expect(ageLevel(new Date(NOW - 8 * 24 * H).toISOString(), NOW)).toBe("late");
  });
  it("takes other thresholds and survives a bad date", () => {
    expect(ageLevel(new Date(NOW - 2 * H).toISOString(), NOW, { warnHours: 1, lateHours: 3 })).toBe(
      "warn",
    );
    expect(ageLevel("not a date", NOW)).toBe("fresh");
  });
});

describe("media check", () => {
  it("counts zones and asks for care when the check found something unmasked", () => {
    expect(zoneCount(null)).toBe(0);
    expect(needsCare(null)).toBe(false);
    expect(needsCare({ state: "ok", phones: [], faces: [] })).toBe(false);
    const face = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
    expect(zoneCount({ state: "ok", faces: [face], phones: [face] })).toBe(2);
    expect(needsCare({ state: "ok", faces: [face] })).toBe(true);
    expect(needsCare({ state: "masked", faces: [face] })).toBe(false);
    expect(needsCare({ state: "flag" })).toBe(true);
  });
  it("draws a box as percentages kept inside the picture", () => {
    expect(boxStyle({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 })).toEqual({
      left: "25.00%",
      top: "50.00%",
      width: "50.00%",
      height: "25.00%",
    });
    expect(boxStyle({ x: 0.9, y: -0.2, w: 0.5, h: 2 })).toEqual({
      left: "90.00%",
      top: "0.00%",
      width: "10.00%",
      height: "100.00%",
    });
  });
});

describe("filters", () => {
  const face = { x: 0, y: 0, w: 0.1, h: 0.1 };
  const rows = [
    photo({ media_id: "1" }),
    photo({ media_id: "2", check: { state: "flag", phones: [face], faces: [] } }),
    photo({ media_id: "3", check: { state: "ok", phones: [], faces: [face] } }),
    photo({ media_id: "4", check: null }),
  ];
  it("counts every photo filter from the rows", () => {
    expect(countBy(rows, PHOTO_FILTERS)).toEqual({
      all: 4,
      care: 2,
      phones: 1,
      faces: 1,
      clean: 1,
      unchecked: 1,
    });
  });
  it("applies a filter, the first one for an unknown id", () => {
    expect(applyFilter(rows, PHOTO_FILTERS, "faces").map((p) => p.media_id)).toEqual(["3"]);
    expect(applyFilter(rows, PHOTO_FILTERS, "nope")).toHaveLength(4);
  });
  it("counts the rating filters", () => {
    const rs = [
      rating(),
      rating({ id: "b", stars: 2, comment: null, shape: "review" }),
      rating({ id: "c", stars: 1, comment: "  " }),
    ];
    expect(countBy(rs, RATING_FILTERS)).toEqual({
      all: 3,
      low: 2,
      withText: 1,
      criteria: 2,
      review: 1,
    });
  });
});

describe("search", () => {
  it("needs every word, ignores case and accents", () => {
    expect(matches("", "x")).toBe(true);
    expect(matches("chic ord-2n", "Chic Store", "ORD-2NYQEY")).toBe(true);
    expect(matches("couleur claire", "La couleur est plus claire")).toBe(true);
    expect(matches("etoile", "Étoile")).toBe(true);
    expect(matches("chic sfax", "Chic Store")).toBe(false);
    expect(matches("abc", null, undefined)).toBe(false);
  });
});

describe("moving in the queue", () => {
  const ids = ["a", "b", "c"];
  it("opens the next after a decision, else the one before, else nothing", () => {
    expect(nextAfter(ids, "a")).toBe("b");
    expect(nextAfter(ids, "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
    expect(nextAfter(ids, null)).toBe("a");
    expect(nextAfter(ids, "zzz")).toBe("a");
  });
  it("moves by J / K and stays inside the list", () => {
    expect(moveBy(ids, "a", 1)).toBe("b");
    expect(moveBy(ids, "c", 1)).toBe("c");
    expect(moveBy(ids, "a", -1)).toBe("a");
    expect(moveBy(ids, null, 1)).toBe("a");
    expect(moveBy(ids, null, -1)).toBe("c");
    expect(moveBy([], "a", 1)).toBeNull();
  });
  it("keys a photo by its review and its media", () => {
    expect(photoKey({ rating_id: "r", media_id: "m" })).toBe("r.m");
  });
  it("groups photos of one review together, in order", () => {
    const g = groupByRating([
      { rating_id: "r1", n: 1 },
      { rating_id: "r1", n: 2 },
      { rating_id: "r2", n: 3 },
    ]);
    expect(g.map((x) => [x.ratingId, x.rows.length])).toEqual([
      ["r1", 2],
      ["r2", 1],
    ]);
  });
});

describe("decisions and reasons", () => {
  it("has two decisions per part, each with ready reasons and a key", () => {
    expect(decisionsOf("photos").map((d) => d.id)).toEqual(["hide", "show"]);
    expect(decisionsOf("ratings").map((d) => d.id)).toEqual(["reject", "publish"]);
    for (const d of DECISIONS) {
      expect(READY_REASONS[d.id].length).toBeGreaterThan(0);
      expect(shortcutFor(d.key, d.part)?.action).toBe(d.id);
    }
  });
  it("checks a written reason against the API's limits", () => {
    expect(reasonOk("", true)).toBe(false);
    expect(reasonOk("ab", true)).toBe(false);
    expect(reasonOk("abc", true)).toBe(true);
    expect(reasonOk("", false)).toBe(true);
    expect(reasonOk("ab", false)).toBe(false);
    expect(reasonOk("x".repeat(501), false)).toBe(false);
  });
});

describe("shortcuts", () => {
  it("are unique per part", () => {
    for (const part of ["photos", "ratings"] as const) {
      const keys = SHORTCUTS.filter((s) => !s.part || s.part === part).map((s) => s.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it("read letters in any case and keep each part's own keys", () => {
    expect(shortcutFor("J", "photos")?.action).toBe("next");
    expect(shortcutFor("Enter", "ratings")?.action).toBe("open");
    expect(shortcutFor("s", "ratings")).toBeNull();
    expect(shortcutFor("p", "ratings")?.action).toBe("publish");
    expect(shortcutFor("v", "photos")).toBeNull();
  });
});

describe("display helpers", () => {
  it("shortens ids and writes a store as one line", () => {
    expect(shortId("01a1146f-c863-75f1")).toBe("01a1146f…");
    expect(shortId("abc")).toBe("abc");
    expect(storeLine(rating().store)).toBe("@chic.store.demo");
    expect(storeLine({ handle: null, url: "https://www.example.tn/shop/" })).toBe(
      "example.tn/shop",
    );
  });
});
