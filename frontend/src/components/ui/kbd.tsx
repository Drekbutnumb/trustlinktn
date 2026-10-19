import * as React from "react";

import { cn } from "@/lib/utils";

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
