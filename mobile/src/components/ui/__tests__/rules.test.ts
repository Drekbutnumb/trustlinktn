/**
 * The kit's pure rules (components/ui/rules.ts): which icons mirror in Arabic, the 44 px tap
 * target, the space under a screen's footer, the scroll that shows a focused field above the
 * keyboard, and the tier chip's ink token (which must exist in both themes).
 */
import { describe, expect, it } from "@jest/globals";

import {
  fieldScrollTarget,
  FLIPS,
  footerInset,
  hitSlopFor,
  mirrorsInRtl,
  TAP_TARGET,
  tierInkToken,
} from "@/components/ui/rules";
import { ICON_NAMES } from "@/components/ui/icons";
import { TIER_LOOK } from "@/lib/tiers";
import { dark, light } from "@/shared/tokens";

describe("mirrorsInRtl", () => {
  it("mirrors the icons that point along the reading direction by themselves", () => {
    for (const name of ["arrowRight", "arrowLeft", "chevronRight"] as const) {
      expect(mirrorsInRtl(name)).toBe(true);
    }
  });

  it("keeps every other icon as drawn (a chevron down, a close cross, a bag)", () => {
    for (const name of ["chevronDown", "chevronUpDown", "close", "bag", "check"] as const) {
      expect(mirrorsInRtl(name)).toBe(false);
    }
  });

  it("lets flipRtl decide when it is given", () => {
    expect(mirrorsInRtl("share", true)).toBe(true);
    expect(mirrorsInRtl("arrowRight", false)).toBe(false);
    expect(mirrorsInRtl("arrowLeft", true)).toBe(true);
  });

  it("names only icons of the table", () => {
    for (const name of FLIPS) expect(ICON_NAMES).toContain(name);
  });
});

describe("hitSlopFor", () => {
  it("grows a small control to the 44 px tap target, top and bottom", () => {
    expect(TAP_TARGET).toBe(44);
    expect(hitSlopFor(34)).toEqual({ top: 5, bottom: 5 }); // Button sm
    expect(hitSlopFor(42)).toEqual({ top: 1, bottom: 1 }); // Button md
    expect(hitSlopFor(32)).toEqual({ top: 6, bottom: 6 }); // Segmented option
    expect(hitSlopFor(36)).toEqual({ top: 4, bottom: 4 }); // a section of "Ma boutique"
  });

  it("grows the width too when it is given (the sheet's X, the search clear)", () => {
    expect(hitSlopFor(18, 18)).toEqual({ top: 13, bottom: 13, left: 13, right: 13 });
    expect(hitSlopFor(40, 40)).toEqual({ top: 2, bottom: 2, left: 2, right: 2 });
  });

  it("adds nothing to a control that is already big enough", () => {
    expect(hitSlopFor(44)).toBeUndefined();
    expect(hitSlopFor(48)).toBeUndefined();
    expect(hitSlopFor(60, 120)).toBeUndefined();
  });

  it("always reaches at least 44 px, odd sizes included", () => {
    for (let h = 10; h <= 50; h += 1) {
      const s = hitSlopFor(h, h);
      expect(h + (s?.top ?? 0) + (s?.bottom ?? 0)).toBeGreaterThanOrEqual(TAP_TARGET);
      expect(h + (s?.left ?? 0) + (s?.right ?? 0)).toBeGreaterThanOrEqual(TAP_TARGET);
    }
  });
});

describe("footerInset", () => {
  const base = { edges: ["top"], bottomInset: 34, keyboard: false };

  it("keeps a pushed screen's footer above the home indicator / navigation bar", () => {
    expect(footerInset(base)).toBe(34);
    expect(footerInset({ ...base, bottomInset: 48 })).toBe(48); // 3-button Android
    expect(footerInset({ ...base, tabBarHeight: 0 })).toBe(34); // a hidden tab bar
  });

  it("adds nothing when the screen already keeps clear of the bottom", () => {
    expect(footerInset({ ...base, edges: ["top", "bottom"] })).toBe(0);
  });

  it("adds nothing above the tab bar (it covers the bottom safe area)", () => {
    expect(footerInset({ ...base, tabBarHeight: 83 })).toBe(0);
    expect(footerInset({ ...base, tabBarHeight: 83, raise: 0 })).toBe(0);
  });

  it("keeps room for the tab bar's raised button above the bar", () => {
    expect(footerInset({ ...base, tabBarHeight: 60, raise: 28 })).toBe(28);
    expect(footerInset({ ...base, edges: ["top", "bottom"], tabBarHeight: 60, raise: 28 })).toBe(
      28,
    );
    // no tab bar under the screen (a pushed screen, the hidden bar of Réclamer): the raise is moot
    expect(footerInset({ ...base, tabBarHeight: 0, raise: 28 })).toBe(34);
  });

  it("adds nothing while the keyboard is up (the footer rides on it)", () => {
    expect(footerInset({ ...base, keyboard: true })).toBe(0);
    expect(footerInset({ ...base, keyboard: true, tabBarHeight: 60, raise: 28 })).toBe(0);
  });

  it("is 0 on a phone without a bottom safe area (and in the browser)", () => {
    expect(footerInset({ ...base, bottomInset: 0 })).toBe(0);
  });
});

describe("fieldScrollTarget", () => {
  const view = { offset: 100, height: 400 }; // shows 100..500 of the content

  it("leaves a field that already shows whole", () => {
    expect(fieldScrollTarget({ y: 200, height: 46 }, view)).toBeNull();
    expect(fieldScrollTarget({ y: 438, height: 46 }, view)).toBeNull(); // 438 + 46 + 16 = 500
  });

  it("scrolls a field under the keyboard up to just above it, with a margin", () => {
    // bottom 600 + 46 + 16 = 662 -> offset 262 shows 262..662
    expect(fieldScrollTarget({ y: 600, height: 46 }, view)).toBe(262);
    expect(fieldScrollTarget({ y: 600, height: 46 }, view, 0)).toBe(246);
  });

  it("shows the top of a field taller than the visible part", () => {
    expect(fieldScrollTarget({ y: 600, height: 500 }, view)).toBe(584);
  });

  it("never scrolls above the content's top", () => {
    expect(fieldScrollTarget({ y: 5, height: 600 }, { offset: 0, height: 300 })).toBe(0);
  });

  it("does nothing before the view was measured", () => {
    expect(fieldScrollTarget({ y: 600, height: 46 }, { offset: 0, height: 0 })).toBeNull();
  });
});

describe("tierInkToken", () => {
  it("reads every tier chip's ink from a token of both themes", () => {
    for (const look of Object.values(TIER_LOOK)) {
      const token = tierInkToken(look.ink);
      expect(dark.colors[token]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(light.colors[token]).toBe(dark.colors[token]); // the tier fills are theme-free too
    }
  });

  it("keeps white on the flag red only, black on the light hues", () => {
    expect(dark.colors[tierInkToken("white")]).toBe("#ffffff");
    expect(dark.colors[tierInkToken("black")]).toBe("#000000");
  });
});

describe("scrim token", () => {
  it("dims the page in both themes (the website's backdrop, --bg at 70 %)", () => {
    expect(dark.colors.scrim).toBe("rgba(10, 12, 16, 0.7)");
    expect(light.colors.scrim).toBe("rgba(244, 245, 248, 0.7)");
  });
});
