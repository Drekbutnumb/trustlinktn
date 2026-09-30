import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

/** Blips at their drawing coordinates (for a 150 px disc); scaled with `size`. */
const BLIPS = [
  { x: 96, y: 44, d: 5, tone: "red", delay: 0 },
  { x: 52, y: 98, d: 5, tone: "red", delay: 0.5 },
  { x: 110, y: 104, d: 4, tone: "muted", delay: 0.9 },
] as const;

const REFERENCE_SIZE = 150;

export interface RadarProps extends HTMLAttributes<HTMLDivElement> {
  /** Mono caption under the disc (drawing: "EN ATTENTE"). */
  label?: string;
  /** Disc diameter in px (drawing: 150). */
  size?: number;
}

/**
 * The idle radar of the scan console: two rings, a crosshair, a red conic
 * sweep turning in 3.2 s, three pulsing blips and a centre dot. Decorative.
 */
export function Radar({ label, size = REFERENCE_SIZE, className, style, ...rest }: RadarProps) {
  const k = size / REFERENCE_SIZE;
  const vars: CSSVarStyle = { "--tl-radar": `${size}px`, ...style };

  return (
    <div aria-hidden="true" className={clsx(styles.radarWrap, className)} style={vars} {...rest}>
      <div className={styles.radar}>
        <span className={styles.axisV} />
        <span className={styles.axisH} />
        <span className={styles.sweep} />
        {BLIPS.map((b, i) => (
          <span
            key={i}
            className={clsx(styles.blip, b.tone === "red" ? styles.blipRed : styles.blipMuted)}
            style={{
              left: b.x * k,
              top: b.y * k,
              width: b.d * k,
              height: b.d * k,
              animationDelay: `${b.delay}s`,
            }}
          />
        ))}
        <span className={styles.centre} />
      </div>
      {label ? <span className={styles.radarLabel}>{label}</span> : null}
    </div>
  );
}
