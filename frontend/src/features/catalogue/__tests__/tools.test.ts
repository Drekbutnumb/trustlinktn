import { describe, expect, it } from "vitest";

import type { Product } from "../api";
import {
  addGuideColumn,
  addGuideRow,
  addValue,
  completeLines,
  copyOf,
  cutPrice,
  dropGuideColumn,
  emptyCells,
  freeCells,
  guideReady,
  isUsed,
  movePhoto,
  planOf,
  setGuideCell,
  startGuide,
} from "../tools";

const product = {
  id: "p1",
  category_code: "fashion",
  type_code: "dress",
  name: "Robe lin beige",
  description: "Lin lavé.",
  price: "89.000",
  promo_price: "79.000",
  condition_code: "new",
  warranty_months: null,
  warranty_by: null,
  parcel_size_code: "small",
  option_axes: ["colour", "size_clothes"],
  free_option: null,
  facts: [
    { field: "material", label: "Matière", value: "Lin" },
    { field: null, label: "Doublure", value: "Coton" },
  ],
  extra_lines: [{ label: "Entretien", value: "30 °C" }],
  size_guide: null,
  excluded_governorates: ["tataouine"],
  hashtags: ["lin", "robe"],
  preparation_code: "h24",
  free_delivery: false,
  exchange: true,
  own_delivery: null,
  shop_pickup: null,
  status: "published",
  variants: [
    { id: "v1", options: { colour: "beige", size_clothes: "m" }, stock: 4, price: null },
    { id: "v2", options: { colour: "beige", size_clothes: "l" }, stock: 2, price: null },
  ],
  photos: [{ id: "m1" }],
} as unknown as Product;

describe("Dupliquer", () => {
  it("copies the fields, options and hashtags, never the photos, the promotion or the stock", () => {
    const body = copyOf(product, "Robe lin beige (copie)", 120);
    expect(body).toMatchObject({
      category_code: "fashion",
      type_code: "dress",
      name: "Robe lin beige (copie)",
      price: "89.000",
      option_axes: ["colour", "size_clothes"],
      hashtags: ["lin", "robe"],
      excluded_governorates: ["tataouine"],
      exchange: true,
      extra_lines: [{ label: "Entretien", value: "30 °C" }],
    });
    expect(body).not.toHaveProperty("promo_price");
    expect(body).not.toHaveProperty("photos");
    // a ready line goes back by its code (its label is the ready one); the store's own keeps it
    expect(body.facts).toEqual([
      { field: "material", value: "Lin" },
      { field: null, label: "Doublure", value: "Coton" },
    ]);
    expect(emptyCells(product).map((c) => c.stock)).toEqual([0, 0]);
    expect(copyOf(product, "x".repeat(200), 120).name).toHaveLength(120);
  });
});

describe("the bulk bar", () => {
  const rows = [
    { id: "a", status: "draft", price: "50" },
    { id: "b", status: "published", price: "89" },
    { id: "c", status: "paused", price: null },
    { id: "d", status: "review", price: "20" },
  ];
  it("plans each action only over the rows it fits", () => {
    expect(planOf("publish", rows)).toEqual([
      { id: "a", move: "publish" },
      { id: "c", move: "resume" },
    ]);
    expect(planOf("pause", rows)).toEqual([{ id: "b", move: "pause" }]);
    expect(planOf("priceCut", rows).map((p) => p.id)).toEqual(["a", "b", "d"]);
  });
  it("cuts a price by 10 % to the whole dinar, never under 1 DT", () => {
    expect(cutPrice("89.000", 10)).toBe("80");
    expect(cutPrice(50, 10)).toBe("45");
    expect(cutPrice("0.5", 10)).toBe("1");
  });
});

describe("the photos", () => {
  it("moves a photo to the cover or between two others", () => {
    expect(movePhoto(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(movePhoto(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
    expect(movePhoto(["a", "b"], "z", 0)).toEqual(["a", "b"]);
  });
  it("asks for photos of the item itself when it is not new", () => {
    expect(isUsed("new")).toBe(false);
    expect(isUsed("used")).toBe(true);
    expect(isUsed(null)).toBe(false);
  });
});

describe("the size guide", () => {
  it("starts with one row per size and keeps every row as wide as the columns", () => {
    let g = startGuide(["Taille", "Poitrine", "Longueur"], ["M", "L"], "cm");
    expect(g.rows).toEqual([
      ["M", "", ""],
      ["L", "", ""],
    ]);
    g = addGuideColumn(g, "Mesure");
    expect(g.rows.every((r) => r.length === 4)).toBe(true);
    g = addGuideRow(setGuideCell(g, 0, 1, "92 cm"));
    expect(g.rows[0][1]).toBe("92 cm");
    expect(g.rows).toHaveLength(3);
    expect(dropGuideColumn(g, 0)).toBe(g); // the size column stays
    expect(dropGuideColumn(g, 3).columns).toEqual(["Taille", "Poitrine", "Longueur"]);
    expect(guideReady(g)).toBe(true);
    expect(guideReady(setGuideCell(g, -1, 2, " "))).toBe(false);
  });
});

describe("the store's own lines and the free option", () => {
  it("sends only complete lines", () => {
    expect(
      completeLines([
        { label: " Entretien ", value: "30 °C" },
        { label: "Origine", value: "" },
        { label: "", value: "x" },
      ]),
    ).toEqual([{ label: "Entretien", value: "30 °C" }]);
  });
  it("adds a value once and keeps one cell per value", () => {
    expect(addValue(["50 ml"], " 50 ML ")).toEqual(["50 ml"]);
    expect(addValue(["50 ml"], "100 ml")).toEqual(["50 ml", "100 ml"]);
    expect(addValue([], "  ")).toEqual([]);
    expect(
      freeCells(
        ["50 ml", "100 ml"],
        [
          { options: { free: "50 ml" }, stock: 3 },
          { options: { free: "200 ml" }, stock: 9 },
        ],
      ),
    ).toEqual([
      { options: { free: "50 ml" }, stock: 3 },
      { options: { free: "100 ml" }, stock: 0 },
    ]);
  });
});
