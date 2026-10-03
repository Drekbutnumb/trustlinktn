"use client";

/**
 * The left column of the window (drawing `tk-left`): "VÉRIFIER VOTRE BOUTIQUE", what kind of
 * store this is, its steps with their state, and the slip of the page being verified.
 */
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import { Kicker, PageLine, StoreLogo } from "./bits";
import type { WindowKind, WindowStep } from "./view";
import type { StoreSetup } from "../../api";
import type { DetailsDraft } from "../../types";

export interface WindowSideProps {
  kind: WindowKind;
  steps: WindowStep[];
  store: StoreSetup;
  details: DetailsDraft;
  name: string;
}

export function WindowSide({ kind, steps, store, details, name }: WindowSideProps) {
  const t = useTranslations("setup.window");
  return (
    <div
      data-slot="window-side"
      className="flex min-h-0 flex-col overflow-y-auto border-e-[1.5px] border-dashed border-line-hi bg-input px-4 pt-5 pb-4 max-[760px]:hidden"
    >
      <h2
        aria-label={t("dialogLabel")}
        className="m-0 font-mono text-[10.5px] font-semibold tracking-[.12em] text-(--sc)"
      >
        {t("kicker")}
      </h2>
      <div className="mt-[5px] font-display text-[20px] leading-[1.2] font-bold">
        {t(kind === "here" ? "head.here" : "head.page")}
      </div>
      <ol className="m-0 mt-3.5 list-none p-0" data-slot="window-steps">
        {steps.map((step, index) => (
          <li
            key={step.id}
            aria-current={step.state === 1 ? "step" : undefined}
            data-state={step.state}
            className={cn(
              "flex w-full items-start gap-[11px] rounded-tile px-2 py-[9px] text-muted",
              step.state === 1 && "bg-panel text-text",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold",
                step.state === 2 && "bg-text text-bg",
                step.state === 1 && "border-2 border-red text-red-text",
                step.state === 0 && "border border-line-hi text-faint",
              )}
            >
              {step.state === 2 ? "✓" : index + 1}
            </span>
            <span className="min-w-0">
              <span
                className={cn(
                  "block text-[13.5px] font-bold",
                  step.state ? "text-text" : "text-muted",
                )}
              >
                {t(`steps.${step.id}.label`)}
              </span>
              <span className="block text-[12px] leading-[1.35] text-muted">
                {t(`steps.${step.id}.${step.value}` as "steps.code.todo")}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <div
        data-slot="window-slip"
        className="mt-auto rounded-strip border border-line-hi bg-panel px-3 pt-3 pb-2.5"
      >
        <Kicker>{t(kind === "here" ? "slip.title.here" : "slip.title.page")}</Kicker>
        <div className="mt-2 flex items-center gap-[9px]">
          <StoreLogo name={name} details={details} />
          <span className="min-w-0">
            <span className="block truncate text-[13.5px] font-bold">{name}</span>
            <PageLine store={store} className="block truncate text-[11.5px] text-muted" />
          </span>
        </div>
        <div className="mt-[9px] text-[12px] leading-[1.45] text-muted">
          {t(kind === "here" ? "slip.note.here" : "slip.note.page")}
        </div>
      </div>
    </div>
  );
}
