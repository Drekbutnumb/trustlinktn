"use client";

import { motion, type Variants } from "motion/react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { ScanBeam } from "@/components/brand";
import { StaggerItem, usePrefersReducedMotion } from "@/components/motion";
import { Chip } from "@/components/ui";
import { cn } from "@/lib/utils";

import { JOURNEY_DEMO } from "../../facts";
import { DemoBar, DemoFrame } from "../DemoFrame";

/**
 * A value the AI pulled out of the screenshot: mono, on a red tint.
 *
 * `dir="ltr"` isolates the run: on the Arabic page "22 123 456" would otherwise
 * be reordered group by group ("456 123 22") and "89,500 DT" would become
 * "DT 89,500". The chip keeps its place (self-start / self-end follow the page).
 */
function ExtractedValue({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      dir="ltr"
      className={cn(
        "rounded-bar bg-red/28 px-1 py-px font-mono text-[8.5px] font-bold text-text",
        className,
      )}
      {...props}
    />
  );
}

/** The drawing's `tl-fill`: the confidence bar grows to its value (1.6 s, after 0.4 s). */
function ConfidenceBar({ value }: { value: number }) {
  const reduced = usePrefersReducedMotion();
  const width = `${value}%`;
  const className = "block h-full bg-red-gradient";

  if (reduced) {
    return <span className={className} style={{ width }} />;
  }

  const variants: Variants = {
    hidden: { width: 0 },
    show: { width, transition: { duration: 1.6, delay: 0.4, ease: "easeOut" } },
  };
  return <motion.span variants={variants} className={className} />;
}

/**
 * Step 2, "L'IA lit et vérifie": a mini screenshot scanned by a red beam with
 * the number, amount and date highlighted; next to it the Derja quote, the
 * claim type it maps to, the three ticked checks and the confidence bar.
 *
 * Fitting the 118 px frame: at 1440 the text column is only ~116 px wide, so
 * the two short checks never fit side by side (≥ 113 px even at 9.5 px) and the
 * three chips stack, as they do in the drawing itself, whose render clips the
 * third check and the bar. decisions.md lists "ticks checks, confidence bar" as
 * the content of this card, so every piece is sized to fit instead: the quote
 * on one line (10 px, tracking −0.02em so it keeps ≥ 6 px of room even with a
 * scrollbar, ellipsis as a safety net), fixed 16 px chips (the Chip's own
 * line-height is dropped by tailwind-merge, so it is pinned here), 4 px gaps
 * and a 6 px inner gap / end padding for the quote's width. Budget:
 * 13 + 4 + 13 + 4 + 3 × 16 + 2 × 3 + ≥ 4 + 10 = 102 px in the 102 px column.
 */
export function AiDemo() {
  const t = useTranslations("journey.demo");

  return (
    <DemoFrame className="flex gap-1.5 p-2 pe-1.5 pb-1.5">
      <div className="relative flex w-[76px] shrink-0 flex-col gap-[5px] overflow-hidden rounded-sm border border-line-hi bg-panel2 px-1.5 py-[7px]">
        <DemoBar thin className="w-[70%]" />
        <ExtractedValue className="self-start">{JOURNEY_DEMO.number}</ExtractedValue>
        <DemoBar thin className="w-[85%]" />
        <ExtractedValue className="self-end">{JOURNEY_DEMO.amount}</ExtractedValue>
        <DemoBar thin className="w-[55%]" />
        <ExtractedValue className="self-start">{JOURNEY_DEMO.date}</ExtractedValue>
        <ScanBeam height={26} intensity={0.35} />
      </div>

      <div className="flex min-w-0 grow flex-col gap-1">
        <span className="truncate text-[10px] leading-[13px] tracking-[-0.02em] text-muted">
          {t("quote")}
        </span>
        <span className="truncate text-[11px] leading-[13px] font-bold text-text">
          {t("classified")}
        </span>
        <div className="flex flex-wrap gap-x-1 gap-y-[3px]">
          {JOURNEY_DEMO.checks.map((check, index) => (
            <StaggerItem as="span" key={check} order={index} className="inline-flex">
              <Chip variant="green" className="h-4 border-0 py-0 leading-none">
                {t(`checks.${check}`)}
              </Chip>
            </StaggerItem>
          ))}
        </div>
        <div className="mt-auto flex items-center gap-1.5">
          <span className="h-1 grow overflow-hidden rounded-bar bg-line2">
            <ConfidenceBar value={JOURNEY_DEMO.confidence} />
          </span>
          <span dir="ltr" className="font-mono text-[9.5px] leading-none text-muted">
            {t("confidence", { confidence: JOURNEY_DEMO.confidence })}
          </span>
        </div>
      </div>
    </DemoFrame>
  );
}
