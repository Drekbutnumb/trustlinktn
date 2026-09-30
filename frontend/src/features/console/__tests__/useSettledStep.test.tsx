// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { STEP_ANNOUNCE_MS } from "../data";
import { initialScanState } from "../hooks/useScan";
import { useSettledStep } from "../hooks/useSettledStep";
import type { ScanState } from "../types";

const scanning = (run: number, step: number): ScanState => ({
  ...initialScanState("buyer"),
  phase: "scanning",
  run,
  step,
});

function renderStep(initial: ScanState) {
  return renderHook(({ state }: { state: ScanState }) => useSettledStep(state), {
    initialProps: { state: initial },
  });
}

const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useSettledStep", () => {
  it("names a step once it has stayed active for the delay, keeping the previous one meanwhile", () => {
    const { result, rerender } = renderStep(scanning(1, 0));
    expect(result.current).toBeNull();
    tick(STEP_ANNOUNCE_MS);
    expect(result.current).toBe(0);

    rerender({ state: scanning(1, 1) });
    expect(result.current).toBe(0);
    tick(STEP_ANNOUNCE_MS - 1);
    expect(result.current).toBe(0);
    tick(1);
    expect(result.current).toBe(1);
  });

  it("a burst of ticks settles on the step it lands on only", () => {
    const { result, rerender } = renderStep(scanning(1, 0));
    tick(STEP_ANNOUNCE_MS);
    rerender({ state: scanning(1, 1) });
    rerender({ state: scanning(1, 2) });
    rerender({ state: scanning(1, 3) });
    expect(result.current).toBe(0);
    tick(STEP_ANNOUNCE_MS);
    expect(result.current).toBe(3);
  });

  it("is null outside the scanning phase and for a new run until its own step settles", () => {
    const { result, rerender } = renderStep(scanning(1, 2));
    tick(STEP_ANNOUNCE_MS);
    expect(result.current).toBe(2);

    rerender({ state: { ...scanning(1, 4), phase: "report" } });
    expect(result.current).toBeNull();

    rerender({ state: scanning(2, 0) });
    expect(result.current).toBeNull();
    tick(STEP_ANNOUNCE_MS);
    expect(result.current).toBe(0);
  });

  it("never names a step ahead of the current one (runs restart at 0 after a mode change)", () => {
    const { result, rerender } = renderStep(scanning(1, 2));
    tick(STEP_ANNOUNCE_MS);
    expect(result.current).toBe(2);

    rerender({ state: initialScanState("store") });
    expect(result.current).toBeNull();
    // Back in buyer mode a later scan is run 1 again: the old value must not surface.
    rerender({ state: scanning(1, 0) });
    expect(result.current).toBeNull();
    rerender({ state: scanning(1, 1) });
    expect(result.current).toBeNull();
  });
});
