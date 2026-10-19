"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import type { ComponentType, Ref } from "react";

export type MotionTagProps = Omit<HTMLMotionProps<"div">, "ref"> & {
  ref?: Ref<HTMLElement>;
};

export type MotionTagComponent = ComponentType<MotionTagProps>;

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

export const MOTION_TAGS = Object.fromEntries(
  MOTION_TAG_NAMES.map((name) => [name, motion[name]]),
) as unknown as Record<MotionTagName, MotionTagComponent>;
