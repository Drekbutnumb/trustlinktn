/**
 * The crescent of the sign-in drawing (300 x 300): a ring and the crescent inside it (the big
 * faint one behind the card), or the crescent alone (the pale one in the card's corner).
 * Decorative; colours are CSS variables of signin.module.css.
 */
import type { SVGProps } from "react";

const CRESCENT = "M168 60a92 92 0 1 0 0 180a74 74 0 1 1 0-180z";

export interface CrescentProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  size: number;
  /** Fill of the crescent (a `var(--…)`). */
  fill: string;
  /** Stroke of the ring around it; no ring when absent. */
  ring?: string;
}

export function Crescent({ size, fill, ring, ...rest }: CrescentProps) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 300 300" {...rest}>
      {ring ? (
        <circle cx="150" cy="150" r="118" fill="none" stroke={ring} strokeWidth="1.2" />
      ) : null}
      <path d={CRESCENT} fill={fill} />
    </svg>
  );
}
