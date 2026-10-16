import { describe, expect, it } from "@jest/globals";

import type { Card } from "../api";
import { COMPARE_ROWS } from "../data";
import {
  canSaveSearch,
  canSendReport,
  communityShareHref,
  compareValue,
  editHref,
  factPicked,
  guideHit,
  listQueryOf,
  mainActionOf,
  photoFactOf,
  reportNeedsNote,
  savedQueryOf,
  stepIndex,
  storeTodoOf,
  swipeStep,
} from "../logic";
import { setWalk, walkList } from "../walk";
import { NO_FILTERS, neighbours, picturedSquares, toggleCompare } from "../web/rules";

describe("the list's query", () => {
  it("sends only what is set, as the website does", () => {
    expect(listQueryOf({ sort: "newest", category: "", filters: NO_FILTERS, gov: "" })).toEqual({
      sort: "newest",
      category: undefined,
      condition: undefined,
      type: undefined,
      store_type: undefined,
      size: undefined,
      colour: undefined,
      in_stock: undefined,
      price_min: undefined,
      price_max: undefined,
      option: undefined,
      fact: undefined,
      delivers: undefined,
      fast: undefined,
      governorate: undefined,
    });
  });

  it("keeps the delivery chips only with a governorate", () => {
    const filters = { ...NO_FILTERS, fast: true, priceMin: "20", options: ["storage:128"] };
    const without = listQueryOf({ sort: "price_asc", category: "tech", filters, gov: "" });
    expect(without.delivers).toBeUndefined();
    expect(without.fast).toBeUndefined();
    expect(without.price_min).toBe(20);
    expect(without.option).toEqual(["storage:128"]);
    const withGov = listQueryOf({ sort: "price_asc", category: "tech", filters, gov: "tunis" });
    expect(withGov).toMatchObject({ delivers: true, fast: true, governorate: "tunis" });
  });

  it("saves the words and the filters, never the delivery chips", () => {
    const q = listQueryOf({
      sort: "newest",
      category: "fashion",
      filters: { ...NO_FILTERS, delivers: true, size: "m", facts: ["material:lin"] },
      gov: "sfax",
    });
    const saved = savedQueryOf(q, "robe");
    expect(saved).toMatchObject({
      q: "robe",
      category: "fashion",
      size: "m",
      fact: ["material:lin"],
      governorate: "sfax",
    });
    expect(saved).not.toHaveProperty("delivers");
    expect(saved).not.toHaveProperty("fast");
    expect(savedQueryOf(q, "").q).toBeUndefined();
  });

  it("can save with words, a category or a filter, signed in only", () => {
    expect(canSaveSearch(false, "robe", "", 0)).toBe(false);
    expect(canSaveSearch(true, "", "", 0)).toBe(false);
    expect(canSaveSearch(true, "robe", "", 0)).toBe(true);
    expect(canSaveSearch(true, "", "fashion", 0)).toBe(true);
    expect(canSaveSearch(true, "", "", 2)).toBe(true);
  });

  it("picks a sheet line whatever its case", () => {
    expect(factPicked(["brand:Zara"], "brand:zara")).toBe(true);
    expect(factPicked(["brand:Zara"], "brand:mango")).toBe(false);
  });
});

describe("a card", () => {
  const card = (sold_out: boolean, is_owner: boolean) => ({ sold_out, viewer: { is_owner } });

  it("chooses the main action", () => {
    expect(mainActionOf(card(false, true), true)).toBe("edit");
    expect(mainActionOf(card(true, true), true)).toBe("edit");
    expect(mainActionOf(card(true, false), true)).toBe("notify");
    expect(mainActionOf(card(true, false), false)).toBe("soldOut");
    expect(mainActionOf(card(false, false), false)).toBe("order");
  });

  it("links to the product's window in Ma boutique and to the communities' composer", () => {
    expect(editHref("p 1")).toBe("/dashboard/products?product=p%201");
    expect(communityShareHref("p1")).toBe("/communities?share=p1");
  });

  it("says ten squares from the answers, none under the minimum", () => {
    expect(picturedSquares({ available: true, yes: 9, answered: 10 })).toBe(9);
    expect(picturedSquares({ available: false, yes: 1, answered: 1 })).toBeNull();
  });
});

