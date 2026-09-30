import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import styles from "./brand.module.css";

export interface ProgressSegmentsProps extends HTMLAttributes<HTMLDivElement> {
  /** Number of segments (drawing: 4, one per scan step). */
  count?: number;
  /**
   * Index of the segment in progress (bright red). Segments before it are
   * done (red). `-1` (default) = nothing started.
   */
  active?: number;
  /** All segments done, whatever `active` says. */
  complete?: boolean;
}

export type SegmentFill = "todo" | "active" | "done";

export function segmentFill(index: number, active: number, complete: boolean): SegmentFill {
  if (complete || index < active) return "done";
  if (index === active) return "active";
  return "todo";
}

/**
 * The 3 px progress strip at the top of the scan console: `count` segments,
 * filled as the scan advances (background transition 0.35 s).
 */
export function ProgressSegments({
  count = 4,
  active = -1,
  complete = false,
  className,
  ...rest
}: ProgressSegmentsProps) {
  return (
    <div aria-hidden="true" className={clsx(styles.segments, className)} {...rest}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={styles.seg} data-fill={segmentFill(i, active, complete)} />
      ))}
    </div>
  );
}
