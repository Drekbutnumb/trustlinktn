import { describe, expect, it } from "@jest/globals";

import {
  clampPan,
  clampScale,
  focusPan,
  isZoomed,
  panLimit,
  pinchPan,
  swipeStep,
  ZOOM,
} from "../zoom";

describe("zoom", () => {
  it("keeps the scale between the fitted proof and 4x", () => {
    expect(clampScale(0.4)).toBe(ZOOM.min);
    expect(clampScale(2.2)).toBe(2.2);
    expect(clampScale(9)).toBe(ZOOM.max);
    expect(isZoomed(1)).toBe(false);
    expect(isZoomed(1.01)).toBe(false);
    expect(isZoomed(1.5)).toBe(true);
  });

  it("never moves a proof's edge inside the frame", () => {
    expect(panLimit(300, 1)).toBe(0);
    expect(panLimit(300, 2)).toBe(150);
    expect(clampPan(400, 300, 2)).toBe(150);
    expect(clampPan(-400, 300, 2)).toBe(-150);
    expect(clampPan(40, 300, 2)).toBe(40);
    expect(clampPan(40, 300, 1)).toBe(0);
  });

  it("zooms a double tap where the finger is", () => {
    expect(focusPan(150, 300, 2.5)).toBe(0);
    const move = focusPan(75, 300, 2);
    expect(move).toBe(75);
    expect(150 + move + 2 * (75 - 150)).toBe(75);
    expect(focusPan(0, 300, 4)).toBe(panLimit(300, 4));
  });

  it("keeps the point under the fingers still while pinching", () => {
    const size = 300;
    const startPan = 0;
    const startFocal = 100;
    const scale = 2;
    const move = pinchPan(startPan, 1, scale, startFocal, startFocal, size);
    expect(150 + move + scale * (startFocal - 150)).toBeCloseTo(startFocal);
    expect(pinchPan(startPan, 1, scale, startFocal, startFocal + 20, size)).toBeCloseTo(move + 20);
    expect(pinchPan(move, scale, 1, startFocal, startFocal, size)).toBe(0);
  });

  it("swipes to the next proof towards the reading direction", () => {
    const width = 340;
    expect(swipeStep(-120, -100, width, false)).toBe(1);
    expect(swipeStep(120, 100, width, false)).toBe(-1);
    expect(swipeStep(120, 100, width, true)).toBe(1);
    expect(swipeStep(-120, -100, width, true)).toBe(-1);
    expect(swipeStep(-40, -900, width, false)).toBe(1);
    expect(swipeStep(-40, -100, width, false)).toBe(0);
    expect(swipeStep(-40, 900, width, false)).toBe(0);
    expect(swipeStep(-10, -2000, width, false)).toBe(0);
  });
});
