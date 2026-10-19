import * as React from "react";

import { cn } from "@/lib/utils";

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
