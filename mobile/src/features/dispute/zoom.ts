export const ZOOM = {
  min: 1,
  max: 4,
  double: 2.5,
  rest: 1.02,
  swipeShare: 0.22,
  swipeVelocity: 650,
  swipeMinDistance: 24,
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

export function panLimit(size: number, scale: number): number {
  "worklet";
  return Math.max(0, (size * (scale - 1)) / 2);
}

export function clampPan(value: number, size: number, scale: number): number {
  "worklet";
  const limit = panLimit(size, scale);
  return Math.min(limit, Math.max(-limit, value));
}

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

export function focusPan(point: number, size: number, scale: number): number {
  "worklet";
  return clampPan((size / 2 - point) * (scale - 1), size, scale);
}

export function swipeStep(dx: number, vx: number, width: number, rtl: boolean): -1 | 0 | 1 {
  "worklet";
  const far = width > 0 && Math.abs(dx) > width * ZOOM.swipeShare;
  const fast =
    Math.abs(vx) > ZOOM.swipeVelocity &&
    Math.abs(dx) > ZOOM.swipeMinDistance &&
    Math.sign(vx) === Math.sign(dx);
  if (!far && !fast) return 0;
  const toNext = rtl ? dx > 0 : dx < 0;
  return toNext ? 1 : -1;
}
