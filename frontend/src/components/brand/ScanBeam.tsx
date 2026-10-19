import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

export interface ScanBeamProps extends HTMLAttributes<HTMLDivElement> {
  height?: number;
  intensity?: number;
}

export function ScanBeam({ height = 90, intensity, className, style, ...rest }: ScanBeamProps) {
  const vars: CSSVarStyle = { "--tl-beam-h": `${height}px`, ...style };
  if (intensity !== undefined) {
    const alpha = `${Math.round(intensity * 100)}%`;
    vars["--tl-beam-bg"] =
      `linear-gradient(180deg, transparent, color-mix(in srgb, var(--red) ${alpha}, transparent), transparent)`;
  }
  return <div aria-hidden="true" className={clsx(styles.beam, className)} style={vars} {...rest} />;
}
