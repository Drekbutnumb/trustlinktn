"use client";

import { clsx } from "clsx";
import type { AnchorHTMLAttributes, HTMLAttributes, PointerEvent } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./motion.module.css";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

export type SpotlightTag = "div" | "a" | "article" | "section" | "li" | "span";

export interface SpotlightProps
  extends
    HTMLAttributes<HTMLElement>,
    Pick<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "target" | "rel"> {
  as?: SpotlightTag;
  radius?: number;
  intensity?: number;
}

export function Spotlight({
  as = "div",
  radius = 520,
  intensity = 0.18,
  className,
  style,
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}: SpotlightProps) {
  const reduced = usePrefersReducedMotion();
  const Tag = as;

  const vars: CSSVarStyle = {
    "--tl-spot-r": `${radius}px`,
    "--tl-spot-a": `${Math.round(intensity * 100)}%`,
    ...style,
  };

  const handleMove = (event: PointerEvent<HTMLElement>) => {
    onPointerMove?.(event);
    if (reduced || event.pointerType === "touch") return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--mx", `${event.clientX - box.left}px`);
    event.currentTarget.style.setProperty("--my", `${event.clientY - box.top}px`);
  };

  const handleLeave = (event: PointerEvent<HTMLElement>) => {
    onPointerLeave?.(event);
    event.currentTarget.style.removeProperty("--mx");
    event.currentTarget.style.removeProperty("--my");
  };

  return (
    <Tag
      className={clsx(styles.spotHost, className)}
      style={vars}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      {...rest}
    >
      {children}
      <span aria-hidden="true" className={styles.spot} />
    </Tag>
  );
}
