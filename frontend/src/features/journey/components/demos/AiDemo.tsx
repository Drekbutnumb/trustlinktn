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
