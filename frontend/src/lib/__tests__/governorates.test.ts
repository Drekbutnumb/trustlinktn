import { describe, expect, it } from "vitest";

import { GOVERNORATE_GROUPS, groupGovernorates } from "../governorates";

describe("governorates", () => {
  it("has the 24 governorates once", () => {
    const codes = GOVERNORATE_GROUPS.flatMap((g) => [...g.codes]);
    expect(codes).toHaveLength(24);
    expect(new Set(codes).size).toBe(24);
  });

  it("groups rows in order and keeps unknown codes", () => {
    const rows = [{ code: "sfax" }, { code: "tunis" }, { code: "new_one" }, { code: "kebili" }];
    const groups = groupGovernorates(rows);
    expect(groups.map((g) => g.key)).toEqual(["grandTunis", "centreEast", "southWest"]);
    expect(groups[2].rows.map((r) => r.code)).toEqual(["kebili", "new_one"]);
  });
});
