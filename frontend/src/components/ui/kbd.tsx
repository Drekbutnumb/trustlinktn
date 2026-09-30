import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Keyboard key hint (drawing: `Ctrl` + `V` in the scanner field, 1px line border, mono, faint).
 * `leading-[normal]` = the font's natural line height, as drawn (key about 22px tall);
 * Tailwind's `leading-normal` would be 1.5.
 */
export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "inline-flex items-center justify-center rounded-tag border border-line px-1.5 py-[3px] font-mono text-[11px] leading-[normal] text-faint",
        className,
      )}
      {...props}
    />
  );
}
