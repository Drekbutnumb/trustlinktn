import { clsx } from "clsx";

import styles from "./brand.module.css";

export interface PriceTagProps {
  /** The amount, already formatted for the reader ("89", "89,5"). */
  amount: string;
  /** The unit after it ("DT", "د.ت", "TND"). */
  unit: string;
  /** Said by a screen reader in place of the visible text ("89 dinars"). */
  label?: string;
  size?: "sm" | "md";
  className?: string;
}

/** A price on its tag (a label with a hole, drawings home-desktop and dashboard-desktop). */
export function PriceTag({ amount, unit, label, size = "md", className }: PriceTagProps) {
  return (
    // The outer span takes the caller's placement (absolute on a photo); the tag keeps its own.
    <span className={className} aria-label={label}>
      <span className={clsx(styles.priceTag, size === "sm" && styles.priceTagSm)}>
        {amount} <small>{unit}</small>
      </span>
    </span>
  );
}
