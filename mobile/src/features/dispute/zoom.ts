/**
 * The proof viewer's phone touch, as pure numbers (tested in `__tests__/zoom.test.ts`): how far a
 * proof zooms, how far a zoomed proof may move, where a double tap zooms to, and when a swipe goes
 * to the previous or the next proof. Every function is a worklet: the gestures call them on the UI
 * thread (`ZoomFrame`), the tests on the JS thread.
 */

export const ZOOM = {
  /** The proof as it fits the frame. */
  min: 1,
  /** Small text of a screenshot reads at 4x on a 375 px screen. */
  max: 4,
  /** Where a double tap zooms to. */
  double: 2.5,
  /** Under this the proof counts as not zoomed (pinches end a hair above 1). */
  rest: 1.02,
  /** A swipe goes on past this share of the frame's width... */
  swipeShare: 0.22,
  /** ...or when it is this fast (px/s) and long enough. */
  swipeVelocity: 650,
  swipeMinDistance: 24,
  /** While swiping, the proof follows the finger by this much (none with reduced motion). */
  follow: 0.35,
} as const;

export function clampScale(scale: number): number {
  "worklet";
  return Math.min(ZOOM.max, Math.max(ZOOM.min, scale));
}

export function isZoomed(scale: number): boolean {
  "worklet";
  return scale > ZOOM.rest;
}

/** How far the proof may move on one axis at this scale before its edge leaves the frame. */
export function panLimit(size: number, scale: number): number {
  "worklet";
  return Math.max(0, (size * (scale - 1)) / 2);
}

export function clampPan(value: number, size: number, scale: number): number {
  "worklet";
  const limit = panLimit(size, scale);
  return Math.min(limit, Math.max(-limit, value));
}

/**
 * The move that keeps the point under the fingers still while the scale changes from `startScale`
 * to `scale` (the transform is translate, then scale around the frame's centre). `focal` is where
 * the fingers are now, `startFocal` where they were when the pinch began, both on one axis of the
 * frame.
 */
export function pinchPan(
  startPan: number,
  startScale: number,
  scale: number,
  startFocal: number,
  focal: number,
  size: number,
): number {
  "worklet";
  const centre = size / 2;
  const ratio = startScale > 0 ? scale / startScale : 1;
  return clampPan(focal - centre - ratio * (startFocal - centre - startPan), size, scale);
}

/** A double tap at `point` (one axis of the frame) zooms there: the move that keeps it under the finger. */
export function focusPan(point: number, size: number, scale: number): number {
  "worklet";
  return clampPan((size / 2 - point) * (scale - 1), size, scale);
}

/**
 * The step a horizontal swipe makes: 1 the next proof, -1 the previous one, 0 none. In Arabic the
 * proofs read from right to left, so the next one comes from the left (a swipe to the right).
 */
export function swipeStep(dx: number, vx: number, width: number, rtl: boolean): -1 | 0 | 1 {
  "worklet";
  const far = width > 0 && Math.abs(dx) > width * ZOOM.swipeShare;
  // A quick flick counts too, unless the finger was already coming back.
  const fast =
    Math.abs(vx) > ZOOM.swipeVelocity &&
    Math.abs(dx) > ZOOM.swipeMinDistance &&
    Math.sign(vx) === Math.sign(dx);
  if (!far && !fast) return 0;
  const toNext = rtl ? dx > 0 : dx < 0;
  return toNext ? 1 : -1;
}
