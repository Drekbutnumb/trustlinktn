import type { OutcomeGroup } from "./data";

export interface DisputeNumbers {
  answer: { min: number; max: number } | null;
  turnDays: number | null;
  rounds: number | null;
  appealDays: number | null;
  minPhotos: number | null;
  minReporters: number | null;
  fastTrack: number | null;
}

interface ReferenceLike {
  limits?: Record<string, unknown> | null;
  claim_types?: readonly { response_window_days?: number | null }[] | null;
}

const whole = (value: unknown, min = 1): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min ? value : null;

export function disputeNumbers(reference: ReferenceLike | null | undefined): DisputeNumbers {
  const limits = reference?.limits ?? {};
  const share = limits.ai_fast_track_threshold;
  const windows = [
    ...(reference?.claim_types ?? []).map((c) => whole(c.response_window_days)),
    whole(limits.default_response_window_days),
  ].filter((n): n is number => n !== null);
  return {
    answer: windows.length ? { min: Math.min(...windows), max: Math.max(...windows) } : null,
    turnDays: whole(limits.thread_turn_window_days),
    rounds: whole(limits.thread_max_rounds_per_side),
    appealDays: whole(limits.appeal_window_days),
    minPhotos: whole(limits.claim_min_photos),
    minReporters: whole(limits.corroboration_min_reporters),
    fastTrack:
      typeof share === "number" && share > 0 && share <= 1 ? Math.round(share * 100) : null,
  };
}

export function outcomesBySetter<T extends { code: string; set_by: string }>(
  outcomes: readonly T[] | null | undefined,
): Record<OutcomeGroup, T[]> {
  const out: Record<OutcomeGroup, T[]> = { both_parties: [], system: [], moderator: [] };
  for (const o of outcomes ?? []) {
    if (o.set_by in out) out[o.set_by as OutcomeGroup].push(o);
  }
  return out;
}

export function known(value: unknown): "known" | "unknown" {
  return value === null || value === undefined ? "unknown" : "known";
}
