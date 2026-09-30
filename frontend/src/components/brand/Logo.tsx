import { clsx } from "clsx";
import type { HTMLAttributes, SVGProps } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";
import { TunisiaFlag } from "./TunisiaFlag";

export type LogoSize = "sm" | "md" | "lg";

/** Pixel values per size. `sm` = phone header, `md` = desktop header (both from the drawings). */
const SIZES: Record<LogoSize, { mark: number; text: number; gap: number; flag: number }> = {
  sm: { mark: 28, text: 18, gap: 8, flag: 22 },
  md: { mark: 34, text: 22, gap: 12, flag: 28 },
  lg: { mark: 44, text: 28, gap: 14, flag: 34 },
};

export interface LogoMarkProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  /** Square size in px (drawing: 34 in the header, 28 on phone, 24 in the assistant button). */
  size?: number;
  /** Stroke width (drawing: 2.6 in the header, 2.8 in the assistant button). */
  strokeWidth?: number;
}

/**
 * The two-links mark: a red link (token `--red`) and a link in the current
 * text colour. Decorative; the wordmark or the surrounding link carries the name.
 */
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
  /** Show the flag after the wordmark (header does, footer uses the flag alone). */
  flag?: boolean;
  /** Translated accessible name for the flag. */
  flagLabel?: string;
  /** Show the "TrustLinkTN" wordmark. */
  wordmark?: boolean;
}

/**
 * Mark + wordmark ("TrustLink" + red "TN") + optional flag, laid out exactly
 * like the header of the drawing. Renders a `<span>`: wrap it in the
 * navigation `Link` to make it clickable.
 */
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
