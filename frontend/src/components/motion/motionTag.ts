"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import type { ComponentType, Ref } from "react";

/** Props accepted by every polymorphic motion helper (`Reveal`, `Stagger`, …). */
export type MotionTagProps = Omit<HTMLMotionProps<"div">, "ref"> & {
  ref?: Ref<HTMLElement>;
};

export type MotionTagComponent = ComponentType<MotionTagProps>;

/** HTML tags the polymorphic motion helpers can render through their `as` prop. */
export const MOTION_TAG_NAMES = [
  "div",
  "span",
  "section",
  "article",
  "aside",
  "header",
  "footer",
  "nav",
  "main",
  "p",
  "ul",
  "ol",
  "li",
  "a",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
] as const;

export type MotionTagName = (typeof MOTION_TAG_NAMES)[number];

/**
 * One motion component per tag, created once at module load (never during
 * render, so React state is kept across re-renders). The single cast exists
 * because motion types each tag with its own attribute set and element
 * type; the helpers only ever pass generic HTML attributes plus motion props.
 */
export const MOTION_TAGS = Object.fromEntries(
  MOTION_TAG_NAMES.map((name) => [name, motion[name]]),
) as unknown as Record<MotionTagName, MotionTagComponent>;
