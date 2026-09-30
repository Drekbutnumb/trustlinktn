"use client";

import { useEffect, useState } from "react";

import { STEP_ANNOUNCE_MS } from "../data";
import type { ScanState } from "../types";

/**
 * The scan step the live region may name: `state.step` once it has stayed active for
 * `delayMs` (a burst of ticks, e.g. a background tab catching up, settles on the step
 * it lands on), `null` outside the scanning phase and until the first step settles.
 *
 * The settled value is keyed by the scan's `run` and never exceeds the current step:
 * a value left by an earlier scan can only surface again for the same run number
 * (runs restart at 0 after a mode change) once that step is reached anyway, in which
 * case the step is named without its delay, nothing more.
 */
export function useSettledStep(state: ScanState, delayMs = STEP_ANNOUNCE_MS): number | null {
  const scanning = state.phase === "scanning";
  const { run, step } = state;
  const [settled, setSettled] = useState<{ run: number; step: number } | null>(null);

  useEffect(() => {
    if (!scanning) return;
    const timer = setTimeout(() => setSettled({ run, step }), delayMs);
    return () => clearTimeout(timer);
  }, [scanning, run, step, delayMs]);

  if (!scanning || !settled || settled.run !== run || settled.step > step) return null;
  return settled.step;
}
