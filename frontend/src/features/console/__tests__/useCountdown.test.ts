import { describe, expect, it } from "vitest";

import { WAIT_MINUTES_ABOVE_S, secondsLeft, waitOf } from "../hooks/useCountdown";

describe("secondsLeft", () => {
  it("rounds up and never goes below zero", () => {
    expect(secondsLeft(null, 1_000)).toBe(0);
    expect(secondsLeft(4_000, 1_000)).toBe(3);
    expect(secondsLeft(4_000, 1_001)).toBe(3);
    expect(secondsLeft(4_000, 3_999)).toBe(1);
    expect(secondsLeft(4_000, 4_000)).toBe(0);
    expect(secondsLeft(4_000, 9_000)).toBe(0);
  });
});

describe("waitOf", () => {
  it("says seconds up to a minute", () => {
    expect(waitOf(0)).toEqual({ unit: "seconds", value: 0 });
    expect(waitOf(3)).toEqual({ unit: "seconds", value: 3 });
    expect(waitOf(WAIT_MINUTES_ABOVE_S)).toEqual({ unit: "seconds", value: 60 });
  });

  it("says whole minutes above, rounded up (never less than the real wait)", () => {
    expect(waitOf(61)).toEqual({ unit: "minutes", value: 2 });
    expect(waitOf(120)).toEqual({ unit: "minutes", value: 2 });
    expect(waitOf(121)).toEqual({ unit: "minutes", value: 3 });
    // A one-hour window that has just started.
    expect(waitOf(3412)).toEqual({ unit: "minutes", value: 57 });
    expect(waitOf(3600)).toEqual({ unit: "minutes", value: 60 });
  });
});
