import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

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

export function DemoCaption({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn("text-[8.5px] font-bold tracking-[0.06em] text-muted uppercase", className)}
      {...props}
    />
  );
}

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
