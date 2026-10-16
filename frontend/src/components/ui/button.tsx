import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn, focusRing } from "@/lib/utils";

import { Slot } from "./slot";
import { Spinner } from "./spinner";

/**
 * Button — every colour comes from the tokens.
 * Drawing: red filled CTA with the glow hover (`.tl-cta`), outline (`Créer un compte`),
 * ghost (`Se connecter`, nav items), WhatsApp share, marker link; a press scales it to
 * `--press-scale` (0.98) in `--dur-fast` (Tailwind's `scale` utilities set the `scale` property,
 * so that is the one transitioned).
 */
export const buttonVariants = cva(
  [
    "group/button relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap select-none",
    "rounded-md font-sans font-bold",
    "transition-[scale,box-shadow,background-color,color,border-color] duration-fast ease-out",
    "active:scale-(--press-scale) motion-reduce:transition-none motion-reduce:active:scale-100",
    "[&_svg]:shrink-0",
    "data-[disabled]:pointer-events-none data-[disabled]:opacity-60",
    "data-[loading]:pointer-events-none data-[loading]:cursor-progress",
    focusRing,
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-red text-white hover:[box-shadow:0_0_0_4px_color-mix(in_srgb,var(--red)_18%,transparent),0_14px_34px_color-mix(in_srgb,var(--red)_38%,transparent)]",
        outline: "border border-line-hi bg-transparent text-text hover:bg-panel2",
        secondary: "border border-line-hi bg-panel2 text-text hover:border-faint",
        subtle: "border border-line bg-transparent text-muted hover:bg-panel2 hover:text-text",
        ghost: "bg-transparent text-text hover:bg-panel2",
        // --whatsapp-surface, not --whatsapp: the darker fill keeps white text >= 4.5:1
        whatsapp:
          "bg-whatsapp-surface text-white hover:[box-shadow:0_0_0_4px_color-mix(in_srgb,var(--whatsapp-surface)_18%,transparent),0_14px_34px_color-mix(in_srgb,var(--whatsapp-surface)_35%,transparent)]",
        link: "h-auto rounded-[4px] p-0 text-text underline underline-offset-[3px] hover:decoration-red-text",
        marker:
          "h-auto rounded-tag bg-[var(--su-hl)] px-1.5 py-0.5 text-text underline decoration-red decoration-2 underline-offset-4 hover:bg-[var(--su-hover)] hover:decoration-red-text",
      },
      size: {
        sm: "h-8 px-3 text-[12.5px] font-semibold",
        md: "h-10 px-4 text-sm",
        lg: "h-[46px] px-4 text-sm",
        xl: "h-[60px] px-7 font-display text-lg",
        icon: "size-11 p-0",
      },
    },
    compoundVariants: [
      { variant: "link", size: ["sm", "md", "lg", "xl"], className: "h-auto px-0" },
      { variant: "marker", size: ["sm", "md", "lg", "xl"], className: "h-auto px-1.5" },
    ],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  /** Render the child element instead of a `<button>` (Slot pattern), e.g. a `Link`. */
  asChild?: boolean;
  /** Shows the spinner, sets `aria-busy` and blocks interaction. */
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  loading = false,
  disabled,
  type,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  const blocked = Boolean(disabled) || loading;
  return (
    <Comp
      data-slot="button"
      data-disabled={disabled && !loading ? "" : undefined}
      data-loading={loading ? "" : undefined}
      aria-busy={loading || undefined}
      aria-disabled={asChild && blocked ? true : undefined}
      disabled={asChild ? undefined : blocked}
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? <Spinner /> : null}
          {children}
        </>
      )}
    </Comp>
  );
}
