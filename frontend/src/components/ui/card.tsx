import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

import { Slot } from "./slot";

/**
 * Card — the drawing's glass panel (`.tl-card.tl-glass`):
 * panel fill, 1px line border, 1px top highlight (`::before`, `--hi`), blur.
 * Options: `hover` lift (translateY(-6px) scale(1.01), line-hi border, hover shadow + red hairline),
 * `gradientBorder` (`.tl-gb`: red → transparent → highlight, masked 1px ring),
 * `spotlight` (`.tl-spot`: red radial glow, `data-spotlight` for the cursor-following
 * Spotlight motion component which sets `--spot-x` / `--spot-y` on the card).
 */
export const cardVariants = cva(
  [
    "group/card relative rounded-lg border border-line bg-panel text-text",
    "before:pointer-events-none before:absolute before:inset-x-[14px] before:top-0 before:h-px before:rounded-[1px]",
    "before:bg-[linear-gradient(90deg,transparent,var(--hi),transparent)]",
  ],
  {
    variants: {
      padding: {
        none: "",
        sm: "p-4",
        md: "p-[22px]",
        lg: "p-6",
      },
      shadow: {
        none: "",
        md: "shadow-md",
        lg: "shadow-lg",
      },
      glass: {
        true: "backdrop-blur-[14px]",
        false: "",
      },
      hover: {
        true: [
          "transition-[transform,border-color,box-shadow] duration-[280ms] ease-out",
          "hover:-translate-y-1.5 hover:scale-[1.01] hover:border-line-hi",
          "hover:[box-shadow:var(--shadow-hover),0_0_0_1px_color-mix(in_srgb,var(--red)_15%,transparent)]",
          "motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:hover:scale-100",
        ],
        false: "",
      },
    },
    defaultVariants: { padding: "sm", shadow: "none", glass: true, hover: false },
  },
);

export interface CardProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof cardVariants> {
  /** Render the child element instead of a `<div>` (e.g. a `Link` card). */
  asChild?: boolean;
  /** Masked 1px gradient border (`.tl-gb`). */
  gradientBorder?: boolean;
  /** Red radial spotlight layer, revealed on hover; exposes `data-spotlight`. */
  spotlight?: boolean;
}

/**
 * The ring is the `tl-gb` utility of globals.css (one rule: position, gradient,
 * mask, `mask-composite: exclude`). Do not rebuild it from arbitrary classes:
 * Tailwind emits `[mask:…]` after `[mask-composite:exclude]`, the shorthand
 * resets the composite to `add` and the gradient fills the whole card.
 */
function GradientBorder() {
  return <span aria-hidden="true" data-slot="card-gradient-border" className="tl-gb" />;
}

function SpotlightLayer() {
  return (
    <span
      aria-hidden="true"
      data-spotlight-layer=""
      className={cn(
        "pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-[350ms]",
        "group-hover/card:opacity-100 motion-reduce:transition-none",
        "bg-[radial-gradient(520px_circle_at_var(--spot-x,30%)_var(--spot-y,20%),color-mix(in_srgb,var(--red)_18%,transparent),transparent_62%)]",
      )}
    />
  );
}

export function Card({
  className,
  padding,
  shadow,
  glass,
  hover,
  asChild = false,
  gradientBorder = false,
  spotlight = false,
  children,
  ...props
}: CardProps) {
  const layers = (
    <>
      {gradientBorder ? <GradientBorder /> : null}
      {spotlight ? <SpotlightLayer /> : null}
    </>
  );
  const shared = {
    "data-slot": "card",
    "data-spotlight": spotlight ? "" : undefined,
    className: cn(cardVariants({ padding, shadow, glass, hover }), className),
    ...props,
  };

  if (asChild && React.isValidElement<{ children?: React.ReactNode }>(children)) {
    // The decorative layers must live inside the child element, so re-parent them.
    return (
      <Slot {...shared}>
        {React.cloneElement(children, undefined, layers, children.props.children)}
      </Slot>
    );
  }

  return (
    <div {...shared}>
      {layers}
      {children}
    </div>
  );
}

export function CardEyebrow({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="card-eyebrow"
      className={cn(
        "flex items-center gap-2.5 text-[12.5px] font-bold uppercase tracking-[0.08em] text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return (
    <h3
      data-slot="card-title"
      className={cn("m-0 font-display text-[20px] font-bold leading-[1.25] text-text", className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="card-description"
      className={cn("m-0 text-[13.5px] leading-[1.45] text-muted", className)}
      {...props}
    />
  );
}

/**
 * Icon box used before eyebrows and check rows (panel2 fill, line-hi border). 30px outside:
 * the drawing's box is 28px of content plus its 1px border (no `box-sizing: border-box`).
 */
export function CardIcon({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="card-icon"
      className={cn(
        "flex size-[30px] shrink-0 items-center justify-center rounded-sm border border-line-hi bg-panel2 text-text",
        className,
      )}
      {...props}
    />
  );
}
