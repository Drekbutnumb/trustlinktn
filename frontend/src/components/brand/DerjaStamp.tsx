import { clsx } from "clsx";
import type { HTMLAttributes, ReactNode } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export interface DerjaStampProps extends HTMLAttributes<HTMLSpanElement> {
  /** The Arabic line, e.g. the Derja motto. Rendered `dir="rtl" lang="ar"`. */
  children: ReactNode;
  /** Rotation in degrees (drawing: -4). */
  rotate?: number;
}

/**
 * Red outlined stamp, rotated -4°, holding one Arabic line in IBM Plex Sans
 * Arabic. The Latin transliteration goes next to it, outside the stamp.
 */
export function DerjaStamp({ children, rotate = -4, className, style, ...rest }: DerjaStampProps) {
  const vars: CSSVarStyle = { "--tl-stamp-rot": `${rotate}deg`, ...style };
  return (
    <span className={clsx(styles.stamp, className)} style={vars} {...rest}>
      <span dir="rtl" lang="ar" className={styles.stampText}>
        {children}
      </span>
    </span>
  );
}
