import type { SVGProps } from "react";

import { cn } from "@/lib/utils";

export type CrescentProps = SVGProps<SVGSVGElement>;

/**
 * The crescent watermark of the hero (drawing: a red disc with a second disc in the page
 * colour cut out of it, 8 % opacity, bleeding out of the top-right corner; 320 px at 7 % on
 * the phone). Purely decorative. Uses the logical end side so Arabic gets it top-left, and
 * mirrors itself there so the opening keeps facing the page.
 */
export function Crescent({ className, ...props }: CrescentProps) {
  return (
    <svg
      viewBox="0 0 640 640"
      aria-hidden="true"
      focusable="false"
      className={cn(
        "pointer-events-none absolute -end-[120px] -top-[90px] size-80 opacity-[0.07] rtl:-scale-x-100",
        "xl:-end-[220px] xl:-top-[200px] xl:size-[760px] xl:opacity-[0.08]",
        className,
      )}
      {...props}
    >
      <circle cx="320" cy="320" r="300" fill="var(--red)" />
      <circle cx="400" cy="320" r="250" fill="var(--bg)" />
    </svg>
  );
}
