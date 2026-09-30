import * as React from "react";

import { cn } from "@/lib/utils";

import { Slot } from "./slot";

export interface VisuallyHiddenProps extends React.ComponentProps<"span"> {
  /** Apply the hiding to the child element instead of wrapping it. */
  asChild?: boolean;
}

/** Screen-reader-only content (the drawing's clipped `<label>` for the scan field). */
export function VisuallyHidden({ className, asChild = false, ...props }: VisuallyHiddenProps) {
  const Comp = asChild ? Slot : "span";
  return <Comp data-slot="visually-hidden" className={cn("sr-only", className)} {...props} />;
}
