"use client";

import { useMemo } from "react";

import { useReference } from "@/lib/api";

export type Thresholds = {
  fastTrack: number;
  minReporters: number;
};

export const DEFAULT_THRESHOLDS: Thresholds = { fastTrack: 90, minReporters: 2 };

export function thresholdsOf(limits: Record<string, unknown> | null | undefined): Thresholds {
  const share = limits?.ai_fast_track_threshold;
  const reporters = limits?.corroboration_min_reporters;
  return {
    fastTrack:
      typeof share === "number" && share > 0 && share <= 1
        ? Math.round(share * 100)
        : DEFAULT_THRESHOLDS.fastTrack,
    minReporters:
      typeof reporters === "number" && Number.isInteger(reporters) && reporters >= 1
        ? reporters
        : DEFAULT_THRESHOLDS.minReporters,
  };
}

export function useThresholds(): Thresholds {
  const { data } = useReference();
  const limits = data?.limits as Record<string, unknown> | undefined;
  return useMemo(() => thresholdsOf(limits), [limits]);
}
