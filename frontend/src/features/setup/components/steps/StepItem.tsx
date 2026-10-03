"use client";

/**
 * One step of "Mise en route" (drawing `.ob-sh` + `.ob-body`): a heading whose button opens or
 * closes the step (`aria-expanded`), the step's icon in its colour (green once done), its title,
 * the line under it (the hint, or what was chosen once done), the chip "à faire" / "fait ✓" /
 * "passé" and the chevron. The body stays in the page while closed (`hidden`), so what was
 * typed in it is kept; it rises in when opened (`tl-up`, off under reduced motion).
 */
import { useTranslations } from "next-intl";
import { useId, type CSSProperties, type ReactNode } from "react";

import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { StepDef } from "./data";
import { statusChipClass } from "./parts";
import type { StepState } from "./types";

const CHIP_TONE: Record<StepState, string> = {
  todo: "text-warn-text",
  done: "text-green",
  skipped: "text-muted",
};

export interface StepItemProps {
  def: StepDef;
  state: StepState;
  /** What was chosen, once the step is done; else the step's hint shows. */
  summary: string | null;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

export function StepItem({ def, state, summary, open, onToggle, children }: StepItemProps) {
  const t = useTranslations("setup.steps");
  const id = useId();
  const headId = `${id}-head`;
  const bodyId = `${id}-body`;
  const tone = state === "done" ? "--green" : def.color;

  return (
    <div data-slot="setup-step" data-step={def.key} data-state={state} data-open={open}>
      <h3 className="m-0 font-[inherit] text-[length:inherit]">
        <button
          id={headId}
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={onToggle}
          className={cn(
            "grid w-full cursor-pointer grid-cols-[44px_minmax(0,1fr)_auto_auto] items-center gap-[14px] border-0 border-t border-line2 bg-transparent px-[22px] py-[15px] text-start font-sans text-text",
            "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-red",
          )}
        >
          <span
            aria-hidden="true"
            style={{ "--sc": `var(${tone})` } as CSSProperties}
            className="flex size-11 items-center justify-center rounded-strip bg-[color-mix(in_srgb,var(--sc)_16%,transparent)] text-(--sc)"
          >
            <Icon name={def.icon} size={19} strokeWidth={2.1} />
          </span>
          <span className="min-w-0">
            <span className="block font-display text-[17px] font-bold">
              {t(`list.${def.key}.title`)}
            </span>
            <span data-slot="step-summary" className="block truncate text-[13px] text-muted">
              {summary ?? t(`list.${def.key}.hint`)}
            </span>
          </span>
          <span data-slot="step-chip" className={cn(statusChipClass, CHIP_TONE[state])}>
            {t(`state.${state}`)}
          </span>
          <span
            aria-hidden="true"
            className={cn(
              "flex text-muted transition-transform duration-normal ease-[ease]",
              open && "rotate-180",
            )}
          >
            <Icon name="chevronDown" size={15} strokeWidth={2.6} />
          </span>
        </button>
      </h3>
      <div
        id={bodyId}
        role="region"
        aria-labelledby={headId}
        hidden={!open}
        data-slot="step-body"
        className="tl-up px-4 pt-0.5 pb-[22px] sm:ps-[80px] sm:pe-[22px]"
      >
        {children}
      </div>
    </div>
  );
}
