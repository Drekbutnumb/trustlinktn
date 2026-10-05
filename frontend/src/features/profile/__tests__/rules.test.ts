import { describe, expect, it } from "vitest";

import { delay, dialFill, parcels, showsRecord, tintOf } from "../rules";

describe("the buyer profile", () => {
  it("falls back to terracotta for an unknown colour", () => {
    expect(tintOf("ocean")).toBe("ocean");
    expect(tintOf("neon")).toBe("terracotta");
    expect(tintOf(null)).toBe("terracotta");
  });

  it("reads the 'said received in' delay and fills the dial for quick answers", () => {
    expect(delay(5)).toEqual({ n: 5, unit: "h" });
    expect(delay(30)).toEqual({ n: 1, unit: "d" });
    expect(delay(null)).toBeNull();
    expect(dialFill(0)).toBe(1);
    expect(dialFill(36)).toBeCloseTo(0.5);
    expect(dialFill(200)).toBe(0.06);
  });

  it("draws one square per order, finished ones first", () => {
    expect(parcels(3, 2)).toEqual([true, true, true, false, false]);
    expect(parcels(12, 4)).toHaveLength(10);
  });

  it("never shows the record to the public", () => {
    expect(showsRecord("public", true, true)).toBe(false);
    expect(showsRecord("me", true, false)).toBe(true);
    // a store sees it only with the record the API gave for its confirmed order
    expect(showsRecord("store", false, false)).toBe(false);
    expect(showsRecord("store", false, true)).toBe(true);
  });
});
