"use client";

import type { Variants } from "motion/react";

import { MOTION_TAGS, type MotionTagName, type MotionTagProps } from "./motionTag";
import { REVEAL_DURATION, REVEAL_EASE, REVEAL_STEP, REVEAL_Y } from "./timing";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

type VariantProps = "initial" | "animate" | "whileInView" | "viewport" | "transition" | "variants";

export interface StaggerProps extends Omit<MotionTagProps, VariantProps> {
  /** HTML tag to render (default `div`). */
  as?: MotionTagName;
  /** Seconds between two children (drawing: 0.12). */
  step?: number;
  /** Seconds before the first child starts. */
  delay?: number;
  once?: boolean;
  amount?: "some" | "all" | number;
}

/**
 * Reveals its {@link StaggerItem} children one after another when the group
 * enters the viewport. Under reduced motion everything renders static.
 */
export function Stagger({
  as = "div",
  step = REVEAL_STEP,
  delay = 0,
  once = true,
  amount = 0.2,
  children,
  ...rest
}: StaggerProps) {
  const reduced = usePrefersReducedMotion();
  const Tag = MOTION_TAGS[as];

  if (reduced) {
    return <Tag {...rest}>{children}</Tag>;
  }

  const variants: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: step, delayChildren: delay } },
  };

  return (
    <Tag
      variants={variants}
      initial="hidden"
      whileInView="show"
      viewport={{ once, amount }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export interface StaggerItemProps extends Omit<MotionTagProps, VariantProps> {
  /** HTML tag to render (default `div`). The element must not be inline (transforms). */
  as?: MotionTagName;
  /** Rise distance in px (drawing: 14). */
  y?: number;
  /** Duration in seconds (drawing: 0.5). */
  duration?: number;
  /**
   * Which `tl-up` of the drawing: 0 = tl-up, 1 = tl-up2, 2 = tl-up3, 3 = tl-up4
   * (0.12 s apart). Adds `REVEAL_STEP * order` seconds before this item starts,
   * for a parent that does not stagger its children itself.
   */
  order?: number;
}

/**
 * One child of a {@link Stagger}: fades in and rises when its turn comes.
 *
 * The `hidden` / `show` variants are inherited from the nearest motion parent,
 * so it works just as well under any element that runs those variants itself
 * (a card revealing itself with `delayChildren`, for instance). Static under
 * reduced motion and when rendered outside such a parent.
 */
export function StaggerItem({
  as = "div",
  y = REVEAL_Y,
  duration = REVEAL_DURATION,
  order = 0,
  children,
  ...rest
}: StaggerItemProps) {
  const reduced = usePrefersReducedMotion();
  const Tag = MOTION_TAGS[as];

  if (reduced) {
    return <Tag {...rest}>{children}</Tag>;
  }

  const variants: Variants = {
    hidden: { opacity: 0, y },
    show: {
      opacity: 1,
      y: 0,
      transition: { duration, delay: REVEAL_STEP * order, ease: REVEAL_EASE },
    },
  };

  return (
    <Tag variants={variants} {...rest}>
      {children}
    </Tag>
  );
}
