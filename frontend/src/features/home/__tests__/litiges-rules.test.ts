import { describe, expect, it } from "vitest";

import { HOME_TOUR, NEWS_DOT, WELCOME_STEPS } from "../litiges-data";
import { draftDay, isTyping, newerThan, newestOf, walk } from "../litiges-rules";

describe("newer disputes (N nouveaux litiges)", () => {
  const shown = { cases: new Set(["TL-1", "TL-2"]), newest: "2026-10-16T10:00:00Z" };

  it("counts the disputes not on screen that moved after its newest card", () => {
    expect(
      newerThan(
        [
          { caseNumber: "TL-3", at: "2026-10-16T10:05:00Z" },
          { caseNumber: "TL-4", at: "2026-10-16T11:00:00Z" },
          { caseNumber: "TL-1", at: "2026-10-16T11:30:00Z" }, // on screen already, it moved
          { caseNumber: "TL-0", at: "2026-10-16T09:00:00Z" }, // older: further down, not new
        ],
        shown,
      ),
    ).toBe(2);
  });

  it("an empty feed counts every dispute that appears", () => {
    expect(
      newerThan([{ caseNumber: "TL-9", at: "2026-10-16T08:00:00Z" }], {
        cases: new Set(),
        newest: null,
      }),
    ).toBe(1);
  });

  it("the newest move of the cards", () => {
    expect(newestOf([{ at: "2026-10-16T09:00:00Z" }, { at: "2026-10-16T11:00:00Z" }])).toBe(
      "2026-10-16T11:00:00Z",
    );
    expect(newestOf([])).toBeNull();
  });
});

describe("J / K", () => {
  const ids = ["a", "b", "c"];

  it("starts at the first card, walks and stays inside the list", () => {
    expect(walk(ids, null, 1)).toBe("a");
    expect(walk(ids, null, -1)).toBe("a");
    expect(walk(ids, "a", 1)).toBe("b");
    expect(walk(ids, "c", 1)).toBe("c");
    expect(walk(ids, "a", -1)).toBe("a");
    expect(walk(ids, "gone", 1)).toBe("a");
    expect(walk([], null, 1)).toBeNull();
  });

  it("a key typed in a field or with a modifier is not the feed's", () => {
    const base = { ctrlKey: false, metaKey: false, altKey: false };
    const input = document.createElement("input");
    const div = document.createElement("div");
    expect(isTyping({ ...base, target: input })).toBe(true);
    expect(isTyping({ ...base, target: div })).toBe(false);
    expect(isTyping({ ...base, ctrlKey: true, target: div })).toBe(true);
    expect(isTyping({ ...base, target: null })).toBe(false);
  });
});

describe("the claim menu's draft", () => {
  const now = new Date("2026-10-16T10:00:00Z");

  it("says the Tunisian day it was saved", () => {
    expect(draftDay("2026-10-16T08:00:00Z", now)).toBe("today");
    expect(draftDay("2026-10-15T08:00:00Z", now)).toBe("yesterday");
    // 23:30 UTC on the 15th is already the 16th in Tunis
    expect(draftDay("2026-10-15T23:30:00Z", now)).toBe("today");
    expect(draftDay("2026-10-02T08:00:00Z", now)).toBe("date");
  });
});

describe("the Litiges lists", () => {
  it("three ways to start for a buyer and for a store", () => {
    expect(WELCOME_STEPS.buyer).toHaveLength(3);
    expect(WELCOME_STEPS.store).toHaveLength(3);
    expect(WELCOME_STEPS.store[0].key).toBe("verify");
  });

  it("the tour's steps each name a part of the page, once", () => {
    const keys = HOME_TOUR.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of HOME_TOUR) expect(() => document.querySelector(s.selector)).not.toThrow();
  });

  it("every kind of store news has its dot, a colour token", () => {
    for (const colour of Object.values(NEWS_DOT)) expect(colour).toMatch(/^var\(--[a-z-]+\)$/);
  });
});
