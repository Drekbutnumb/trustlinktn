"use client";

import { motion, type SVGMotionProps } from "motion/react";
import type { SVGProps } from "react";

import { ICONS } from "@/components/ui/icons";

import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

/**
 * Stroke paths the self-drawing icons animate (24 × 24 viewBox). `check` and `shield` are the
 * shared table's (`ICONS` in `@/components/ui/icons`, plain data); `shieldTick` exists only
 * here: the tick that draws itself inside the "Dossier IA reçu" shield.
 */
export const ICON_PATHS = {
  check: ICONS.check,
  shield: ICONS.shield,
  shieldTick: "M8.5 12.5l2.5 2.5 4.5-5",
} as const;

export type DrawTrigger = "mount" | "inView";

export interface DrawPathProps extends Omit<SVGMotionProps<SVGPathElement>, "d"> {
  d: string;
  /** Seconds before the stroke starts (drawing's `.tl-draw`: 0.6). */
  delay?: number;
  /** Seconds the stroke takes (drawing: 1). */
  duration?: number;
  /** Draw on mount (default) or the first time the icon scrolls into view. */
  trigger?: DrawTrigger;
}

/**
 * A `<path>` that draws itself (motion `pathLength` 0 → 1). Under reduced
 * motion it is simply drawn.
 */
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
  /** Square size in px. */
  size?: number;
  strokeWidth?: number;
}

/**
 * The 24 × 24 stroke-icon frame used everywhere in the drawing
 * (`fill="none"`, round caps and joins, `currentColor`). Put static
 * `<path>`s and {@link DrawPath}s inside.
 */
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

/** A tick that draws itself, in the green token by default (18 px, 2.8 stroke). */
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
  /** Delay before the tick draws (drawing: 0.6). */
  delay?: number;
  /** Tick draw time (drawing: 1). */
  duration?: number;
  trigger?: DrawTrigger;
  /** Also draw the shield outline (0.8 s, before the tick). Off in the drawing. */
  drawShield?: boolean;
}

/**
 * The "Dossier IA reçu" icon: a shield in the text colour (1.6 stroke) with
 * a green tick drawing itself inside (2.4 stroke, 1 s after 0.6 s).
 */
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
