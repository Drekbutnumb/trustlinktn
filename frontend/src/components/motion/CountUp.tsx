"use client";

import { animate, useInView, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef } from "react";

import { MOTION_TAGS, type MotionTagName, type MotionTagProps } from "./motionTag";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface CountUpProps extends Omit<MotionTagProps, "ref" | "children"> {
  /** Final value. */
  to: number;
  /** Starting value (default 0). */
  from?: number;
  /**
   * Seconds. The console counts its facts at 0.22 s per unit after a 0.25 s
   * pause: pass `duration={0.22 * to} delay={0.25}` to reproduce it.
   */
  duration?: number;
  delay?: number;
  /** Decimals kept in the default formatting. */
  decimals?: number;
  /** Custom formatting (e.g. `toLocaleString("fr-TN")`). */
  format?: (value: number) => string;
  /** Count once (default) or every time it comes back into view. */
  once?: boolean;
  /** HTML tag to render (default `span`). */
  as?: MotionTagName;
  onComplete?: () => void;
}

/**
 * A number that counts from `from` to `to` when it becomes visible. The
 * text is written straight from a motion value (no React re-render per
 * frame). Under reduced motion the final value is shown at once.
 */
export function CountUp({
  to,
  from = 0,
  duration = 0.8,
  delay = 0,
  decimals = 0,
  format,
  once = true,
  as = "span",
  onComplete,
  ...rest
}: CountUpProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = usePrefersReducedMotion();
  const inView = useInView(ref, { once, amount: "some" });
  // Without IntersectionObserver (old browsers, jsdom) count immediately.
  const visible = inView || typeof IntersectionObserver === "undefined";

  const value = useMotionValue(from);
  const text = useTransform(value, (v) => (format ? format(v) : v.toFixed(decimals)));

  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      value.set(to);
      onComplete?.();
      return;
    }
    const controls = animate(value, to, { duration, delay, ease: "easeOut", onComplete });
    return () => controls.stop();
    // `onComplete` is intentionally not a dependency: a new callback identity
    // must not restart the count.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced, to, from, duration, delay, value]);

  const Tag = MOTION_TAGS[as];
  return (
    <Tag ref={ref} {...rest}>
      {text}
    </Tag>
  );
}
