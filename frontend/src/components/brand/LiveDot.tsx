import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export interface LiveDotProps extends HTMLAttributes<HTMLSpanElement> {
  /** Outer size in px (drawing: 10; the inner dot is 80 % of it). */
  size?: number;
}

/**
 * The "En direct" indicator: a red dot pulsing (1.4 s) inside a ring that
 * expands and fades (1.4 s). Decorative — put the words next to it.
 */
export function LiveDot({ size = 10, className, style, ...rest }: LiveDotProps) {
  const vars: CSSVarStyle = { "--tl-live": `${size}px`, ...style };
  return (
    <span aria-hidden="true" className={clsx(styles.live, className)} style={vars} {...rest}>
      <span className={styles.liveRing} />
      <span className={styles.liveDot} />
    </span>
  );
}
