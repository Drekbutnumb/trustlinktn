"use client";

import { clsx } from "clsx";
import { motion, useScroll, useSpring } from "motion/react";

import styles from "./motion.module.css";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface ScrollProgressProps {
  className?: string;
}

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
