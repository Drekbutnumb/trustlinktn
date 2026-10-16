"use client";

import { motion, useReducedMotion } from "motion/react";
import * as React from "react";

import { EASE_OUT } from "@/components/motion/easing";
import { cn, focusRing } from "@/lib/utils";

/**
 * SegmentedSwitch — the drawing's `Je suis acheteur / Je suis une boutique` pill:
 * panel box with a 1px line border, sliding panel2 highlight (inset line-hi ring)
 * animated with a shared `layoutId` (.3s, `--ease-out`), active label in
 * text colour, others muted. Labels follow the phone drawing below `md` (14px side
 * padding, 600 selected / 500 others) and the desktop drawing from `md` (16px, 700).
 * Semantics: `radiogroup` / `radio`, roving tabindex, arrows move and select,
 * Home/End jump. RTL flips the horizontal arrows.
 */
export interface SegmentedOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface SegmentedSwitchProps<T extends string = string> extends Omit<
  React.ComponentProps<"div">,
  "onChange" | "defaultValue"
> {
  options: readonly SegmentedOption<T>[];
  value?: T;
  defaultValue?: T;
  onValueChange?: (value: T) => void;
  size?: "sm" | "md";
  disabled?: boolean;
}

// Heights as drawn (the phone drawing keeps 40px); below `md` an invisible `::before` hit
// zone brings the touch target to 44px without changing the look.
const sizeClasses = {
  sm: "h-8 px-3 text-[12.5px] max-md:before:-inset-y-1.5",
  md: "h-10 px-3.5 text-sm max-md:before:-inset-y-0.5 md:px-4",
} as const;

const PILL_TRANSITION = { type: "tween", duration: 0.3, ease: EASE_OUT } as const;

export function SegmentedSwitch<T extends string = string>({
  options,
  value: valueProp,
  defaultValue,
  onValueChange,
  size = "md",
  disabled = false,
  className,
  onKeyDown,
  ...props
}: SegmentedSwitchProps<T>) {
  const id = React.useId();
  const reduced = useReducedMotion();
  const [internal, setInternal] = React.useState<T | undefined>(
    () => defaultValue ?? options.find((o) => !o.disabled)?.value,
  );
  const value = valueProp ?? internal;
  const groupRef = React.useRef<HTMLDivElement>(null);

  const select = (next: T) => {
    if (next === value) return;
    if (valueProp === undefined) setInternal(next);
    onValueChange?.(next);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const enabled = options.filter((o) => !o.disabled);
    if (enabled.length === 0) return;
    const rtl = groupRef.current ? getComputedStyle(groupRef.current).direction === "rtl" : false;
    const forward = rtl ? "ArrowLeft" : "ArrowRight";
    const backward = rtl ? "ArrowRight" : "ArrowLeft";
    const current = Math.max(
      0,
      enabled.findIndex((o) => o.value === value),
    );
    let nextIndex: number | null = null;
    if (event.key === forward || event.key === "ArrowDown")
      nextIndex = (current + 1) % enabled.length;
    else if (event.key === backward || event.key === "ArrowUp")
      nextIndex = (current - 1 + enabled.length) % enabled.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = enabled.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = enabled[nextIndex];
    select(next.value);
    groupRef.current
      ?.querySelector<HTMLButtonElement>(`[data-value="${CSS.escape(next.value)}"]`)
      ?.focus();
  };

  const firstEnabled = options.find((o) => !o.disabled)?.value;

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      data-slot="segmented-switch"
      aria-disabled={disabled || undefined}
      className={cn(
        "relative inline-flex gap-1 rounded-tile border border-line bg-panel p-1",
        disabled && "pointer-events-none opacity-60",
        className,
      )}
      onKeyDown={handleKeyDown}
      {...props}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const tabbable = value === undefined ? option.value === firstEnabled : selected;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={tabbable ? 0 : -1}
            disabled={disabled || option.disabled}
            data-value={option.value}
            data-state={selected ? "on" : "off"}
            onClick={() => select(option.value)}
            className={cn(
              "relative inline-flex cursor-pointer items-center justify-center gap-2 rounded-pill font-sans font-medium whitespace-nowrap text-muted max-md:data-[state=on]:font-semibold md:font-bold",
              "max-md:before:absolute max-md:before:inset-x-0",
              "transition-colors duration-200 hover:text-text motion-reduce:transition-none",
              "disabled:cursor-not-allowed disabled:opacity-50 data-[state=on]:text-text",
              sizeClasses[size],
              focusRing,
            )}
          >
            {selected ? (
              <motion.span
                aria-hidden="true"
                layoutId={`${id}-pill`}
                data-slot="segmented-pill"
                transition={reduced ? { duration: 0 } : PILL_TRANSITION}
                className="absolute inset-0 rounded-[inherit] bg-panel2 [box-shadow:inset_0_0_0_1px_var(--line-hi)]"
              />
            ) : null}
            {option.icon ? (
              <span aria-hidden="true" className="relative shrink-0">
                {option.icon}
              </span>
            ) : null}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
