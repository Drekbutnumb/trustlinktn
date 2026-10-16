"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import { cn } from "@/lib/utils";

import { READY_REASONS, REASON_MAX, REASON_MIN, type ReasonGroup } from "../data";

/**
 * A written reason: pick a ready one (data.ts READY_REASONS, its words in modUsers.reasons), then
 * edit the text. The counter says when the API would refuse it (5 to 1000 characters).
 */
export function ReasonField({
  group,
  value,
  onChange,
  label,
  hint,
}: {
  group: ReasonGroup;
  value: string;
  onChange: (text: string) => void;
  label: string;
  hint?: string;
}) {
  const t = useTranslations("modUsers.reasons");
  const id = useId();
  const n = value.trim().length;
  const short = n > 0 && n < REASON_MIN;
  return (
    <div className="flex flex-col gap-2" data-testid={`reason-${group}`}>
      <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {t("ready")}
      </p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("ready")}>
        {READY_REASONS[group].map((r) => {
          const text = t(`${group}.${r}.text` as "sanction.unsupported_claims.text");
          // a ready text the moderator then edits stays "picked" only while unchanged
          const on = value.trim() === text;
          return (
            <button
              key={r}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(text)}
              className={cn(
                "max-w-full rounded-full border px-2.5 py-1 text-start text-[12px] font-semibold",
                on
                  ? "border-text bg-text text-bg"
                  : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
              )}
              data-testid="ready-reason"
            >
              {t(`${group}.${r}.short` as "sanction.unsupported_claims.short")}
            </button>
          );
        })}
      </div>
      <label htmlFor={id} className="mt-1 text-[13px] font-bold text-text">
        {label}
      </label>
      <textarea
        id={id}
        rows={4}
        value={value}
        maxLength={REASON_MAX}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={short || undefined}
        aria-describedby={`${id}-count`}
        className="rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text outline-none focus:border-line-hi"
        data-testid="reason-text"
      />
      <div className="flex items-center gap-2 text-[12px] text-muted">
        {hint ? <span className="min-w-0 flex-1">{hint}</span> : <span className="flex-1" />}
        <span id={`${id}-count`} className={cn("font-mono", short ? "font-bold text-text" : "")}>
          {short ? t("tooShort", { n: REASON_MIN }) : `${n}/${REASON_MAX}`}
        </span>
      </div>
    </div>
  );
}
