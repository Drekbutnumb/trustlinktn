import { clsx } from "clsx";
import type { HTMLAttributes, SVGProps } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";
import { TunisiaFlag } from "./TunisiaFlag";

export type LogoSize = "sm" | "md" | "lg";

const SIZES: Record<LogoSize, { mark: number; text: number; gap: number; flag: number }> = {
  sm: { mark: 28, text: 18, gap: 8, flag: 22 },
  md: { mark: 34, text: 22, gap: 12, flag: 28 },
  lg: { mark: 44, text: 28, gap: 14, flag: 34 },
};

export interface LogoMarkProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  size?: number;
  strokeWidth?: number;
}

export function LogoMark({ size = 34, strokeWidth = 2.6, className, ...rest }: LogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 34 34"
      fill="none"
      aria-hidden="true"
      className={clsx(styles.mark, className)}
      {...rest}
    >
      <rect
        x="2"
        y="9"
        width="18"
        height="16"
        rx="8"
        stroke="var(--red)"
        strokeWidth={strokeWidth}
      />
      <rect
        x="14"
        y="9"
        width="18"
        height="16"
        rx="8"
        stroke="currentColor"
        strokeWidth={strokeWidth}
      />
    </svg>
  );
}

export interface LogoProps extends HTMLAttributes<HTMLSpanElement> {
  size?: LogoSize;
  flag?: boolean;
  flagLabel?: string;
  wordmark?: boolean;
}

export function Logo({
  size = "md",
  flag = true,
  flagLabel = "Tunisie",
  wordmark = true,
  className,
  style,
  ...rest
}: LogoProps) {
  const s = SIZES[size];
  const vars: CSSVarStyle = {
    "--tl-logo-gap": `${s.gap}px`,
    "--tl-logo-fs": `${s.text}px`,
    ...style,
  };

  return (
    <span className={clsx(styles.logo, className)} style={vars} {...rest}>
      <LogoMark size={s.mark} />
      {wordmark ? (
        <span className={styles.wordmark}>
          TrustLink<span className={styles.tn}>TN</span>
        </span>
      ) : null}
      {flag ? <TunisiaFlag width={s.flag} label={flagLabel} /> : null}
    </span>
  );
}
