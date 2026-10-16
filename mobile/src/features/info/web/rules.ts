// SYNCED FROM frontend/src/features/info/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The numbers of "Règles des litiges" (pure, tested in `__tests__/rules.test.ts`). Every deadline
 * and threshold is a setting an admin can change: they come from `GET /reference` (`limits`, and
 * each claim type's own answer window), never from the page. A number the reference does not give
 * is `null`, and the page then says the rule without a number.
 */
import type { OutcomeGroup } from "./data";

export interface DisputeNumbers {
  /** Days the reported side has to answer: one claim type to another (the default included). */
  answer: { min: number; max: number } | null;
  /** Days of each later turn (`thread_turn_window_days`). */
  turnDays: number | null;
  /** Replies per side before a moderator decides (`thread_max_rounds_per_side`). */
  rounds: number | null;
  /** Days to appeal a moderator's decision (`appeal_window_days`). */
  appealDays: number | null;
  /** Photos or screenshots a claim needs at least (`claim_min_photos`). */
  minPhotos: number | null;
  /** Independent reporters for "corroborés" (`corroboration_min_reporters`). */
  minReporters: number | null;
  /** The AI fast track's confidence, in whole percent (`ai_fast_track_threshold`, 0..1). */
  fastTrack: number | null;
}

interface ReferenceLike {
  limits?: Record<string, unknown> | null;
  claim_types?: readonly { response_window_days?: number | null }[] | null;
}

const whole = (value: unknown, min = 1): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= min ? value : null;

/** The page's numbers from the reference (all `null` until it answers). */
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

/** The outcomes of the reference, by who sets them; an unknown `set_by` is left out. */
export function outcomesBySetter<T extends { code: string; set_by: string }>(
  outcomes: readonly T[] | null | undefined,
): Record<OutcomeGroup, T[]> {
  const out: Record<OutcomeGroup, T[]> = { both_parties: [], system: [], moderator: [] };
  for (const o of outcomes ?? []) {
    if (o.set_by in out) out[o.set_by as OutcomeGroup].push(o);
  }
  return out;
}

/** "known" / "unknown": the ICU `select` value of a sentence that may carry a number. */
export function known(value: unknown): "known" | "unknown" {
  return value === null || value === undefined ? "unknown" : "known";
}
