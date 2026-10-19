"use client";

import "lenis/dist/lenis.css";

import type { LenisOptions } from "lenis";
import { ReactLenis, useLenis } from "lenis/react";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export { useLenis };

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
  options?: LenisOptions;
}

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
  lenis?: LenisOptions;
}

export function MotionProvider({ children, lenis, options }: MotionProviderProps) {
  const reduced = usePrefersReducedMotion();
  return (
    <MotionConfig reducedMotion={reduced ? "always" : "never"}>
      <SmoothScroll options={lenis ?? options}>{children}</SmoothScroll>
    </MotionConfig>
  );
}
