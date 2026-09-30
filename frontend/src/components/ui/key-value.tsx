"use client";

import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@/lib/utils";

import { CardIcon } from "./card";
import { Slot } from "./slot";

/**
 * Fact lists, in the drawing's language: rows separated by 1px `--line2` hairlines.
 * (Client module: the layout context below is created at module level, and the ui barrel is
 * evaluated by server components too.)
 *
 * `KeyValueList` + `KeyValue`: a `<dl>` of label / value pairs ("Vérifié depuis" /
 * "2026-08", "Réponses de la boutique" / "0/3"). Values can be mono (dates, ids,
 * numbers) and anything (a Chip, a link). Layouts: `row` (label start, value end),
 * `stacked` (label above value, for narrow columns) and `grid` (two columns of
 * `row` pairs on desktop).
 *
 * `DataRow`: the drawing's check / list row (28px icon box, 14.5px bold title,
 * 12.5px muted text, something at the end) and, with `variant="action"`, the
 * 46px `--panel2` action rows ("Vous avez commandé ici ? Ajoutez votre reçu →").
 * `asChild` makes a `Link` the row itself.
 *
 * Wording stays factual: labels name what is counted, never who someone is.
 */
export const keyValueListVariants = cva("m-0 flex text-[14px] text-text", {
  variants: {
    layout: {
      row: "flex-col",
      stacked: "flex-col",
      grid: "flex-col sm:grid sm:grid-cols-2 sm:gap-x-8",
    },
    density: {
      normal: "",
      compact: "",
    },
  },
  defaultVariants: { layout: "row", density: "normal" },
});

interface KeyValueContextValue {
  layout: "row" | "stacked" | "grid";
  density: "normal" | "compact";
}

const KeyValueContext = React.createContext<KeyValueContextValue>({
  layout: "row",
  density: "normal",
});

export interface KeyValueListProps
  extends React.ComponentProps<"dl">, VariantProps<typeof keyValueListVariants> {}

export function KeyValueList({ layout, density, className, ...props }: KeyValueListProps) {
  const ctx = React.useMemo<KeyValueContextValue>(
    () => ({ layout: layout ?? "row", density: density ?? "normal" }),
    [layout, density],
  );
  return (
    <KeyValueContext.Provider value={ctx}>
      <dl
        data-slot="key-value-list"
        data-layout={ctx.layout}
        className={cn(keyValueListVariants({ layout, density }), className)}
        {...props}
      />
    </KeyValueContext.Provider>
  );
}

export interface KeyValueProps extends Omit<React.ComponentProps<"div">, "children"> {
  label: React.ReactNode;
  /** The fact; `null` / `undefined` render `placeholder` (default an em dash) so the row keeps its place. */
  value?: React.ReactNode;
  placeholder?: React.ReactNode;
  /** JetBrains Mono for dates, ids, amounts, counts. */
  mono?: boolean;
  /** Small text under the value (a hint, "démo", a date). */
  hint?: React.ReactNode;
  labelClassName?: string;
  valueClassName?: string;
}

