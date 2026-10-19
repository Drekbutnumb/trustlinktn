import { clsx } from "clsx";
import type { HTMLAttributes, ReactNode } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export interface DerjaStampProps extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode;
  rotate?: number;
}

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
