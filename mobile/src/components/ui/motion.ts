import { Easing as RNEasing } from "react-native";

import { durations, easings } from "@/shared/tokens";

export interface SpringSpec {
  stiffness: number;
  damping: number;
  mass: number;
}

function critical(stiffness: number, mass = 1): SpringSpec {
  return { stiffness, damping: 2 * Math.sqrt(stiffness * mass), mass };
}

export const SPRINGS = {
  rise: critical(320),
  press: critical(1000),
  glide: critical(520),
} as const;

export type Bezier = readonly [number, number, number, number];

export const CURVES = {
  out: easings.emph as Bezier,
  in: easings.exit as Bezier,
} as const;

export const EXITS = {
  window: durations.drawerOut,
  screen: durations.drawerOut + 40,
  photo: durations.winOut,
} as const;

export const FADES = {
  quick: durations.winOut,
  tab: 200,
  reveal: durations.win,
} as const;

export const TRAVEL = {
  toast: 18,
  reveal: 6,
  tab: 8,
  screen: 28,
  rise: 56,
  photoScale: 0.97,
} as const;

export const DISMISS = { share: 0.28, fling: 900, slop: 8 } as const;

export function animatedSpring(spec: SpringSpec) {
  return {
    stiffness: spec.stiffness,
    damping: spec.damping,
    mass: spec.mass,
    overshootClamping: true,
    restDisplacementThreshold: 0.001,
    restSpeedThreshold: 0.001,
  };
}

export function animatedCurve(curve: Bezier) {
  return RNEasing.bezier(curve[0], curve[1], curve[2], curve[3]);
}

export function flingDuration(remaining: number, velocity: number): number {
  "worklet";
  const speed = Math.max(Math.abs(velocity), 600);
  const ms = ((2 * Math.max(remaining, 0)) / speed) * 1000;
  return Math.min(EXITS.window + 60, Math.max(120, ms));
}

export function dragCloses(offset: number, height: number, velocity: number): boolean {
  "worklet";
  if (height <= 0) return false;
  return offset > height * DISMISS.share || (velocity > DISMISS.fling && offset > 0);
}

export function resist(offset: number): number {
  "worklet";
  return offset >= 0 ? offset : -Math.min(24, -offset / 4);
}
