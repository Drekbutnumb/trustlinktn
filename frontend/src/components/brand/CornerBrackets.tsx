import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export type BracketState = "idle" | "scanning" | "done" | "locked";

export interface CornerBracketsProps extends HTMLAttributes<HTMLSpanElement> {
  state?: BracketState;
  inset?: number;
  size?: number;
}

const CORNERS = [styles.cornerTl, styles.cornerTr, styles.cornerBl, styles.cornerBr];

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
