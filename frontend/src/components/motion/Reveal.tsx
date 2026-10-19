"use client";

import { MOTION_TAGS, type MotionTagName, type MotionTagProps } from "./motionTag";
import { REVEAL_DURATION, REVEAL_EASE, REVEAL_Y } from "./timing";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface RevealProps extends Omit<
  MotionTagProps,
  "initial" | "animate" | "whileInView" | "viewport" | "transition"
> {
  as?: MotionTagName;
  delay?: number;
  y?: number;
  duration?: number;
  once?: boolean;
  amount?: "some" | "all" | number;
}

export function Reveal({
  as = "div",
  delay = 0,
  y = REVEAL_Y,
  duration = REVEAL_DURATION,
  once = true,
  amount = 0.2,
  children,
  ...rest
}: RevealProps) {
  const reduced = usePrefersReducedMotion();
  const Tag = MOTION_TAGS[as];

  if (reduced) {
    return <Tag {...rest}>{children}</Tag>;
  }

  return (
    <Tag
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, amount }}
      transition={{ duration, delay, ease: REVEAL_EASE }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
