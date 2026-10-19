import * as React from "react";

import { cn } from "@/lib/utils";

export interface PageHeaderProps extends Omit<React.ComponentProps<"header">, "title"> {
  title: React.ReactNode;
  eyebrow?: React.ReactNode;
  dot?: boolean;
  description?: React.ReactNode;
  leading?: React.ReactNode;
  actions?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
  size?: "md" | "sm";
}

export function PageHeader({
  title,
  eyebrow,
  dot = false,
  description,
  leading,
  actions,
  as: Heading = "h1",
  size = "md",
  className,
  children,
  ...props
}: PageHeaderProps) {
  const compact = size === "sm";
  return (
    <header
      data-slot="page-header"
      className={cn("flex flex-col", compact ? "gap-3" : "gap-4", className)}
      {...props}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {leading ? (
            <div data-slot="page-header-leading" className="shrink-0">
              {leading}
            </div>
          ) : null}
          <div className="flex min-w-0 flex-col gap-1.5">
            {eyebrow ? (
              <span
                data-slot="page-header-eyebrow"
                className="flex items-center gap-2.5 text-[12.5px] font-bold tracking-[0.08em] text-muted uppercase"
              >
                {dot ? (
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-red" />
                ) : null}
                {eyebrow}
              </span>
            ) : null}
            <Heading
              data-slot="page-header-title"
              className={cn(
                "m-0 font-display leading-[1.1] font-bold tracking-[-0.03em] text-text",
                compact ? "text-[22px]" : "text-[26px] sm:text-[30px]",
              )}
            >
              {title}
            </Heading>
            {description ? (
              <p
                data-slot="page-header-description"
                className="m-0 max-w-[64ch] text-[14.5px] leading-[1.5] text-muted"
              >
                {description}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div
            data-slot="page-header-actions"
            className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end"
          >
            {actions}
          </div>
        ) : null}
      </div>
      {children}
    </header>
  );
}