export function KeyValue({
  label,
  value,
  placeholder = "—",
  mono = false,
  hint,
  className,
  labelClassName,
  valueClassName,
  ...props
}: KeyValueProps) {
  const { layout, density } = React.useContext(KeyValueContext);
  const stacked = layout === "stacked";
  const empty = value === null || value === undefined || value === "";
  return (
    <div
      data-slot="key-value"
      className={cn(
        "flex min-w-0 gap-x-4 border-b border-line2 last:border-b-0",
        stacked ? "flex-col gap-y-0.5" : "flex-row items-baseline justify-between",
        density === "compact" ? "py-1.5" : "py-2.5",
        layout === "grid" && "sm:[&:nth-last-child(2):nth-child(odd)]:border-b-0",
        className,
      )}
      {...props}
    >
      <dt
        data-slot="key-value-label"
        className={cn(
          "m-0 shrink-0 text-[13px] text-muted",
          !stacked && "max-w-[55%]",
          labelClassName,
        )}
      >
        {label}
      </dt>
      <dd
        data-slot="key-value-value"
        className={cn(
          "m-0 flex min-w-0 flex-col items-end gap-0.5 text-end font-semibold text-text",
          stacked && "items-start text-start",
          mono && "font-mono text-[13.5px] font-medium tracking-[-0.01em]",
          empty && "font-normal text-faint",
          valueClassName,
        )}
      >
        <span className="min-w-0 break-words">{empty ? placeholder : value}</span>
        {hint ? <span className="text-[11.5px] font-normal text-faint">{hint}</span> : null}
      </dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* DataRow                                                             */
/* ------------------------------------------------------------------ */

export const dataRowVariants = cva("flex min-w-0 items-start gap-3 text-text", {
  variants: {
    variant: {
      /** hairline-separated list row (the console's idle checks) */
      list: "border-b border-line2 py-2.5 last:border-b-0",
      /** 46px panel2 action row with a rounded 10px box (the console's "Ajoutez votre reçu") */
      action: [
        "min-h-[46px] items-center rounded-md border border-transparent bg-panel2 px-4 py-2.5 font-bold",
        "transition-[transform,border-color,box-shadow] duration-[280ms] ease-out motion-reduce:transition-none",
        "hover:border-line-hi hover:[box-shadow:var(--shadow-hover),0_0_0_1px_color-mix(in_srgb,var(--red)_15%,transparent)]",
        "[&_[data-slot=data-row-arrow]]:transition-transform [&_[data-slot=data-row-arrow]]:duration-normal",
        "hover:[&_[data-slot=data-row-arrow]]:translate-x-1.5 motion-reduce:hover:[&_[data-slot=data-row-arrow]]:translate-x-0",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red",
      ],
    },
  },
  defaultVariants: { variant: "list" },
});

export interface DataRowProps
  extends Omit<React.ComponentProps<"div">, "title">, VariantProps<typeof dataRowVariants> {
  /** A 15px stroke icon; rendered in the 30px `CardIcon` box. */
  icon?: React.ReactNode;
  title: React.ReactNode;
  text?: React.ReactNode;
  /** End slot: a Chip, a count, a date. */
  trailing?: React.ReactNode;
  /** `action` rows: show the drawing's arrow at the end (flipped in RTL). */
  arrow?: boolean;
  /** Render the child element as the row (a `Link`, a `button`). */
  asChild?: boolean;
}

export function DataRow({
  icon,
  title,
  text,
  trailing,
  arrow = false,
  variant,
  asChild = false,
  className,
  children,
  ...props
}: DataRowProps) {
  const action = variant === "action";
  const child =
    asChild && React.isValidElement<{ children?: React.ReactNode }>(children) ? children : null;
  // With `asChild` the child element IS the row: only its own content goes under the text
  // (rendering `children` there would put the link inside itself).
  const extra = child ? child.props.children : children;
  const content = (
    <>
      {icon ? <CardIcon className={cn(action && "bg-panel")}>{icon}</CardIcon> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          data-slot="data-row-title"
          className={cn("text-[14.5px] leading-[1.35] font-bold", action && "text-[14px]")}
        >
          {title}
        </span>
        {text ? (
          <span
            data-slot="data-row-text"
            className="text-[12.5px] leading-[1.45] font-normal text-muted"
          >
            {text}
          </span>
        ) : null}
        {extra}
      </div>
      {trailing ? (
        <span
          data-slot="data-row-trailing"
          className="flex shrink-0 items-center gap-2 text-[13px]"
        >
          {trailing}
        </span>
      ) : null}
      {arrow ? (
        <span
          aria-hidden="true"
          data-slot="data-row-arrow"
          className="ms-2 inline-block shrink-0 rtl:-scale-x-100"
        >
          &rarr;
        </span>
      ) : null}
    </>
  );

  if (child) {
    return (
      <Slot data-slot="data-row" className={cn(dataRowVariants({ variant }), className)} {...props}>
        {React.cloneElement(child, undefined, content)}
      </Slot>
    );
  }

  return (
    <div data-slot="data-row" className={cn(dataRowVariants({ variant }), className)} {...props}>
      {content}
    </div>
  );
}
