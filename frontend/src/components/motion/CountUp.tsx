"use client";

import { animate, useInView, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef } from "react";

import { MOTION_TAGS, type MotionTagName, type MotionTagProps } from "./motionTag";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface CountUpProps extends Omit<MotionTagProps, "ref" | "children"> {
  to: number;
  from?: number;
  duration?: number;
  delay?: number;
  decimals?: number;
  format?: (value: number) => string;
  once?: boolean;
  as?: MotionTagName;
  onComplete?: () => void;
}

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced, to, from, duration, delay, value]);

  const Tag = MOTION_TAGS[as];
  return (
    <Tag ref={ref} {...rest}>
      {text}
    </Tag>
  );
}
