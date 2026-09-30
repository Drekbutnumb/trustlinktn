import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export interface LedProps extends HTMLAttributes<HTMLSpanElement> {
  /** Lit (green) or off (`--line-hi`). Background transition 0.3 s. */
  on?: boolean;
  /** Slow breathing (1.8 s) — the drawing uses it on the first LED. */
  blink?: boolean;
  /** Diameter in px (drawing: 7). */
  size?: number;
}

/** One of the three status LEDs in the console header. Decorative. */
export function Led({ on = false, blink = false, size = 7, className, style, ...rest }: LedProps) {
  const vars: CSSVarStyle = { "--tl-led": `${size}px`, ...style };
  return (
    <span
      aria-hidden="true"
      data-on={on ? "true" : "false"}
      className={clsx(styles.led, blink && styles.ledBlink, className)}
      style={vars}
      {...rest}
    />
  );
}
