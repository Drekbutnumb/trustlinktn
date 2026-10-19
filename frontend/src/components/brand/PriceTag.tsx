import { clsx } from "clsx";

import styles from "./brand.module.css";

export interface PriceTagProps {
  amount: string;
  unit: string;
  label?: string;
  size?: "sm" | "md";
  className?: string;
}

export function PriceTag({ amount, unit, label, size = "md", className }: PriceTagProps) {
  return (
    <span className={className} aria-label={label}>
      <span className={clsx(styles.priceTag, size === "sm" && styles.priceTagSm)}>
        {amount} <small>{unit}</small>
      </span>
    </span>
  );
}
