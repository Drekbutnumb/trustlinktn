import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

import { Slot } from "./slot";

export const chipVariants = cva(
  "inline-flex shrink-0 items-center gap-1 border border-transparent font-sans leading-[1.2] font-bold whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "border-line-hi bg-panel2 text-muted",
        strong: "border-line-hi bg-panel2 text-text",
        red: "bg-red text-white [box-shadow:0_6px_18px_color-mix(in_srgb,var(--red)_38%,transparent)]",
        accent: "border-acc-line bg-acc-bg text-red-text",
        green: "bg-green-bg text-green",
        warn: "bg-warn-bg text-warn-text",
        faint: "bg-tier-none text-black",
      },
      size: {
        sm: "rounded-xs px-[7px] py-[3px] text-[10.5px]",
        md: "rounded-sm px-3 py-1.5 text-[13px]",
      },
    },
    defaultVariants: { variant: "neutral", size: "sm" },
  },
);

export interface ChipProps extends React.ComponentProps<"span">, VariantProps<typeof chipVariants> {
  asChild?: boolean;
  dot?: boolean;
  dotClassName?: string;
}

export function Chip({
  className,
  variant,
  size,
  asChild = false,
  dot = false,
  dotClassName,
  children,
  ...props
}: ChipProps) {
  const Comp = asChild ? Slot : "span";
  const dotNode = dot ? (
    <span
      aria-hidden="true"
      data-slot="chip-dot"
      className={cn("size-1.5 shrink-0 rounded-full bg-current", dotClassName)}
    />
  ) : null;
  return (
    <Comp data-slot="chip" className={cn(chipVariants({ variant, size }), className)} {...props}>
      {asChild ? (
        children
      ) : (
        <>
          {dotNode}
          {children}
        </>
      )}
    </Comp>
  );
}
