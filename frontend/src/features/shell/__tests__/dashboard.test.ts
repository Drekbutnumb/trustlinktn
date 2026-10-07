import { describe, expect, it } from "vitest";

import {
  DASH_SUBS,
  DASH_TABS,
  subOf,
  TINT_VAR,
  TOUR,
  tourStep,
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

  it("walks one tour step per tab, in the drawing's order", () => {
    expect(TOUR).toEqual(DASH_TABS.map((t) => t.id));
    expect(tourStep("0")).toBe(0);
    expect(tourStep(String(TOUR.length - 1))).toBe(TOUR.length - 1);
    expect(tourStep(String(TOUR.length))).toBeNull();
    expect(tourStep("x")).toBeNull();
    expect(tourStep(null)).toBeNull();
  });
});
