"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

/** One line of a section: what it is, a sentence under it, its control on the right. */
export function SettingRow({
  k,
  sub,
  children,
  testId,
}: {
  k: string;
  sub?: string;
  children?: React.ReactNode;
  testId?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-3.5" data-testid={testId}>
      <span className="min-w-0 flex-1">
        <strong className="block text-[14px]">{k}</strong>
        {sub ? <span className="text-[12.5px] text-muted">{sub}</span> : null}
      </span>
      <span className="flex flex-wrap items-center gap-2">{children}</span>
    </div>
  );
}

/** An on / off switch (saved at once by its owner). */
export function Toggle({
  on,
  label,
  disabled,
  onFlip,
  testId,
}: {
  on: boolean;
  label: string;
  disabled?: boolean;
  onFlip: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onFlip}
      data-testid={testId}
      className={cn(
        "relative h-6 w-10 shrink-0 rounded-full border border-line-hi disabled:opacity-60",
        on ? "bg-green" : "bg-panel2",
      )}
    >
      <span
        className={cn(
          "absolute top-[2px] size-[18px] rounded-full bg-text transition-[inset-inline-start] duration-normal",
          on ? "start-[18px]" : "start-[2px]",
        )}
      />
    </button>
  );
}

/** A setting that cannot change ("toujours ainsi"), with a padlock. */
export function Locked({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line px-2 font-mono text-[11px] text-muted">
      <Icon name="padlock" size={11} />
      {children}
    </span>
  );
}

/** The words of an API error code, or the section's own "failed" sentence. */
export function useErrorText(fallback: string): (e: unknown) => string {
  const errors = useTranslations("errors.codes");
  return (e) =>
    e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : fallback;
}
