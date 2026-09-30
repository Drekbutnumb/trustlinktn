"use client";

import { useTranslations } from "next-intl";

import { Led } from "@/components/brand";
import { Button, Mono, Spinner, VisuallyHidden } from "@/components/ui";

import type { ScanMode } from "../types";
import type { ConsoleChrome } from "../view";

export interface ConsoleHeaderProps {
  mode: ScanMode;
  chrome: ConsoleChrome;
  scanId: string | null;
  /** `null` before hydration (placeholder shown). */
  clock: string | null;
  onReset: () => void;
}

/** LEDs + title on the left; scan id, live clock, "Analyse" spinner or "Nouveau scan" on the right. */
export function ConsoleHeader({ mode, chrome, scanId, clock, onReset }: ConsoleHeaderProps) {
  const t = useTranslations("console");
  return (
    <div className="flex items-center justify-between px-6 pt-4">
      <span className="flex items-center gap-2.5">
        <span className="flex gap-1" aria-hidden="true">
          <Led on blink />
          <Led on={chrome.led2} />
          <Led on={chrome.led3} />
        </span>
        <span className="font-display text-[15px] font-bold tracking-[-0.01em]">
          {t(`title.${mode}`)}
        </span>
      </span>
      <span className="flex items-center gap-3 font-mono text-[11.5px] text-faint">
        {chrome.done && scanId ? <Mono className="text-muted">#{scanId}</Mono> : null}
        {/* Named with hidden text, not aria-label: generic/time roles are name-prohibited (ARIA 1.2). */}
        <span className="tabular-nums" suppressHydrationWarning>
          <VisuallyHidden>{t("status.clock")}</VisuallyHidden>{" "}
          {clock ? <time dateTime={clock}>{clock}</time> : "--:--:--"}
        </span>
        {chrome.scanning ? (
          <span className="flex items-center gap-1.5 font-sans text-[12.5px] font-bold text-red-text">
            <Spinner size={13} />
            {t("status.analysing")}
          </span>
        ) : null}
        {chrome.done ? (
          <Button
            variant="subtle"
            size="sm"
            // 30px as drawn on desktop; 44px touch target on phones (< md).
            className="h-[30px] rounded-sm px-2.5 text-[12.5px] max-md:min-h-11"
            onClick={onReset}
          >
            {t("status.newScan")}
          </Button>
        ) : null}
      </span>
    </div>
  );
}
