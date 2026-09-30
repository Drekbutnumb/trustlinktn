/**
 * The glowing dot of the "Comment on vérifie" section travels along a line
 * above the step cards and pauses at the centre of each one. The drawing
 * hard-codes five stops (10 / 30 / 50 / 70 / 90 %) in an 8 s CSS animation
 * (`tl-travel`); here the same timeline is computed from the number of steps
 * so that adding a step keeps the dot in sync.
 *
 * Drawing timeline (five steps, % of the 8 s cycle):
 *   0 → 14   at stop 1 (fades in during the first 4 %)
 *  14 → 24   moves to stop 2, then waits 14 % … and so on
 *  86 → 96   moves to stop 5
 *  96 → 100  fades out on stop 5
 */

/** Share of the cycle spent waiting on a stop (drawing: 14 %). */
export const TRAVEL_HOLD = 14;
/** Share of the cycle spent moving between two stops (drawing: 10 %). */
export const TRAVEL_MOVE = 10;
/** Fade in at the first stop and fade out at the last one (drawing: 4 %). */
export const TRAVEL_FADE = 4;
/** Seconds of the five-step cycle of the drawing; grows with the step count. */
export const TRAVEL_DURATION = 8;

/** Centre of each step as a percentage of the track width (five steps: 10, 30, 50, 70, 90). */
export function stepCentres(count: number): number[] {
  if (!Number.isInteger(count) || count <= 0) return [];
  return Array.from({ length: count }, (_, index) => ((2 * index + 1) * 100) / (2 * count));
}

export interface TravelKeyframes {
  /** `left` of the dot at each keyframe, e.g. "10%". */
  left: string[];
  /** Opacity at each keyframe: fades in at the start, out at the end. */
  opacity: number[];
  /** Position of each keyframe in the cycle, 0 → 1, strictly increasing. */
  times: number[];
  /** Cycle length in seconds (8 s for five steps). */
  duration: number;
}

const percent = (value: number) => `${Number(value.toFixed(3))}%`;

/**
 * Keyframes of the dot for `count` steps, in the shape Motion's `animate`
 * expects (`left` / `opacity` arrays sharing one `times` array).
 * `null` when there is nothing to travel along.
 */
export function travelKeyframes(count: number): TravelKeyframes | null {
  const centres = stepCentres(count);
  if (centres.length === 0) return null;

  const points: Array<{ at: number; left: number; opacity: number }> = [];
  const first = centres[0];
  points.push({ at: 0, left: first, opacity: 0 });
  points.push({ at: TRAVEL_FADE, left: first, opacity: 1 });

  let end = TRAVEL_HOLD;
  if (centres.length === 1) {
    points.push({ at: TRAVEL_HOLD - TRAVEL_FADE, left: first, opacity: 1 });
    points.push({ at: TRAVEL_HOLD, left: first, opacity: 0 });
  } else {
    for (let index = 0; index < centres.length - 1; index += 1) {
      const holdEnd = TRAVEL_HOLD + index * (TRAVEL_HOLD + TRAVEL_MOVE);
      const moveEnd = holdEnd + TRAVEL_MOVE;
      points.push({ at: holdEnd, left: centres[index], opacity: 1 });
      points.push({ at: moveEnd, left: centres[index + 1], opacity: 1 });
      end = moveEnd + TRAVEL_FADE;
    }
    points.push({ at: end, left: centres[centres.length - 1], opacity: 0 });
  }

  return {
    left: points.map((p) => percent(p.left)),
    opacity: points.map((p) => p.opacity),
    times: points.map((p) => p.at / end),
    duration: (TRAVEL_DURATION * end) / 100,
  };
}
