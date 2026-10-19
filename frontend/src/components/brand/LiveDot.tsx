import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export interface LiveDotProps extends HTMLAttributes<HTMLSpanElement> {
  size?: number;
}

export function LiveDot({ size = 10, className, style, ...rest }: LiveDotProps) {
  const vars: CSSVarStyle = { "--tl-live": `${size}px`, ...style };
  return (
    <span aria-hidden="true" className={clsx(styles.live, className)} style={vars} {...rest}>
      <span className={styles.liveRing} />
      <span className={styles.liveDot} />
    </span>
  );
}
