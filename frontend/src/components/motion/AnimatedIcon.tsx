"use client";

import { motion, type SVGMotionProps } from "motion/react";
import type { SVGProps } from "react";

import { ICONS } from "@/components/ui/icons";

import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export const ICON_PATHS = {
  check: ICONS.check,
  shield: ICONS.shield,
  shieldTick: "M8.5 12.5l2.5 2.5 4.5-5",
} as const;

export type DrawTrigger = "mount" | "inView";

export interface DrawPathProps extends Omit<SVGMotionProps<SVGPathElement>, "d"> {
  d: string;
  delay?: number;
  duration?: number;
  trigger?: DrawTrigger;
}

export function DrawPath({
  d,
  delay = 0.6,
  duration = 1,
  trigger = "mount",
  ...rest
}: DrawPathProps) {
  const reduced = usePrefersReducedMotion();
  if (reduced) return <motion.path d={d} {...rest} />;

  const transition = { duration, delay, ease: "easeOut" as const };
  if (trigger === "inView") {
    return (
      <motion.path
        d={d}
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true }}
        transition={transition}
        {...rest}
      />
    );
  }
  return (
    <motion.path
      d={d}
      initial={{ pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={transition}
      {...rest}
    />
  );
}

export interface DrawIconProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  size?: number;
  strokeWidth?: number;
}

export function DrawIcon({ size = 24, strokeWidth = 2, children, ...rest }: DrawIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export interface AnimatedCheckProps extends DrawIconProps {
  delay?: number;
  duration?: number;
  trigger?: DrawTrigger;
}

export function AnimatedCheck({
  size = 18,
  strokeWidth = 2.8,
  delay = 0,
  duration = 0.6,
  trigger = "mount",
  stroke = "var(--green)",
  ...rest
}: AnimatedCheckProps) {
  return (
    <DrawIcon size={size} strokeWidth={strokeWidth} stroke={stroke} {...rest}>
      <DrawPath d={ICON_PATHS.check} delay={delay} duration={duration} trigger={trigger} />
    </DrawIcon>
  );
}

export interface AnimatedShieldCheckProps extends DrawIconProps {
  delay?: number;
  duration?: number;
  trigger?: DrawTrigger;
  drawShield?: boolean;
}

export function AnimatedShieldCheck({
  size = 40,
  strokeWidth = 1.6,
  delay = 0.6,
  duration = 1,
  trigger = "mount",
  drawShield = false,
  stroke = "var(--text)",
  ...rest
}: AnimatedShieldCheckProps) {
  return (
    <DrawIcon size={size} strokeWidth={strokeWidth} stroke={stroke} {...rest}>
      {drawShield ? (
        <DrawPath d={ICON_PATHS.shield} delay={0} duration={0.8} trigger={trigger} />
      ) : (
        <path d={ICON_PATHS.shield} />
      )}
      <DrawPath
        d={ICON_PATHS.shieldTick}
        stroke="var(--green)"
        strokeWidth={2.4}
        delay={delay}
        duration={duration}
        trigger={trigger}
      />
    </DrawIcon>
  );
}
