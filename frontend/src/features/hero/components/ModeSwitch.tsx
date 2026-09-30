"use client";

import { useTranslations } from "next-intl";

import { SegmentedSwitch, type SegmentedSwitchProps } from "@/components/ui";
import { cn } from "@/lib/utils";

import { SCAN_MODES } from "../data";
import { useScanMode } from "../hooks/useScanMode";
import type { ScanMode } from "../types";

export type ModeSwitchProps = Omit<
  SegmentedSwitchProps<ScanMode>,
  "options" | "value" | "defaultValue" | "onValueChange"
>;

/** "Je suis acheteur / Je suis une boutique", bound to the shared scan mode. */
export function ModeSwitch({ className, ...rest }: ModeSwitchProps) {
  const t = useTranslations("hero");
  const { mode, setMode } = useScanMode();
  const options = SCAN_MODES.map((value) => ({ value, label: t(`mode.${value}`) }));
  return (
    <SegmentedSwitch<ScanMode>
      aria-label={t("mode.label")}
      options={options}
      value={mode}
      onValueChange={setMode}
      className={cn("self-start", className)}
      {...rest}
    />
  );
}
