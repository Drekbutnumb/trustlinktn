import * as React from "react";

import { cn } from "@/lib/utils";

import { Slot } from "./slot";

export interface TooltipProps extends Omit<React.ComponentProps<"span">, "content"> {
  content: React.ReactNode;
  side?: "top" | "bottom";
  contentClassName?: string;
  children: React.ReactNode;
}

const sideClasses = {
  top: "bottom-full left-1/2 mb-2 -translate-x-1/2",
  bottom: "top-full left-1/2 mt-2 -translate-x-1/2",
} as const;

export function Tooltip({
  content,
  side = "top",
  className,
  contentClassName,
  children,
  ...props
}: TooltipProps) {
  const id = React.useId();
  const trigger = React.isValidElement(children) ? (
    <Slot aria-describedby={id}>{children}</Slot>
  ) : (
    <span tabIndex={0} aria-describedby={id}>
      {children}
    </span>
  );
  return (
    <span
      data-slot="tooltip"
      className={cn("group/tip relative inline-flex", className)}
      {...props}
    >
      {trigger}
      <span
        role="tooltip"
        id={id}
        data-slot="tooltip-content"
        className={cn(
          "pointer-events-none absolute z-20 w-max max-w-[320px] rounded-md border border-line-hi bg-panel px-3.5 py-2.5",
          "text-center text-[13px] leading-[1.4] font-normal text-text shadow-md backdrop-blur-[14px]",
          "opacity-0 transition-opacity duration-(--dur-pop) ease-out motion-reduce:transition-none",
          "group-focus-within/tip:opacity-100 group-hover/tip:opacity-100",
          sideClasses[side],
          contentClassName,
        )}
      >
        {content}
      </span>
    </span>
  );
}
