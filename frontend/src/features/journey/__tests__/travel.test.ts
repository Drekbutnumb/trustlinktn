import { describe, expect, it } from "vitest";

import { stepCentres, travelKeyframes, TRAVEL_DURATION } from "../travel";

describe("stepCentres", () => {
  it("puts five steps at 10 / 30 / 50 / 70 / 90 % like the drawing", () => {
    expect(stepCentres(5)).toEqual([10, 30, 50, 70, 90]);
  });

  it("centres any number of steps on their card", () => {
    expect(stepCentres(4)).toEqual([12.5, 37.5, 62.5, 87.5]);
    expect(stepCentres(1)).toEqual([50]);
  });

  it("is empty without steps", () => {
    expect(stepCentres(0)).toEqual([]);
    expect(stepCentres(-2)).toEqual([]);
    expect(stepCentres(2.5)).toEqual([]);
  });
});

describe("travelKeyframes", () => {
  it("reproduces the drawing's tl-travel timeline for five steps", () => {
    const frames = travelKeyframes(5);
    expect(frames).not.toBeNull();
    const { left, opacity, times, duration } = frames!;

    expect(duration).toBe(TRAVEL_DURATION);
    // 0 % fade-in start, 4 % visible, then 14/24, 38/48, 62/72, 86/96, fade-out at 100.
    expect(times.map((t) => Math.round(t * 100))).toEqual([
      0, 4, 14, 24, 38, 48, 62, 72, 86, 96, 100,
    ]);
    expect(left).toEqual([
      "10%",
      "10%",
      "10%",
      "30%",
      "30%",
      "50%",
      "50%",
      "70%",
      "70%",
      "90%",
      "90%",
    ]);
    expect(opacity).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0]);
  });

  it("adds a stop, and the time to reach it, when a step is added", () => {
    const frames = travelKeyframes(6)!;
    const stops = [...new Set(frames.left)];
    expect(stops).toEqual(["8.333%", "25%", "41.667%", "58.333%", "75%", "91.667%"]);
    // 24 % of the five-step cycle per extra step: 8 s × 124 / 100.
    expect(frames.duration).toBeCloseTo(9.92, 5);
    expect(frames.times[0]).toBe(0);
    expect(frames.times.at(-1)).toBe(1);
    for (let i = 1; i < frames.times.length; i += 1) {
      expect(frames.times[i]).toBeGreaterThan(frames.times[i - 1]);
    }
    expect(frames.left).toHaveLength(frames.opacity.length);
    expect(frames.left).toHaveLength(frames.times.length);
  });

  it("only fades in and out on the spot for a single step", () => {
    const frames = travelKeyframes(1)!;
    expect(new Set(frames.left)).toEqual(new Set(["50%"]));
    expect(frames.opacity[0]).toBe(0);
    expect(frames.opacity.at(-1)).toBe(0);
    expect(frames.times.at(-1)).toBe(1);
  });

  it("has nothing to draw without steps", () => {
    expect(travelKeyframes(0)).toBeNull();
  });
});
