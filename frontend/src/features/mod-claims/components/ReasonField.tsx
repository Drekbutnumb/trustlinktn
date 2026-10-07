"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

import { cn } from "@/lib/utils";

import { readyReasonsFor, TEXT_LIMITS, type TextKind } from "../data";

/**
 * A written reason: pick a ready reason (one click fills the box), then edit it. The limits are
 * the API's (min / max characters); Ctrl + Enter sends.
 */
export function ReasonField({
  form,
  kind,
  value,
  onChange,
  label,
  hint,
  onSubmit,
}: {
  /** Which ready reasons (data.ts `READY_REASONS`): a decision, or an outcome's category. */
  form: string | null;
  kind: TextKind;
  value: string;
  onChange: (v: string) => void;
  label: string;
  hint?: string;
  onSubmit?: () => void;
}) {
  const t = useTranslations("modClaims");
  const id = useId();
  const ready = form ? readyReasonsFor(form) : [];
  const { min, max } = TEXT_LIMITS[kind];
  const n = value.trim().length;
  const short = min > 0 && n > 0 && n < min;
  return (
    <div className="flex flex-col gap-2" data-testid="mod-claim-reason">
      <label htmlFor={id} className="flex items-baseline gap-2 text-[13px] font-bold">
        {label}
        <span className="font-mono text-[10px] font-medium tracking-[0.1em] text-muted uppercase">
          {min > 0 ? t("reason.required") : t("reason.optional")}
        </span>
      </label>
      {ready.length ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("reason.readyAria")}>
          {ready.map((r) => {
            const text = t(`reasons.${form}.${r}.text` as "reasons.hide.insults.text");
            return (
              <button
                key={r}
                type="button"
                aria-pressed={value === text}
                onClick={() => onChange(text)}
                className={cn(
                  "h-7 rounded-full border px-2.5 text-[12px] font-semibold",
                  value === text
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-text hover:bg-panel2",
                )}
                data-testid={`ready-${r}`}
              >
                {t(`reasons.${form}.${r}.short` as "reasons.hide.insults.short")}
              </button>
            );
          })}
        </div>
      ) : null}
      <textarea
        id={id}
        rows={4}
        value={value}
        maxLength={max}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && onSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
        aria-invalid={short || undefined}
        placeholder={t("reason.placeholder")}
        className={cn(
          "w-full rounded-md border bg-input px-3 py-2 text-[13.5px] leading-normal text-text placeholder:text-muted",
          short ? "border-warn-text" : "border-line",
        )}
        data-testid="mod-claim-reason-input"
      />
      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
        {hint ? <span>{hint}</span> : null}
        <span className="flex-1" />
        <span className={cn("font-mono", short && "text-warn-text")}>
          {min > 0 ? t("reason.counterMin", { n, max, min }) : t("reason.counter", { n, max })}
        </span>
      </div>
    </div>
  );
}
