/**
 * The pure rules of the shared kit and brand pieces: a product picture's tint, icon and URL, and
 * the date sheet's days. (The pieces themselves are checked in the browser preview.)
 */
import { describe, expect, it } from "@jest/globals";

import { categoryIcon, mediaUrl, tintOf, tintTokens, TINTS } from "@/components/brand/product";
import { addDays, dayDate, monthGrid, shiftMonth } from "@/components/ui/calendar";

describe("tintOf", () => {
  it("is stable and always one of the six tints", () => {
    expect(tintOf("abc")).toBe(tintOf("abc"));
    for (const seed of ["a", "p1", "product-1", "01a11954-ea0a-75d7"])
      expect(TINTS).toContain(tintOf(seed));
  });

  it("names the tint's two tokens", () => {
    expect(tintTokens("ocean")).toEqual({ hi: "tintOcean", deep: "tintOceanDeep" });
  });
});

describe("categoryIcon", () => {
  it("gives a category's line icon, a tag for none or an unknown one", () => {
    expect(categoryIcon("fashion")).toBe("dress");
    expect(categoryIcon("electronics")).toBe("phone");
    expect(categoryIcon(null)).toBe("tag");
    expect(categoryIcon("garden")).toBe("tag");
  });
});

describe("mediaUrl", () => {
  it("keeps absolute URLs and prefixes the API's relative ones", () => {
    expect(mediaUrl("https://s3/a.jpg?sig=1", "http://x")).toBe("https://s3/a.jpg?sig=1");
    expect(mediaUrl("data:image/png;base64,AA", "http://x")).toBe("data:image/png;base64,AA");
    expect(mediaUrl("/media/a.jpg", "http://127.0.0.1:8001/")).toBe(
      "http://127.0.0.1:8001/media/a.jpg",
    );
    expect(mediaUrl("media/a.jpg", "http://x")).toBe("http://x/media/a.jpg");
    expect(mediaUrl(null, "http://x")).toBeNull();
    expect(mediaUrl("", "http://x")).toBeNull();
  });

  it("uses the API's origin by default", () => {
    expect(mediaUrl("/api/v1/x")).toMatch(/^https?:\/\/[^/]+\/api\/v1\/x$/);
  });
});

describe("calendar", () => {
  it("moves days across months and years", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("puts a day at noon UTC, so it stays the same day in Tunis", () => {
    expect(dayDate("2026-10-16").toISOString()).toBe("2026-10-16T12:00:00.000Z");
  });

  it("lays a month out in weeks from Monday", () => {
    const cells = monthGrid(2026, 9);
    expect(cells.length % 7).toBe(0);
    expect(cells[3]).toBe("2026-10-01");
    expect(cells.filter(Boolean)).toHaveLength(31);
  });

  it("goes to the month before or after", () => {
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
  });
});
