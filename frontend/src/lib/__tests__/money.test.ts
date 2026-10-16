import { describe, expect, it } from "vitest";

import { dinars, formatDinars, formatNumber, totalOf } from "../money";

describe("money", () => {
  it("reads the API's amounts", () => {
    expect(dinars("89.000")).toBe(89);
    expect(dinars("89.500")).toBe(89.5);
    expect(dinars("")).toBeNull();
    expect(dinars("abc")).toBeNull();
    expect(dinars(null)).toBeNull();
  });

  it("formats in the reader's language", () => {
    expect(formatDinars("89.000", "fr")).toBe("89");
    expect(formatDinars("89.500", "fr")).toBe("89,5");
    expect(formatDinars("89.5", "en")).toBe("89.5");
    expect(formatDinars("89", "ar")).toBe("89");
  });

  it("adds the delivery fee, nothing else", () => {
    expect(totalOf("89.000", "7.000")).toBe(96);
    expect(totalOf("89.000", null)).toBe(89);
    expect(totalOf(null, "7")).toBeNull();
    expect(totalOf("0.1", "0.2")).toBe(0.3);
  });
});

describe("formatNumber", () => {
  it("writes a decimal the page's way, never a raw value's dot in French", () => {
    expect(formatNumber(4.2, "fr")).toBe("4,2");
    expect(formatNumber(1.46, "fr")).toBe("1,5");
    expect(formatNumber(4.2, "en")).toBe("4.2");
    expect(formatNumber(2, "fr")).toBe("2");
    expect(formatNumber(0.66, "fr", 2)).toBe("0,66");
  });
  it("keeps Latin digits on the Arabic page", () => {
    expect(formatNumber(4.2, "ar")).toMatch(/^4.2$/);
  });
});
