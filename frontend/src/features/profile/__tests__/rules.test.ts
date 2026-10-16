import { describe, expect, it } from "vitest";

import {
  cleanNick,
  delay,
  dialFill,
  moderationOf,
  nickChangeOpen,
  nickProblem,
  parcels,
  showsRecord,
  tabsFor,
  tintOf,
} from "../rules";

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

  it("shows her own posts and comments only to her, through her own eyes", () => {
    expect(tabsFor(true, "me")).toEqual([
      "posts",
      "reviews",
      "communities",
      "myPosts",
      "myComments",
    ]);
    expect(tabsFor(true, "public")).toEqual(["posts", "reviews", "communities"]);
    expect(tabsFor(false, "me")).toEqual(["posts", "reviews", "communities"]);
  });

  it("cleans a nickname as she types and checks its format", () => {
    expect(cleanNick("@Amira B.")).toBe("amirab.");
    expect(cleanNick("a".repeat(30))).toHaveLength(20);
    expect(nickProblem("am")).toBe("short");
    expect(nickProblem("amira22123456")).toBe("digits"); // a phone number is never a nickname
    expect(nickProblem("amira_22")).toBeNull();
  });

  it("opens the nickname change once the 30 days are over", () => {
    const now = Date.parse("2026-10-16T12:00:00Z");
    expect(nickChangeOpen(null, now)).toBe(true);
    expect(nickChangeOpen("2026-10-20T00:00:00Z", now)).toBe(false);
    expect(nickChangeOpen("2026-10-01T00:00:00Z", now)).toBe(true);
  });

  it("stamps only what a moderator hid or removed", () => {
    expect(moderationOf("visible")).toBeNull();
    expect(moderationOf("hidden")).toBe("hidden");
    expect(moderationOf("removed")).toBe("removed");
    expect(moderationOf(undefined)).toBeNull();
  });
});
