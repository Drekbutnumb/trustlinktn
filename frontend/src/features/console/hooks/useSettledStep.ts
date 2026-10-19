"use client";

import { useEffect, useState } from "react";

import { STEP_ANNOUNCE_MS } from "../data";
import type { ScanState } from "../types";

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
