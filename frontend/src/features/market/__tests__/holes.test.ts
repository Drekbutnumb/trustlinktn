import { describe, expect, it } from "vitest";

import {
  activeChips,
  COMPARE_MAX,
  journeyDone,
  neighbours,
  NO_FILTERS,
  picturedSquares,
  priceOf,
  sizeGuideOf,
  toggleCompare,
  togglePair,
  withoutChip,
} from "../rules";

describe("reçu comme sur la photo", () => {
  it("shows no number before the minimum of answers", () => {
    expect(picturedSquares({ available: false, yes: null, answered: null })).toBeNull();
    expect(picturedSquares(null)).toBeNull();
  });

  it("turns the answers into ten squares", () => {
    expect(picturedSquares({ available: true, yes: 9, answered: 10 })).toBe(9);
    expect(picturedSquares({ available: true, yes: 2, answered: 3 })).toBe(7);
    expect(picturedSquares({ available: true, yes: 0, answered: 4 })).toBe(0);
  });
});

describe("comparer", () => {
  it("keeps three products at most, nothing ranked", () => {
    let ids: string[] = [];
    for (const id of ["a", "b", "c"]) ids = toggleCompare(ids, id).ids;
    expect(ids).toEqual(["a", "b", "c"]);
    expect(toggleCompare(ids, "d")).toEqual({ ids, full: true });
    expect(toggleCompare(ids, "b")).toEqual({ ids: ["a", "c"], full: false });
    expect(COMPARE_MAX).toBe(3);
  });
});

describe("the window walks the shown list", () => {
  it("knows the previous and the next product", () => {
    expect(neighbours(["a", "b", "c"], "b")).toEqual({ prev: "a", next: "c", pos: 2, total: 3 });
    expect(neighbours(["a", "b"], "a")).toEqual({ prev: null, next: "b", pos: 1, total: 2 });
    expect(neighbours([], "x")).toEqual({ prev: null, next: null, pos: 0, total: 0 });
  });
});

describe("votre commande", () => {
  it("counts the steps of the parcel", () => {
    expect(journeyDone("pending_confirmation", false)).toBe(1);
    expect(journeyDone("confirmed", false)).toBe(2);
    expect(journeyDone("shipped", false)).toBe(3);
    expect(journeyDone("delivered", false)).toBe(4);
    expect(journeyDone("shipped", true)).toBe(4);
  });
});

describe("the filters", () => {
  it("lists what filters as removable chips", () => {
    const f = {
      ...NO_FILTERS,
      condition: "new",
      options: ["storage:128"],
      facts: ["brand:Samsung"],
      priceMax: "100",
      fast: true,
      delivers: true,
    };
    const chips = activeChips(f);
    expect(chips.map((c) => c.kind)).toEqual(["condition", "option", "fact", "priceMax", "fast"]);
    const option = chips[1];
    expect(option).toMatchObject({ code: "storage", label: "128" });
    expect(withoutChip(f, option).options).toEqual([]);
    expect(withoutChip(f, chips[4])).toMatchObject({ fast: false, delivers: true });
    expect(withoutChip(f, { kind: "delivers", value: "" })).toMatchObject({
      fast: false,
      delivers: false,
    });
  });

  it("keeps one value per option and takes it off on a second click", () => {
    expect(togglePair([], "storage", "128")).toEqual(["storage:128"]);
    expect(togglePair(["storage:128"], "storage", "256")).toEqual(["storage:256"]);
    expect(togglePair(["storage:128", "brand:x"], "storage", "128")).toEqual(["brand:x"]);
  });

  it("reads a typed price", () => {
    expect(priceOf("89,5")).toBe(89.5);
    expect(priceOf("")).toBeUndefined();
    expect(priceOf("abc")).toBeUndefined();
  });
});

describe("the size guide", () => {
  it("reads the store's table, or nothing", () => {
    expect(sizeGuideOf({ unit: "cm", columns: ["Taille", "Poitrine"], rows: [["M", 92]] })).toEqual(
      { unit: "cm", columns: ["Taille", "Poitrine"], rows: [["M", "92"]] },
    );
    expect(sizeGuideOf({ columns: [], rows: [] })).toBeNull();
    expect(sizeGuideOf(null)).toBeNull();
    expect(sizeGuideOf("x")).toBeNull();
  });
});
