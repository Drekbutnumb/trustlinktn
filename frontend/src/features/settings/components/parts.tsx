"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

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
    <div
      className="flex flex-wrap items-center gap-x-[18px] gap-y-2 py-3.5 ps-[26px] pe-6"
      data-testid={testId}
    >
      <span className="min-w-0 flex-1">
        <strong className="block text-[14px]">{k}</strong>
        {sub ? (
          <span className="mt-px block text-[12.5px] leading-[1.45] text-muted">{sub}</span>
        ) : null}
      </span>
      <span className="flex flex-wrap items-center justify-end gap-2">{children}</span>
    </div>
  );
}

export function ToolButton({
  pressed,
  onClick,
  children,
}: {
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-[34px] items-center gap-1 rounded-pill border px-[9px] text-[12px] font-bold whitespace-nowrap hover:border-line-hi hover:bg-panel2 hover:text-text",
        pressed ? "border-line-hi text-text" : "border-line text-muted",
      )}
    >
      {children}
    </button>
  );
}

export function Chip({ tone, children }: { tone: "green" | "warn"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-xs border border-line px-2 text-[11.5px] font-bold whitespace-nowrap",
        tone === "green" ? "text-green" : "text-warn-text",
      )}
    >
      {children}
    </span>
  );
}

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

export function Locked({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-sm border border-line px-2 font-mono text-[11px] text-muted">
      <Icon name="padlock" size={11} />
      {children}
    </span>
  );
}

export function useErrorText(fallback: string): (e: unknown) => string {
  const errors = useTranslations("errors.codes");
  return (e) =>
    e instanceof ApiError && errors.has(e.code as never) ? errors(e.code as never) : fallback;
}
