import * as React from "react";

import { cn } from "@/lib/utils";

/** Loading placeholder: panel2 block, pulse (paused under reduced motion), hidden from readers. */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn("animate-pulse rounded-sm bg-panel2 motion-reduce:animate-none", className)}
      {...props}
    />
  );
}
