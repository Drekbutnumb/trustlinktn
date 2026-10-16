import { describe, expect, it } from "vitest";

import {
  DASH_SUBS,
  DASH_TABS,
  initialsOf,
  searchActive,
  subOf,
  TINT_VAR,
  visibleTabs,
} from "../dashboard/data";

describe("the Ma boutique frame", () => {
  it("shows only the built tabs, in the drawing's order", () => {
    const ids = visibleTabs().map((t) => t.id);
    expect(ids).toEqual(DASH_TABS.filter((t) => t.built).map((t) => t.id));
    expect(ids[0]).toBe("today");
    expect(ids).toHaveLength(9); // every tab of the drawing is built (section 9b)
  });

  it("starts a separator where a colour group starts", () => {
    const tabs = visibleTabs();
    expect(tabs[0]!.sep).toBe(false);
    for (let i = 1; i < tabs.length; i++) {
      expect(tabs[i]!.sep).toBe(tabs[i - 1]!.tint !== tabs[i]!.tint);
    }
  });

  it("gives every group a colour token", () => {
    for (const t of DASH_TABS) expect(TINT_VAR[t.tint]).toMatch(/^var\(--/);
  });

  it("opens the asked section, else the tab's first", () => {
    expect(subOf("delivery", "cash")).toBe("cash");
    expect(subOf("delivery", "nope")).toBe(DASH_SUBS.delivery![0]);
    expect(subOf("delivery", null)).toBe("carriers");
    expect(subOf("today", "cash")).toBeNull(); // a tab without sections
  });

  it("gives the Messages tab its own page in Ma boutique", () => {
    expect(DASH_TABS.find((t) => t.id === "inbox")!.href).toBe("/dashboard/inbox");
  });
});

describe("the store search (Ctrl K)", () => {
  it("walks the results with the arrows and stops at both ends", () => {
    expect(searchActive(null, 3, "down")).toBe(0);
    expect(searchActive(0, 3, "down")).toBe(1);
    expect(searchActive(2, 3, "down")).toBe(2);
    expect(searchActive(null, 3, "up")).toBe(2);
    expect(searchActive(0, 3, "up")).toBe(0);
    expect(searchActive(1, 0, "down")).toBeNull();
  });
});

describe("the store chip", () => {
  it("takes the initials of two words", () => {
    expect(initialsOf("Chic Store")).toBe("CS");
    expect(initialsOf("safa créations atelier")).toBe("SC");
    expect(initialsOf("  ")).toBe("");
  });
});
