import { describe, expect, it } from "vitest";

import {
  bandQuery,
  blockOrder,
  byMonth,
  choiceOf,
  deliveryTable,
  layoutOf,
  monthBars,
  moveBlock,
  offersNumberOnClick,
  outOfTen,
  rawCounts,
  replyBars,
  replyFill,
  replySpeed,
  shownTab,
  span,
  togglePin,
} from "../rules";

describe("the store page", () => {
  it("keeps the owner's block order, drops unknown blocks, falls back to the default", () => {
    expect(blockOrder(["most_ordered", "pinned", "nope"])).toEqual(["most_ordered", "pinned"]);
    expect(blockOrder([])).toEqual(["pinned", "new", "most_ordered", "latest_posts"]);
  });

  it("moves a block and stays inside the list", () => {
    expect(moveBlock(["pinned", "new"], "new", -1)).toEqual(["new", "pinned"]);
    expect(moveBlock(["pinned", "new"], "pinned", -1)).toEqual(["pinned", "new"]);
  });

  it("pins at most five products, the newest pin first", () => {
    expect(togglePin(["a", "b"], "c")).toEqual(["c", "a", "b"]);
    expect(togglePin(["a", "b"], "a")).toEqual(["b"]);
    expect(togglePin(["a", "b", "c", "d", "e"], "f")).toHaveLength(5);
  });

  it("reads the facts' small instruments", () => {
    expect(outOfTen(87, 96)).toBe(9);
    expect(outOfTen(0, 0)).toBeNull();
    // below the setting's minimum of answers: the two counts, never "5 sur 10" made of 2 answers
    expect(outOfTen(1, 2, 5)).toBeNull();
    expect(rawCounts(1, 2, 5)).toEqual({ yes: 1, answered: 2 });
    expect(outOfTen(4, 5, 5)).toBe(8);
    expect(rawCounts(4, 5, 5)).toBeNull();
    expect(rawCounts(0, 0, 5)).toBeNull();
    expect(
      monthBars([
        { month: "2026-08", n: 2 },
        { month: "2026-09", n: 4 },
      ]).map((b) => b.h),
    ).toEqual([0.5, 1]);
    expect(replyFill(0)).toBe(1);
    expect(replyFill(null)).toBe(0);
  });

  it("names the reply speed under the dial, as drawn", () => {
    expect(replySpeed(1.85)).toBe("fast");
    expect(replySpeed(3)).toBe("fast");
    expect(replySpeed(6)).toBe("day");
    expect(replySpeed(20)).toBe("slow");
    expect(replySpeed(null)).toBeNull();
  });

  it("reads the layout and the tab it opens on", () => {
    expect(layoutOf("journal")).toBe("journal");
    expect(layoutOf(null)).toBe("vitrine");
    expect(layoutOf("neon")).toBe("vitrine");
    // "Journal" opens on the posts and has no Vitrine; "Catalogue" opens on the products
    expect(shownTab(null, "journal")).toBe("posts");
    expect(shownTab("showcase", "journal")).toBe("posts");
    expect(shownTab(null, "catalogue")).toBe("products");
    expect(shownTab("infos", "catalogue")).toBe("infos");
    expect(shownTab(null, "vitrine")).toBe("showcase");
  });

  it("filters the catalogue by a price band, and keeps a known choice only", () => {
    expect(bandQuery("under50")).toEqual({ price_min: undefined, price_max: 50 });
    expect(bandQuery("50to100")).toEqual({ price_min: 50, price_max: 100 });
    expect(bandQuery(null)).toEqual({});
    expect(choiceOf("look", ["grid", "look"] as const, "grid")).toBe("look");
    expect(choiceOf("neon", ["grid", "look"] as const, "grid")).toBe("grid");
    expect(choiceOf(null, ["grid", "look"] as const, "grid")).toBe("grid");
  });

  it("groups the products by the month they went online, in the API's order", () => {
    const groups = byMonth([
      { id: "a", published_at: "2026-10-02T09:00:00Z" },
      { id: "b", published_at: "2026-10-01T09:00:00Z" },
      { id: "c", published_at: "2026-09-20T09:00:00Z" },
      { id: "d", published_at: null },
    ]);
    expect(groups.map((g) => [g.month, g.items.map((i) => i.id)])).toEqual([
      ["2026-10", ["a", "b"]],
      ["2026-09", ["c"]],
      ["—", ["d"]],
    ]);
  });

  it("draws 'Quand elle répond' from the reply time of each day", () => {
    const bars = replyBars([
      { day: "mon", hours: 0 },
      { day: "tue", hours: 24 },
      { day: "sun", hours: null },
    ]);
    expect(bars).toEqual([
      { day: "mon", fill: 1 },
      { day: "tue", fill: 0.5 },
      { day: "sun", fill: null },
    ]);
    expect(replyBars(null)).toEqual([]);
  });

  it("groups the delivery zones by region, served or not, with their spans", () => {
    expect(span([7, 9, 7])).toBe("7–9");
    expect(span([7, null])).toBe("7");
    expect(span([])).toBeNull();
    const table = deliveryTable(
      [
        { code: "tunis", fee: "7.000", delay_days: 1 },
        { code: "ariana", fee: 8, delay_days: 2 },
        { code: "sfax", fee: 9, delay_days: 3 },
      ],
      [
        { code: "tunis", region: "north" },
        { code: "ariana", region: "north" },
        { code: "sfax", region: "centre" },
        { code: "tataouine", region: "south" },
      ],
    );
    expect(table).toEqual([
      {
        region: "north",
        govs: [
          { code: "tunis", served: true },
          { code: "ariana", served: true },
        ],
        fee: "7–8",
        days: "1–2",
      },
      { region: "centre", govs: [{ code: "sfax", served: true }], fee: "9", days: "3" },
      // not listed = not served: no fee, no delay
      { region: "south", govs: [{ code: "tataouine", served: false }], fee: null, days: null },
    ]);
  });
});

describe("offersNumberOnClick", () => {
  it("only a store with a business number offers 'Afficher le numéro', never to its owner", () => {
    expect(offersNumberOnClick({ business_phone: null, has_business_phone: true }, false)).toBe(
      true,
    );
    // Chic Store without a number: no dead button
    expect(offersNumberOnClick({ business_phone: null, has_business_phone: false }, false)).toBe(
      false,
    );
    // an older answer without the flag: no button either
    expect(offersNumberOnClick({ business_phone: null }, false)).toBe(false);
    // shown without a click already, or the owner's own page
    expect(
      offersNumberOnClick({ business_phone: "+216 71 000 000", has_business_phone: true }, false),
    ).toBe(false);
    expect(offersNumberOnClick({ business_phone: null, has_business_phone: true }, true)).toBe(
      false,
    );
  });
});
