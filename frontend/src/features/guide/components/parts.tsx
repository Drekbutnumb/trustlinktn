"use client";

import { useTranslations } from "next-intl";
import type { ComponentProps, CSSProperties } from "react";

import { cn, focusRing } from "@/lib/utils";

import type { GuideStep } from "../data";
import styles from "../guide.module.css";

/**
 * The guide's buttons: `primary` is the flag red, flat (no gloss, no glow: the only red of the
 * window with the ring), `secondary` a line, `text` a quiet word on the start side.
 */
export function GuideButton({
  variant = "primary",
  wide = false,
  className,
  type,
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "text"; wide?: boolean }) {
  return (
    <button
      type={type ?? "button"}
      className={cn(
        "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3.5 text-[13px] font-bold whitespace-nowrap select-none",
        "transition-[background-color,border-color,color,opacity] duration-fast ease-out",
        "disabled:cursor-default disabled:opacity-50",
        variant === "primary" &&
          "border border-transparent bg-red text-on-red hover:bg-[color-mix(in_srgb,var(--red)_86%,black)] disabled:hover:bg-red",
        variant === "secondary" &&
          "border border-line-hi bg-transparent text-text hover:border-faint hover:bg-panel2 disabled:hover:bg-transparent",
        variant === "text" &&
          "border-0 bg-transparent px-2 font-semibold text-muted hover:text-text",
        wide && "h-10 w-full",
        focusRing,
        className,
      )}
      {...props}
    />
  );
}

/** "L'ESSENTIEL · 6 ÉTAPES · 3 MIN" above a numbered list of steps: mono number, title, lines. */
export function StepList({
  steps,
  label,
  className,
}: {
  steps: readonly GuideStep[];
  label: string;
  className?: string;
}) {
  const t = useTranslations("guide.steps");
  return (
    <div className={className}>
      <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.14em] text-faint uppercase">
        {label}
      </p>
      <ol className="m-0 mt-2.5 list-none border-t border-line2 p-0" data-testid="guide-step-list">
        {steps.map((s, i) => (
          <li
            key={s.key}
            className={cn(styles.row, "flex items-center gap-3.5 border-b border-line2 py-[9px]")}
            style={{ "--i": i } as CSSProperties}
          >
            <span className="w-5 shrink-0 font-mono text-[11.5px] font-semibold text-faint tabular-nums">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className="min-w-0 flex-1 text-[14px] font-semibold text-text">
              {t(`${s.key}.title` as "check.title")}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
