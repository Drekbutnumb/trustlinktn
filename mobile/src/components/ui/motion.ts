/**
 * The app's one motion language (the website's at the same time): calm, precise, quick. Only
 * transforms and opacity move, on the UI thread (Reanimated worklets, or React Native's Animated
 * with the native driver); springs are critically damped (they settle without ever passing their
 * mark: never a bounce); what closes goes faster than what opens. Under reduced motion (the
 * phone's setting, Android's "Supprimer les animations", or Paramètres › Réduire les animations:
 * the theme's `reducedMotion`) nothing moves: at most a short fade.
 *
 * - screens: `useStackMotion` / `useTabMotion` / `ScreenEnter` (transitions.tsx): a push slides in
 *   from the end side (flipped in Arabic) with the phone's own transition, a tab crossfades;
 * - windows: `Window` (window.tsx) under every Sheet, the guide's windows, the full-screen
 *   windows and the photo viewers: the backdrop fades, the window rises on `SPRINGS.rise`, closes
 *   on `EXITS.window`, follows a drag down and leaves with the finger's speed;
 * - small things: the press (`press.tsx`, `SPRINGS.press`), the Segmented's indicator
 *   (`SPRINGS.glide`), toasts (from the top), content replacing its skeletons (`Reveal`).
 *
 * The numbers are the ones every piece uses: change them here, never in a component. The timed
 * ones come from the website's tokens (frontend/src/styles/tokens.css "windows", synced into
 * `@/shared/tokens`): the same curves and lengths on both, the phone adding its springs (a finger
 * lets go with a speed) and its own push between screens.
 */
import { Easing as RNEasing } from "react-native";

import { durations, easings } from "@/shared/tokens";

/** A spring (stiffness, damping, mass): the same numbers for Reanimated and Animated.spring. */
export interface SpringSpec {
  stiffness: number;
  damping: number;
  mass: number;
}

/** Critically damped: the damping that settles fastest without passing the mark. */
function critical(stiffness: number, mass = 1): SpringSpec {
  return { stiffness, damping: 2 * Math.sqrt(stiffness * mass), mass };
}

export const SPRINGS = {
  /** A window rising, a toast arriving, a dragged sheet going back: about 350 ms to rest. */
  rise: critical(320),
  /** A pressed surface shrinking and coming back: about 120 ms you can see. */
  press: critical(1000),
  /** An indicator moving to its new place (the Segmented control). */
  glide: critical(520),
} as const;

/** cubic-bezier control points (x1, y1, x2, y2). */
export type Bezier = readonly [number, number, number, number];

export const CURVES = {
  /** Things arriving: a quick start, a long soft landing, no overshoot (--ease-emph). */
  out: easings.emph as Bezier,
  /** Things leaving: they gather speed and are gone (--ease-exit). */
  in: easings.exit as Bezier,
} as const;

/** Leaving is quicker than arriving (ms). */
export const EXITS = {
  /** A sheet or a toast going away (--dur-drawer-out). */
  window: durations.drawerOut,
  /** A full-screen window going down: the whole screen's height, a little longer. */
  screen: durations.drawerOut + 40,
  /** A photo viewer fading out (--dur-win-out). */
  photo: durations.winOut,
} as const;

/** Fades (ms): reduced motion's only movement, content replacing its skeletons, a tab switch. */
export const FADES = {
  /** A window under reduced motion (--dur-win-out). */
  quick: durations.winOut,
  /** A tab switch (one tab fades out, the other in). */
  tab: 200,
  /** Content replacing its skeletons (--dur-win). */
  reveal: durations.win,
} as const;

/** How far things travel when they only hint at a direction (px). */
export const TRAVEL = {
  /** A toast coming down from the top. */
  toast: 18,
  /** Content replacing its skeletons rises this little (the website's --win-rise). */
  reveal: 6,
  /** A tab arriving rises this little (the website's --page-rise). */
  tab: 8,
  /** A screen in the browser build slides in this far from the end side. */
  screen: 28,
  /** A window's route in the browser build rises this far. */
  rise: 56,
  /** A photo viewer opens from this scale (the website's --win-scale). */
  photoScale: 0.97,
} as const;

/** A dragged sheet closes past this share of its height, or faster than `fling` px/s. */
export const DISMISS = { share: 0.28, fling: 900, slop: 8 } as const;

/** React Native's Animated.spring config for a spring of the language (native driver ready). */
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

/** React Native's Animated easing for a curve of the language. */
export function animatedCurve(curve: Bezier) {
  return RNEasing.bezier(curve[0], curve[1], curve[2], curve[3]);
}

/**
 * The time a sheet takes to leave from where a drag let it go, at about the finger's speed
 * (an ease-out starts at twice its average speed), never slower than a normal exit.
 */
export function flingDuration(remaining: number, velocity: number): number {
  "worklet";
  const speed = Math.max(Math.abs(velocity), 600);
  const ms = ((2 * Math.max(remaining, 0)) / speed) * 1000;
  return Math.min(EXITS.window + 60, Math.max(120, ms));
}

/** Whether a drag let go at `offset` px (of a sheet `height` high) with `velocity` closes it. */
export function dragCloses(offset: number, height: number, velocity: number): boolean {
  "worklet";
  if (height <= 0) return false;
  return offset > height * DISMISS.share || (velocity > DISMISS.fling && offset > 0);
}

/** A drag above the resting place resists (rubber band): a quarter of the finger, at most 24 px. */
export function resist(offset: number): number {
  "worklet";
  return offset >= 0 ? offset : -Math.min(24, -offset / 4);
}
