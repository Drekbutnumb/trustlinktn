"use client";

import { clsx } from "clsx";
import { motion, useScroll, useSpring } from "motion/react";

import styles from "./motion.module.css";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface ScrollProgressProps {
  className?: string;
}

/**
 * The fixed 3 px red line at the top of the page whose length is the real
 * scroll progress (motion `useScroll`). The length is applied with `scaleX`
 * (composited, no layout per frame) and smoothed with a spring; under
 * reduced motion the raw progress is used, so the line still tells where you
 * are but never overshoots or eases.
 */
export function ScrollProgress({ className }: ScrollProgressProps) {
  const { scrollYProgress } = useScroll();
  const smooth = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });
  const reduced = usePrefersReducedMotion();

  return (
    <motion.div
      aria-hidden="true"
      className={clsx(styles.progress, className)}
      style={{ scaleX: reduced ? scrollYProgress : smooth }}
    />
  );
}
