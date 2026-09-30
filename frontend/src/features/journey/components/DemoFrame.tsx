import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * The drawing's `.tl-demo`: the 118 px frame at the top of each step card
 * (input colour, thin line2 border, 10 px radius, clipped). The content is an
 * illustration of the step, so the whole frame is hidden from assistive
 * technology: the title and text of the card say it all.
 */
export function DemoFrame({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      data-slot="journey-demo"
      className={cn(
        "relative h-[118px] overflow-hidden rounded-md border border-line2 bg-input p-2.5",
        className,
      )}
      {...props}
    />
  );
}

/** Tiny uppercase caption of a mock document ("CAPTURE CHAT", "REÇU"). */
export function DemoCaption({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("text-[8.5px] font-bold tracking-[0.06em] text-muted uppercase", className)}
      {...props}
    />
  );
}

/** A greyed text line of a mock document (5 px, or 4 px when `thin`). Width via className. */
export function DemoBar({
  thin = false,
  className,
  ...props
}: ComponentProps<"span"> & { thin?: boolean }) {
  return (
    <span
      className={cn("block rounded-bar bg-line-hi", thin ? "h-1" : "h-[5px]", className)}
      {...props}
    />
  );
}
