"use client";

import { useTranslations } from "next-intl";

import { Mono } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import { useNow } from "./useNow";
import { codeTime } from "./view";
import styles from "./window.module.css";

const RING_R = 21;
const RING_LENGTH = 2 * Math.PI * RING_R;

export interface CodeTicketProps {
  code: string;
  expiresAt: string | null | undefined;
  copied: boolean;
  onCopy: () => void;
}

export function CodeTicket({ code, expiresAt, copied, onCopy }: CodeTicketProps) {
  const t = useTranslations("setup.window.code");
  const now = useNow(30_000);
  const time = codeTime(expiresAt, now);
  const dash = (time?.ratio ?? 0) * RING_LENGTH;
  return (
    <div
      data-slot="code-ticket"
      className="relative mt-3.5 grid grid-cols-[58px_minmax(0,1fr)_auto] items-stretch overflow-hidden rounded-xl border border-line-hi bg-input max-sm:grid-cols-[44px_minmax(0,1fr)]"
    >
      <div
        className={cn(
          styles.stub,
          "flex items-center justify-center border-e-[1.5px] border-dashed border-line-hi bg-panel max-sm:row-span-2",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            styles.vertical,
            "font-mono text-[10.5px] font-semibold tracking-[.3em] text-(--sc)",
          )}
        >
          {t("stub")}
        </span>
      </div>
      <div className="flex min-w-0 items-center gap-3 py-4 ps-5 pe-3 max-sm:ps-4">
        <Mono
          data-slot="code"
          className="truncate text-[34px] font-semibold tracking-[.08em] whitespace-nowrap max-sm:text-[24px]"
        >
          {code}
        </Mono>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onCopy}
          className={cn(
            "h-10 shrink-0 cursor-pointer rounded-[11px] border border-line-hi bg-transparent px-[13px] text-[13px] font-bold text-text transition-colors duration-200 hover:bg-panel2",
            focusRing,
          )}
        >
          {copied ? t("copied") : t("copy")}
        </button>
      </div>
      {time ? (
        <div className="flex items-center gap-[9px] ps-1 pe-4 max-sm:col-start-2 max-sm:ps-4 max-sm:pb-3">
          <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true" data-slot="ring">
            <circle
              cx="26"
              cy="26"
              r={RING_R}
              fill="none"
              stroke="var(--line-hi)"
              strokeWidth="5"
            />
            <circle
              cx="26"
              cy="26"
              r={RING_R}
              fill="none"
              stroke="var(--sc)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={`${dash.toFixed(1)} ${RING_LENGTH.toFixed(1)}`}
              transform="rotate(-90 26 26)"
            />
          </svg>
          <span className="text-[11.5px] leading-[1.3] text-muted">
            <strong data-slot="ttl" className="block font-mono text-[14px] font-bold text-text">
              {t("ttl", { hours: String(time.hours), minutes: time.minutes })}
            </strong>
            {t("valid")}
          </span>
        </div>
      ) : null}
    </div>
  );
}
