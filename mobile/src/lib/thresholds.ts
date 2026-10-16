// SYNCED FROM frontend/src/lib/thresholds.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

/**
 * The thresholds the landing page explains ("Comment on vérifie", the level map) are settings an
 * admin can change (CLAUDE.md, design for change): `GET /reference` gives them in `limits`
 * (`ai_fast_track_threshold`, a share of 0..1; `corroboration_min_reporters`), and the words take
 * them as ICU arguments (`{fastTrack}` %, `{minReporters}`). Until the reference answers (or if it
 * cannot), today's defaults stand in, so the sentence never shows a hole.
 */
import { useMemo } from "react";

import { useReference } from "@/lib/api";

/** A type, not an interface: it goes straight in as the ICU values of `t()`. */
export type Thresholds = {
  /** The AI fast track's confidence, in whole percent ("≥ 90 %"). */
  fastTrack: number;
  /** Independent reporters needed for "Corroborés" ("≥ 2 indépendants"). */
  minReporters: number;
};

/** The backend's defaults (services/ai/settings.py, services/settings.py). */
export const DEFAULT_THRESHOLDS: Thresholds = { fastTrack: 90, minReporters: 2 };

/** The thresholds from `GET /reference` limits, today's defaults for a missing or odd value. */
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

/** The thresholds for this page's words (one `GET /reference` per session, shared). */
export function useThresholds(): Thresholds {
  const { data } = useReference();
  const limits = data?.limits as Record<string, unknown> | undefined;
  return useMemo(() => thresholdsOf(limits), [limits]);
}
