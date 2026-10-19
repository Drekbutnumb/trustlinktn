import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export type MonoProps = ComponentProps<"span">;

export function Mono({ className, ...props }: MonoProps) {
  return (
    <span
      dir="ltr"
      data-slot="mono"
      className={cn(
        "inline-block font-mono",
        "[text-align:-webkit-match-parent] supports-[text-align:match-parent]:[text-align:match-parent]",
        className,
      )}
      {...props}
    />
  );
}
