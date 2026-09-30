"use client";

import { useScroll, useTransform } from "motion/react";
import { useRef } from "react";

import { MOTION_TAGS, type MotionTagName, type MotionTagProps } from "./motionTag";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface ParallaxProps extends Omit<MotionTagProps, "ref" | "style"> {
  /** HTML tag to render (default `div`). */
  as?: MotionTagName;
  /**
   * Strength and direction. `0.2` moves the element 20 px per 100 px of its
   * travel across the viewport, drifting *up* faster than the page
   * (foreground). Negative values lag behind the page (background,
   * e.g. the crescent watermark).
   */
  speed?: number;
  style?: MotionTagProps["style"];
}

/**
 * Translates its content on the Y axis as it crosses the viewport
 * (scroll-linked, `useScroll` + `useTransform`). No-op under reduced motion.
 */
export function Parallax({ as = "div", speed = 0.2, style, children, ...rest }: ParallaxProps) {
  const ref = useRef<HTMLElement>(null);
  const reduced = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const range = speed * 100;
  const y = useTransform(scrollYProgress, [0, 1], [range, -range]);
  const Tag = MOTION_TAGS[as];

  return (
    <Tag ref={ref} style={reduced ? style : { ...style, y }} {...rest}>
      {children}
    </Tag>
  );
}
