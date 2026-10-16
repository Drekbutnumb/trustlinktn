import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * The dimmed page behind a feature's own window (the ticket window, the product window, the
 * basket, the claim window...): first child of the window's fixed box, under its panel (give the
 * panel `relative` so it stays above). It fades in and out (`tl-backdrop`, globals.css
 * "Windows") apart from the panel, so a sliding drawer or a growing dialog never fades twice.
 * Pass its colour and blur (`bg-mask/60`, `backdrop-blur-[6px]`); a press on it reaches the box's
 * own click handler, or give it `onMouseDown` / `onClick`. Decorative for screen readers.
 */
export function WindowBackdrop({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      data-slot="window-backdrop"
      className={cn("absolute inset-0 tl-backdrop", className)}
      {...props}
    />
  );
}
