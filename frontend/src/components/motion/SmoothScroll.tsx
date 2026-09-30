"use client";

import "lenis/dist/lenis.css";

import type { LenisOptions } from "lenis";
import { ReactLenis, useLenis } from "lenis/react";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export { useLenis };

/**
 * Lenis settings for the site.
 *
 * Touch devices: kept native on purpose. `syncTouch: false` (Lenis' default)
 * means Lenis never takes over touch scrolling — momentum, rubber-banding and
 * the collapsing address bar stay exactly as the phone does them — and only
 * wheel / trackpad input is smoothed. So there is nothing to detect or
 * disable for phones; the same provider runs everywhere.
 *
 * `anchors: true` makes in-page links (`#verif`, the scroll hint) glide.
 * `respectReducedMotion` is Lenis' own safety net; the component below also
 * unmounts Lenis entirely when the visitor prefers reduced motion.
 */
export const LENIS_DEFAULTS: LenisOptions = {
  lerp: 0.1,
  smoothWheel: true,
  syncTouch: false,
  anchors: true,
  autoRaf: true,
  respectReducedMotion: true,
};

export interface SmoothScrollProps {
  children: ReactNode;
  /** Overrides merged over {@link LENIS_DEFAULTS}. */
  options?: LenisOptions;
}

/**
 * Lenis smooth scrolling on the window (`root`), no wrapper element.
 *
 * Works with motion's `useScroll`: Lenis scrolls the real window each frame,
 * so native scroll events (and therefore every scroll-linked motion value)
 * keep firing. Under `prefers-reduced-motion` the children render alone and
 * the browser scrolls natively.
 */
export function SmoothScroll({ children, options }: SmoothScrollProps) {
  const reduced = usePrefersReducedMotion();
  if (reduced) return <>{children}</>;
  return (
    <ReactLenis root options={{ ...LENIS_DEFAULTS, ...options }}>
      {children}
    </ReactLenis>
  );
}

export interface MotionProviderProps extends SmoothScrollProps {
  /** Lenis overrides (same as `SmoothScroll`'s `options`). */
  lenis?: LenisOptions;
}

/**
 * One provider for the app layout: motion's global `reducedMotion="user"`
 * (transform animations off for those who asked, opacity kept) plus
 * {@link SmoothScroll}.
 */
export function MotionProvider({ children, lenis, options }: MotionProviderProps) {
  // The hook also follows the hidden `?motion=` override (usePrefersReducedMotion.ts).
  const reduced = usePrefersReducedMotion();
  return (
    <MotionConfig reducedMotion={reduced ? "always" : "never"}>
      <SmoothScroll options={lenis ?? options}>{children}</SmoothScroll>
    </MotionConfig>
  );
}
