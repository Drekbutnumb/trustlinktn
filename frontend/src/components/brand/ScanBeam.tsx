import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export interface ScanBeamProps extends HTMLAttributes<HTMLDivElement> {
  /** Beam height in px (drawing: 90 in the console, 26 in the AI card). */
  height?: number;
  /**
   * Peak red opacity, 0–1. Omitted = the console token `--beam` (0.18);
   * the AI card passes 0.35.
   */
  intensity?: number;
}

/**
 * The red beam sweeping top to bottom in 1.3 s (linear, infinite) over the
 * console while scanning. Absolutely positioned: the host needs
 * `position: relative; overflow: hidden`. Hidden under reduced motion.
 */
export function ScanBeam({ height = 90, intensity, className, style, ...rest }: ScanBeamProps) {
  const vars: CSSVarStyle = { "--tl-beam-h": `${height}px`, ...style };
  if (intensity !== undefined) {
    const alpha = `${Math.round(intensity * 100)}%`;
    vars["--tl-beam-bg"] =
      `linear-gradient(180deg, transparent, color-mix(in srgb, var(--red) ${alpha}, transparent), transparent)`;
  }
  return <div aria-hidden="true" className={clsx(styles.beam, className)} style={vars} {...rest} />;
}
