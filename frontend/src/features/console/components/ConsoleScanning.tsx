"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono, Spinner } from "@/components/ui";
import { isDetectedPlatform } from "@/lib/scan";
import { cn } from "@/lib/utils";

import styles from "../console.module.css";
import { SCAN_STEPS } from "../data";
import { usePlatformLabel } from "../hooks/usePlatformLabel";
import type { LogLine } from "../types";

export interface ConsoleScanningProps {
  input: string;
  /** Index of the active step (0..3). */
  step: number;
  logs: LogLine[];
}

/** Translate one mono log line (the platform code becomes its label). */
export function useLogText() {
  const t = useTranslations("console");
  const platformLabel = usePlatformLabel();
  return (line: LogLine): string => {
    const v = line.values ?? {};
    switch (line.key) {
      case "recognized":
        return t("log.recognized", {
          platform: platformLabel(isDetectedPlatform(v.platform) ? v.platform : "link"),
        });
      case "identity":
        return t("log.identity", { handles: Number(v.handles ?? 0) });
      case "aiReport":
        return t("log.aiReport", {
          photos: Number(v.photos ?? 0),
          reviewed: Number(v.reviewed ?? 0),
        });
      case "aiEmpty":
        return t("log.aiEmpty", { photos: Number(v.photos ?? 0) });
      case "readyReport":
        return t("log.readyReport");
      case "readyEmpty":
        return t("log.readyEmpty");
      case "failed":
        return t("log.failed", { code: String(v.code ?? "") });
    }
  };
}

/**
 * Scanning: the input in mono, the log with its caret, the four steps ticking.
 *
 * This block is the console's busy content (its lines and steps change every tick), so
 * it carries `aria-busy`; the console's status region sits outside it, otherwise a
 * busy ancestor would let assistive technologies drop the "Scan en cours" message.
 */
export function ConsoleScanning({ input, step, logs }: ConsoleScanningProps) {
  const t = useTranslations("console");
  const logText = useLogText();
  return (
    <div
      aria-busy="true"
      data-slot="scan-body"
      className="relative flex tl-up flex-col gap-3 px-6 pt-3.5 pb-5"
    >
      <Mono className="text-[15px] font-semibold break-all">{input}</Mono>
      {/* 122px outside: the drawing's log is 96px of content + 12px padding + 1px border. */}
      <div
        data-slot="scan-log"
        className="flex min-h-[122px] flex-col gap-1 rounded-md border border-line2 bg-input px-3.5 py-3 font-mono text-xs"
      >
        {logs.map((line, i) => (
          <span key={`${i}-${line.key}`} className="flex tl-up gap-2.5">
            <span className="shrink-0 text-faint">{line.t}</span>
            {/* Mirrored in RTL: the arrow points from the timestamp to the text. */}
            <span className="shrink-0 text-red-text rtl:-scale-x-100" aria-hidden="true">
              →
            </span>
            <span className="text-text">{logText(line)}</span>
          </span>
        ))}
        <span className={styles.caret} aria-hidden="true" />
      </div>
      <ol className="m-0 flex list-none flex-col p-0">
        {SCAN_STEPS.map((id, i) => {
          const status = i < step ? "done" : i === step ? "active" : "todo";
          return (
            <li
              key={id}
              data-status={status}
              className={cn(
                "flex items-center gap-3 border-b border-line2 py-2.5 text-sm",
                status === "done" && "tl-up font-medium text-muted",
                status === "active" && "font-bold text-text",
                status === "todo" && "text-faint",
              )}
              aria-current={status === "active" ? "step" : undefined}
            >
              {status === "done" ? (
                <Icon name="check" size={18} strokeWidth={2.8} className="shrink-0 text-green" />
              ) : status === "active" ? (
                <Spinner size={18} className="text-red-text" />
              ) : (
                <span
                  aria-hidden="true"
                  className="box-border size-[18px] shrink-0 rounded-full border border-line-hi"
                />
              )}
              <span>{t(`steps.${id}`)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