describe("a product", () => {
  it("says the photo's fact, the registered original first", () => {
    const m = { handle: "chic", url: "https://instagram.com/chic" };
    expect(photoFactOf({ registered_original_of: m, seen_earlier_on: m }, false)).toEqual({
      kind: "originalOf",
      store: "@chic",
    });
    expect(photoFactOf({ seen_earlier_on: { url: "https://x.tn/a" } }, true)).toEqual({
      kind: "seenEarlier",
      store: "https://x.tn/a",
    });
    expect(photoFactOf(null, true)).toEqual({ kind: "shop" });
    expect(photoFactOf(undefined, false)).toBeNull();
  });

  it("marks the chosen size in the guide", () => {
    expect(guideHit("M", { size: "m" })).toBe(true);
    expect(guideHit("L", { size: "m" })).toBe(false);
  });

  it("goes round the photos", () => {
    expect(stepIndex(0, -1, 3)).toBe(2);
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, 1, 0)).toBe(0);
  });

  it("walks the Marché's list with a flat, long enough swipe (flipped in Arabic)", () => {
    expect(swipeStep(-90, 10, false)).toBe(1);
    expect(swipeStep(90, 10, false)).toBe(-1);
    expect(swipeStep(90, 10, true)).toBe(1);
    expect(swipeStep(-30, 0, false)).toBe(0);
    expect(swipeStep(-90, 60, false)).toBe(0);
  });

  it("keeps the shown list for the next product screen", () => {
    setWalk(["a", "b", "c"]);
    expect(neighbours(walkList(), "b")).toEqual({ prev: "a", next: "c", pos: 2, total: 3 });
    expect(neighbours(walkList(), "z").pos).toBe(0);
  });
});

describe("reports", () => {
  it("asks for a few words for 'other' only", () => {
    expect(reportNeedsNote("other")).toBe(true);
    expect(reportNeedsNote("spam")).toBe(false);
    expect(canSendReport("spam", "")).toBe(true);
    expect(canSendReport("other", " ab ")).toBe(false);
    expect(canSendReport("other", "faux")).toBe(true);
  });
});

describe("compare", () => {
  const card = {
    id: "p1",
    name: "Robe",
    price: "89.000",
    promo_price: null,
    store: {
      profile_id: "s1",
      name: "Chic",
      slug: "chic",
      verification_kind: "social",
      tier: "no_reports",
    },
    category_code: "fashion",
    condition_code: "new",
    colours: [],
    sizes: [
      { axis: "size", code: "m", in_stock: true },
      { axis: "size", code: "l", in_stock: false },
    ],
    delivery: {
      governorate: "tunis",
      delivered: true,
      fee: "7.000",
      total: "96.000",
      delay_days: 2,
    },
    as_pictured: { available: true, yes: 8, answered: 10, minimum: 3 },
    terms: {
      preparation: { code: "h24", hours: 24, name: { fr: "24 h", ar: "24 س", en: "24 h" } },
    },
  } as unknown as Card;
  const t = (k: string, v?: Record<string, string | number>) =>
    v ? `${k}(${Object.values(v).join(",")})` : k;
  const ctx = {
    t,
    labels: {
      category: (c: string) => c,
      value: (_a: string, c: string) => c.toUpperCase(),
      axis: (c: string) => c,
      condition: (c: string) => `cond:${c}`,
    },
    level: (tier?: string | null) => (tier ? `tier:${tier}` : ""),
    locale: "fr",
  };

  it("gives one fact per row, never a rank", () => {
    const values = Object.fromEntries(COMPARE_ROWS.map((r) => [r, compareValue(r, card, ctx)]));
    expect(values.delivery).toBe("days(2)");
    expect(values.store).toBe("Chic");
    expect(values.level).toBe("tier:no_reports");
    expect(values.asPictured).toBe("pictured(8,10)");
    expect(values.sizes).toBe("M");
    expect(values.condition).toBe("cond:new");
    expect(values.preparation).toBe("24 h");
    expect(values.price).toContain("dt");
  });

  it("says what is missing instead of a number", () => {
    const none = {
      ...card,
      delivery: null,
      sizes: [],
      as_pictured: { available: false },
    } as unknown as Card;
    expect(compareValue("toCourier", none, ctx)).toBe("noGov");
    expect(compareValue("delivery", none, ctx)).toBe("—");
    expect(compareValue("sizes", none, ctx)).toBe("oneSize");
    expect(compareValue("asPictured", none, ctx)).toBe("noPictured");
  });

  it("refuses a fourth product", () => {
    expect(toggleCompare(["a", "b", "c"], "d")).toEqual({ ids: ["a", "b", "c"], full: true });
    expect(toggleCompare(["a", "b"], "a")).toEqual({ ids: ["b"], full: false });
  });
});

describe("a store's À vous on the Marché", () => {
  it("keeps orders and store items, each with where it goes", () => {
    const out = storeTodoOf([
      { kind: "dispute_turn" },
      { kind: "order_confirm", order_id: "o1" },
      { kind: "orders_to_ship", count: 3 },
      { kind: "rating_unanswered", rating_id: "r1" },
    ]);
    expect(out.map((x) => [x.kind, x.href])).toEqual([
      ["order_confirm", "/orders/o1"],
      ["orders_to_ship", "/dashboard/orders"],
      ["rating_unanswered", "/dashboard/reputation"],
    ]);
  });
});
