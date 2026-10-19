"use client";

import { useScroll, useTransform } from "motion/react";
import { useRef } from "react";

import { MOTION_TAGS, type MotionTagName, type MotionTagProps } from "./motionTag";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export interface ParallaxProps extends Omit<MotionTagProps, "ref" | "style"> {
  as?: MotionTagName;
  speed?: number;
  style?: MotionTagProps["style"];
}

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
