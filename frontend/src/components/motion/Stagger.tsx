"use client";

import type { Variants } from "motion/react";

import { MOTION_TAGS, type MotionTagName, type MotionTagProps } from "./motionTag";
import { REVEAL_DURATION, REVEAL_EASE, REVEAL_STEP, REVEAL_Y } from "./timing";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

type VariantProps = "initial" | "animate" | "whileInView" | "viewport" | "transition" | "variants";

export interface StaggerProps extends Omit<MotionTagProps, VariantProps> {
  as?: MotionTagName;
  step?: number;
  delay?: number;
  once?: boolean;
  amount?: "some" | "all" | number;
}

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
  as?: MotionTagName;
  y?: number;
  duration?: number;
  order?: number;
}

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
