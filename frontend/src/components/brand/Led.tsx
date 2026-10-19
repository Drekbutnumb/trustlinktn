import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export interface LedProps extends HTMLAttributes<HTMLSpanElement> {
  on?: boolean;
  blink?: boolean;
  size?: number;
}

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
