import { describe, expect, it } from "vitest";

import {
  axesFor,
  savedSizeAxis,
  gridOf,
  keepChosen,
  setCell,
  stepDone,
  STEPS,
  totalStock,
  type EditorState,
} from "../rules";

const empty: EditorState = {
  photos: 0,
  name: "",
  typeCode: null,
  axes: ["colour", "size_clothes"],
  cells: [],
  price: "",
  description: "",
  hashtags: [],
};

describe("steps", () => {
  it("ticks a step when it holds what the drawing asks for", () => {
    expect(STEPS.filter((s) => stepDone(s, empty))).toEqual(["delivery", "publish"]);
    const full: EditorState = {
      ...empty,
      photos: 1,
      name: "Robe lin",
      typeCode: "dress",
      cells: [{ options: { colour: "beige", size_clothes: "m" }, stock: 2 }],
      price: "89",
      description: "Robe en lin lavé, coupe droite, deux poches.",
      hashtags: ["lin", "robe"],
    };
    expect(STEPS.every((s) => stepDone(s, full))).toBe(true);
  });
});

describe("the stock grid", () => {
  it("chooses the axes from the form", () => {
    expect(axesFor("fashion", "dress")).toEqual(["colour", "size_clothes"]);
    expect(axesFor("fashion", "shoes")).toEqual(["colour", "size_shoes"]);
    expect(axesFor("fashion", "top", "size_shoes")).toEqual(["colour", "size_shoes"]);
    expect(axesFor("fashion", "shoes", "size_clothes")).toEqual(["colour", "size_clothes"]);
    expect(axesFor("fashion", "shoes", "colour")).toEqual(["colour", "size_shoes"]);
    expect(savedSizeAxis(["colour", "size_shoes"])).toBe("size_shoes");
    expect(savedSizeAxis(["colour", "storage"])).toBeNull();
    expect(axesFor("electronics", null)).toEqual(["colour", "storage"]);
    expect(axesFor("furniture", "sofa")).toEqual(["finish", "format"]);
    expect(axesFor("general", null)).toEqual([]);
  });

  it("reads and sets cells; missing cells are 0", () => {
    const axes = ["colour", "size_clothes"];
    let cells = setCell([], axes, { colour: "beige", size_clothes: "m" }, 3);
    cells = setCell(cells, axes, { colour: "beige", size_clothes: "m" }, 4);
    cells = setCell(cells, axes, { colour: "black", size_clothes: "l" }, -2);
    expect(totalStock(cells)).toBe(4);
    const grid = gridOf(axes, ["beige", "black"], ["m", "l"], cells);
    expect(grid[0].cols.map((c) => c.stock)).toEqual([4, 0]);
    expect(grid[1].cols.map((c) => c.stock)).toEqual([0, 0]);
  });

  it("drops the cells of a value taken out", () => {
    const axes = ["colour", "size_clothes"];
    const cells = [
      { options: { colour: "beige", size_clothes: "m" }, stock: 1 },
      { options: { colour: "red", size_clothes: "m" }, stock: 1 },
    ];
    expect(keepChosen(cells, axes, ["beige"], ["m"])).toHaveLength(1);
  });

  it("works with one axis (the free option)", () => {
    const axes = ["scent"];
    const cells = setCell([], axes, { scent: "rose" }, 5);
    expect(gridOf(axes, ["rose", "jasmin"], [], cells).map((r) => r.cols[0].stock)).toEqual([5, 0]);
  });
});
