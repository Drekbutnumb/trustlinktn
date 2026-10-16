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
    // unzoomed: no move at all
    expect(clampPan(40, 300, 1)).toBe(0);
  });

  it("zooms a double tap where the finger is", () => {
    // the centre stays the centre
    expect(focusPan(150, 300, 2.5)).toBe(0);
    // a tap on the left quarter: the proof moves right so that point stays under the finger
    const move = focusPan(75, 300, 2);
    expect(move).toBe(75);
    // the point under the finger: centre + move + scale * (point - centre) = the point
    expect(150 + move + 2 * (75 - 150)).toBe(75);
    // a tap on the very edge stops at the edge
    expect(focusPan(0, 300, 4)).toBe(panLimit(300, 4));
  });

  it("keeps the point under the fingers still while pinching", () => {
    const size = 300;
    const startPan = 0;
    const startFocal = 100;
    const scale = 2;
    const move = pinchPan(startPan, 1, scale, startFocal, startFocal, size);
    // the content point that was under the fingers is still there
    expect(150 + move + scale * (startFocal - 150)).toBeCloseTo(startFocal);
    // fingers moving together carry the proof along (within the edges)
    expect(pinchPan(startPan, 1, scale, startFocal, startFocal + 20, size)).toBeCloseTo(move + 20);
    // pinching back to 1: centred again
    expect(pinchPan(move, scale, 1, startFocal, startFocal, size)).toBe(0);
  });

  it("swipes to the next proof towards the reading direction", () => {
    const width = 340;
    // a long drag to the left: next (left to right reading)
    expect(swipeStep(-120, -100, width, false)).toBe(1);
    expect(swipeStep(120, 100, width, false)).toBe(-1);
    // in Arabic the next proof comes from the left
    expect(swipeStep(120, 100, width, true)).toBe(1);
    expect(swipeStep(-120, -100, width, true)).toBe(-1);
    // a short quick flick counts, a short slow drag does not
    expect(swipeStep(-40, -900, width, false)).toBe(1);
    expect(swipeStep(-40, -100, width, false)).toBe(0);
    // a flick back (the finger turned round) does not
    expect(swipeStep(-40, 900, width, false)).toBe(0);
    // a tiny jitter does not
    expect(swipeStep(-10, -2000, width, false)).toBe(0);
  });
});
