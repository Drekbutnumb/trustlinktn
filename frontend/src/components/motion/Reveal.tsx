"use client";

import { MOTION_TAGS, type MotionTagName, type MotionTagProps } from "./motionTag";
import { REVEAL_DURATION, REVEAL_EASE, REVEAL_Y } from "./timing";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface RevealProps extends Omit<
  MotionTagProps,
  "initial" | "animate" | "whileInView" | "viewport" | "transition"
> {
  /** HTML tag to render (default `div`). */
  as?: MotionTagName;
  /** Delay in seconds (the drawing staggers siblings by 0.12 s). */
  delay?: number;
  /** Rise distance in px (drawing: 14). */
  y?: number;
  /** Duration in seconds (drawing: 0.5). */
  duration?: number;
  /** Animate only the first time it enters the viewport (default). */
  once?: boolean;
  /** How much of the element must be visible before it reveals. */
  amount?: "some" | "all" | number;
}

/**
 * Children fade in and rise when they enter the viewport. Under reduced
 * motion the element renders in its final state, with no animation at all.
 */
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
