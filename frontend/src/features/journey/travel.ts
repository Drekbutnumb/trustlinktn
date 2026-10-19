export const TRAVEL_HOLD = 14;
export const TRAVEL_MOVE = 10;
export const TRAVEL_FADE = 4;
export const TRAVEL_DURATION = 8;

export function stepCentres(count: number): number[] {
  if (!Number.isInteger(count) || count <= 0) return [];
  return Array.from({ length: count }, (_, index) => ((2 * index + 1) * 100) / (2 * count));
}

export interface TravelKeyframes {
  left: string[];
  opacity: number[];
  times: number[];
  duration: number;
}

const percent = (value: number) => `${Number(value.toFixed(3))}%`;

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
