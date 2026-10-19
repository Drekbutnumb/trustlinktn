import { clsx } from "clsx";
import type { HTMLAttributes } from "react";

import styles from "./brand.module.css";

export interface ProgressSegmentsProps extends HTMLAttributes<HTMLDivElement> {
  count?: number;
  active?: number;
  complete?: boolean;
}

export type SegmentFill = "todo" | "active" | "done";

export function segmentFill(index: number, active: number, complete: boolean): SegmentFill {
  if (complete || index < active) return "done";
  if (index === active) return "active";
  return "todo";
}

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
