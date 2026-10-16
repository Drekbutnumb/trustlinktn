"use client";

import { useId } from "react";

import { cn } from "@/lib/utils";

import { LABEL } from "./parts";

/**
 * A written reason: pick a ready one (it fills the box), then edit it. The count turns from
 * muted to text once the minimum is reached.
 */
export function ReasonField({
  label,
  readyLabel,
  ready,
  value,
  onChange,
  placeholder,
  min,
  max,
  minNote,
  testId,
}: {
  label: string;
  readyLabel: string;
  ready: readonly { id: string; text: string }[];
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  min: number;
  max: number;
  minNote: string;
  testId: string;
}) {
  const id = useId();
  const long = value.trim().length;
  return (
    <div className="flex flex-col gap-2">
      <p className={LABEL}>{readyLabel}</p>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={readyLabel}>
        {ready.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={value === r.text}
            onClick={() => onChange(r.text)}
            className={cn(
              "max-w-full rounded-sm border px-2.5 py-1 text-start text-[12px] leading-snug font-semibold",
              value === r.text
                ? "border-text bg-panel2 text-text"
                : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
            )}
            data-testid={`${testId}-ready-${r.id}`}
          >
            {r.text}
          </button>
        ))}
      </div>
      <label htmlFor={id} className={cn(LABEL, "mt-1")}>
        {label}
      </label>
      <textarea
        id={id}
        dir={value ? "auto" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, max))}
        rows={3}
        placeholder={placeholder}
        className="w-full resize-y rounded-md border border-line bg-input px-3 py-2 text-[13.5px] leading-normal text-text outline-none focus:border-line-hi"
        data-testid={testId}
      />
      <p className="m-0 flex items-center justify-between gap-2 text-[11.5px]">
        <span className={long >= min ? "text-faint" : "font-semibold text-text"}>
          {long >= min ? "" : minNote}
        </span>
        <span className="font-mono text-faint">
          {long} / {max}
        </span>
      </p>
    </div>
  );
}
