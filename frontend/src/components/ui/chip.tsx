import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

import { Slot } from "./slot";

/**
 * Chip — the drawing's `.tl-chip` and level/fact pills.
 * neutral = panel2 + line-hi border, muted text (`3 · produit différent`)
 * strong  = same box, text colour (`Instagram` detected tag)
 * red     = flag red, white text, red glow (`Signalements corroborés`)
 * accent  = acc-bg/acc-line, red text (`obligatoire`)
 * green   = green-bg, green text (`✓ numéro`, `Propriétaire vérifié`)
 * warn    = warn-bg / warn-text (`Un signalement`)
 * faint   = grey `--tier-none` fill, black text (`Aucun signalement pour l'instant`): the
 *           same pair as the "no reports" tier in `@/lib/tiers`. The drawing had white on
 *           `--faint`, 3.15:1 in dark mode; black on `--tier-none` is 6.7:1 in both themes.
 */
export const chipVariants = cva(
  "inline-flex shrink-0 items-center gap-1 whitespace-nowrap border border-transparent font-sans font-bold leading-[1.2]",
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

export interface ChipProps
  extends React.ComponentProps<"span">,
    VariantProps<typeof chipVariants> {
  /** Render the child element instead of a `<span>` (e.g. a button chip). */
  asChild?: boolean;
  /** Leading status dot (drawing: 6px, colour = `bg-current` unless `dotClassName`). */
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
