/**
 * Where the guide's steps are on the phone (the website's steps, read by the app), the screens it
 * never opens on by itself, and the spotlight's small helpers (the dim with its hole, waiting).
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

import { appPathOf, isAtPath, quietPage } from "../nav";
import {
  dimPath,
  insideScreen,
  REVEAL_TOP,
  revealDelta,
  sameRect,
  SIDE_ROOM,
  sleep,
  waitFor,
} from "../spot";
import { chapterSteps, stepsFor, type GuideContext } from "../web/data";
import { place, PHONE_EDGE } from "../web/placement";

jest.mock("expo-router", () => ({}));

const buyer: GuideContext = { track: "buyer", storeKind: null, storeSlug: null };
const store: GuideContext = { track: "store", storeKind: "native", storeSlug: "safa-shop" };

describe("the steps' screens in the app", () => {
  it("opens the claim window as the Réclamer tab, the rest at the website's paths", () => {
    const paths = chapterSteps(buyer, "essentials").map((s) => appPathOf(s, buyer));
    expect(paths).toEqual(["/check", "/home", "/home", "/claim", "/proofs", "/settings/privacy"]);
  });

  it("builds the store's own page, and skips it while the store has none", () => {
    const facts = stepsFor(store).find((s) => s.key === "facts")!;
    expect(appPathOf(facts, store)).toBe("/stores/safa-shop");
    expect(stepsFor({ ...store, storeSlug: null }).some((s) => s.key === "facts")).toBe(false);
  });

  it("has a screen in the app for every step of every account", () => {
    const contexts: GuideContext[] = [
      buyer,
      { track: "store_pending", storeKind: "social", storeSlug: null },
      { track: "store", storeKind: "social", storeSlug: "chic" },
      store,
    ];
    for (const ctx of contexts)
      for (const step of stepsFor(ctx)) expect(appPathOf(step, ctx)).toMatch(/^\/[a-z]/);
  });

  it("knows when the screen shown is the step's", () => {
    expect(isAtPath("/check", "/check")).toBe(true);
    expect(isAtPath("/dashboard/", "/dashboard")).toBe(true);
    expect(isAtPath("/stores/caf%C3%A9", "/stores/café")).toBe(true);
    expect(isAtPath("/home", "/home?feed=community")).toBe(true);
    expect(isAtPath("/dashboard/orders", "/dashboard")).toBe(false);
  });

  it("never opens by itself on the ordering screen or the sign-in screens", () => {
    expect(quietPage("/checkout")).toBe(true);
    expect(quietPage("/sign-in")).toBe(true);
    expect(quietPage("/sign-up")).toBe(true);
    expect(quietPage("/home")).toBe(false);
    expect(quietPage("/checkouts")).toBe(false);
  });
});

describe("the spotlight", () => {
  it("draws the dim with a rounded hole (even-odd), or the whole screen", () => {
    const box = { w: 375, h: 812 };
    expect(dimPath(box, null, 12)).toBe("M0 0H375V812H0Z");
    const d = dimPath(box, { x: 8, y: 100, w: 359, h: 60 }, 12);
    expect(d.startsWith("M0 0H375V812H0ZM20 100H355A12 12 0 0 1 367 112")).toBe(true);
    // a hole lower than two corners: the corners shrink to half its height
    expect(dimPath(box, { x: 0, y: 0, w: 100, h: 10 }, 12)).toContain("A5 5");
  });

  it("keeps a full-width part's cut-out just inside the screen (its ring shows all round)", () => {
    expect(insideScreen({ x: -8, y: 200, w: 391, h: 80 }, 375)).toEqual({
      x: SIDE_ROOM,
      y: 200,
      w: 375 - 2 * SIDE_ROOM,
      h: 80,
    });
    const inside = { x: 8, y: 200, w: 359, h: 80 };
    expect(insideScreen(inside, 375)).toEqual(inside);
  });

  it("brings a part's top into view, never past it", () => {
    // already in the upper half: nothing moves
    expect(revealDelta(120, 812)).toBeNull();
    // low on the screen, or above it: its top under the screen's top
    expect(revealDelta(600, 812)).toBe(600 - REVEAL_TOP);
    expect(revealDelta(-300, 812)).toBe(-300 - REVEAL_TOP);
  });

  it("compares places to half a pixel", () => {
    expect(sameRect({ x: 1, y: 1, w: 10, h: 10 }, { x: 1.3, y: 1, w: 10, h: 10.4 })).toBe(true);
    expect(sameRect({ x: 1, y: 1, w: 10, h: 10 }, { x: 2, y: 1, w: 10, h: 10 })).toBe(false);
    expect(sameRect(null, null)).toBe(true);
    expect(sameRect(null, { x: 0, y: 0, w: 1, h: 1 })).toBe(false);
  });

  it("docks the card at the bottom, at the top when the part sits low", () => {
    const viewport = { w: 375, h: 812 };
    const popover = { w: 375 - 2 * PHONE_EDGE, h: 230 };
    const high = place({
      part: { x: 8, y: 120, w: 359, h: 80 },
      popover,
      viewport,
      dir: "ltr",
      phone: true,
    });
    expect(high.side).toBe("dockBottom");
    expect(high.y).toBe(812 - PHONE_EDGE - 230);
    const low = place({
      part: { x: 8, y: 600, w: 359, h: 80 },
      popover,
      viewport,
      dir: "rtl",
      phone: true,
    });
    expect(low.side).toBe("dockTop");
    expect(low.y).toBe(PHONE_EDGE);
    // never over the part
    expect(low.y + 230).toBeLessThan(600);
  });
});

describe("waiting", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("waits for a test, or its time, and stops when cancelled", async () => {
    let ok = false;
    const met = waitFor(
      () => ok,
      10_000,
      () => false,
    );
    ok = true;
    jest.advanceTimersByTime(50);
    await expect(met).resolves.toBe(true);
    const timeout = waitFor(
      () => false,
      1000,
      () => false,
    );
    jest.advanceTimersByTime(1050);
    await expect(timeout).resolves.toBe(true);
    let cancelled = false;
    const stopped = sleep(1000, () => cancelled);
    cancelled = true;
    jest.advanceTimersByTime(50);
    await expect(stopped).resolves.toBe(false);
  });
});
