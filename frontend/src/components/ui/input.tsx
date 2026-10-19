import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn, focusRingInset } from "@/lib/utils";

export const inputVariants = cva(
  [
    "peer w-full min-w-0 rounded-md border border-line bg-input text-text",
    "placeholder:text-faint",
    "transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none",
    "disabled:cursor-not-allowed disabled:opacity-60",
    "aria-invalid:border-red-line aria-invalid:focus-visible:outline-red-text",
    focusRingInset,
  ],
  {
    variants: {
      variant: {
        default: "h-11 px-3.5 font-sans text-[15px]",
        scanner: "h-[60px] px-[18px] font-mono text-base",
      },
      hasLeading: {
        true: "",
        false: "",
      },
      hasTrailing: {
        true: "",
        false: "",
      },
    },
    compoundVariants: [
      { variant: "default", hasLeading: true, className: "ps-10" },
      { variant: "default", hasTrailing: true, className: "pe-10" },
      { variant: "scanner", hasLeading: true, className: "ps-12" },
      { variant: "scanner", hasTrailing: true, className: "pe-[92px]" },
    ],
    defaultVariants: { variant: "default", hasLeading: false, hasTrailing: false },
  },
);

export interface InputProps
  extends
    Omit<React.ComponentProps<"input">, "size">,
    Pick<VariantProps<typeof inputVariants>, "variant"> {
  invalid?: boolean;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  wrapperClassName?: string;
}

export function Input({
  className,
  wrapperClassName,
  variant,
  invalid,
  leading,
  trailing,
  type = "text",
  ...props
}: InputProps) {
  const slotBase =
    "pointer-events-none absolute inset-y-0 flex items-center gap-1 text-[11px] text-faint";
  return (
    <div data-slot="input-wrapper" className={cn("relative flex w-full", wrapperClassName)}>
      {leading ? (
        <span data-slot="input-leading" className={cn(slotBase, "start-3.5")}>
          {leading}
        </span>
      ) : null}
      <input
        data-slot="input"
        type={type}
        className={cn(
          inputVariants({ variant, hasLeading: Boolean(leading), hasTrailing: Boolean(trailing) }),
          className,
        )}
        {...props}
        aria-invalid={invalid || props["aria-invalid"] || undefined}
      />
      {trailing ? (
        <span data-slot="input-trailing" className={cn(slotBase, "end-3")}>
          {trailing}
        </span>
      ) : null}
    </div>
  );
}
