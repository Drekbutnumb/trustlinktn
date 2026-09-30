import { clsx } from "clsx";
import type { SVGProps } from "react";

import styles from "./brand.module.css";

export interface TunisiaFlagProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  /** Rendered width in px; the height follows the 3:2 flag ratio. Drawing: 28 (header), 22 (footer / phone). */
  width?: number;
  /** Accessible name (`aria-label`); pass the translated word for "Tunisia". */
  label?: string;
  /** Hide from assistive tech when the flag sits next to text that already says it. */
  decorative?: boolean;
}

/**
 * The Tunisian flag exactly as drawn in the spec (300×200 viewBox, corners
 * rounded with `--r-bar`). The only place where hex colours are allowed in
 * a component.
 */
export function TunisiaFlag({
  width = 28,
  label = "Tunisie",
  decorative = false,
  className,
  ...rest
}: TunisiaFlagProps) {
  const height = Math.round((width * 2) / 3);
  const a11y = decorative
    ? { "aria-hidden": true as const }
    : { role: "img" as const, "aria-label": label };

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 300 200"
      className={clsx(styles.flag, className)}
      {...a11y}
      {...rest}
    >
      <rect width="300" height="200" fill="#E70013" />
      <circle cx="150" cy="100" r="50" fill="#FFFFFF" />
      <circle cx="150" cy="100" r="38" fill="#E70013" />
      <circle cx="160" cy="100" r="30" fill="#FFFFFF" />
      <polygon
        points="164,84 167.8,94.8 179.2,95.1 170.1,102 173.4,112.9 164,106.4 154.6,112.9 157.9,102 148.8,95.1 160.2,94.8"
        fill="#E70013"
      />
    </svg>
  );
}
