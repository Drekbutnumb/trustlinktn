import * as React from "react";

import { cn } from "@/lib/utils";

export interface SpinnerProps extends React.SVGProps<SVGSVGElement> {
  /** Pixel size (default 16). */
  size?: number;
}

/** The drawing's quarter-arc spinner (`tl-spin`, .9s linear). Stops under reduced motion. */
export function Spinner({ size = 16, className, ...props }: SpinnerProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      aria-hidden="true"
      data-slot="spinner"
      className={cn(
        "shrink-0 animate-spin [animation-duration:.9s] motion-reduce:animate-none",
        className,
      )}
      {...props}
    >
      <path d="M12 3a9 9 0 1 1-9 9" />
    </svg>
  );
}
