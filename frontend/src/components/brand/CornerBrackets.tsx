import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

/**
 * - `idle`: red at 55 % (waiting).
 * - `scanning`: bright red, opacity pulse 0.9 s.
 * - `done`: green flash for 1 s then back to red 55 % (1.8 s, forwards).
 * - `locked`: neutral `--line-hi`, no animation (gated results: phone,
 *   buyer, unknown input — no scan ran, so nothing to flash).
 */
export type BracketState = "idle" | "scanning" | "done" | "locked";

export interface CornerBracketsProps extends HTMLAttributes<HTMLSpanElement> {
  state?: BracketState;
  /** Distance from the host's edges in px (drawing: 9). */
  inset?: number;
  /** Size of each corner in px (drawing: 14). */
  size?: number;
}

const CORNERS = [styles.cornerTl, styles.cornerTr, styles.cornerBl, styles.cornerBr];

/**
 * The four viewfinder corners of the scan console. Absolutely positioned:
 * the host needs `position: relative`.
 */
export function CornerBrackets({
  state = "idle",
  inset = 9,
  size = 14,
  className,
  style,
  ...rest
}: CornerBracketsProps) {
  const vars: CSSVarStyle = {
    "--tl-brk-inset": `${inset}px`,
    "--tl-brk-size": `${size}px`,
    ...style,
  };
  return (
    <span
      aria-hidden="true"
      data-state={state}
      className={clsx(styles.brackets, className)}
      style={vars}
      {...rest}
    >
      {CORNERS.map((corner, i) => (
        <span key={i} data-corner="" className={clsx(styles.corner, corner)} />
      ))}
    </span>
  );
}
