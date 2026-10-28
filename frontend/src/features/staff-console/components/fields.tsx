"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { Icon } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

export const INPUT =
  "h-11 w-full min-w-0 rounded-md border bg-input px-3.5 text-[15px] text-text outline-none transition-[border-color,box-shadow] duration-fast placeholder:text-faint focus-visible:border-red-text focus-visible:shadow-[0_0_0_4px_color-mix(in_srgb,var(--red)_14%,transparent)]";

export function Field({
  id,
  label,
  hint,
  children,
  className,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13.5px] font-bold">
          {label}
        </label>
        {hint ? <span className="text-[12px] text-faint">{hint}</span> : null}
      </span>
      {children}
    </div>
  );
}

export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  invalid,
  describedBy,
  disabled,
  placeholder,
  testId,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  placeholder?: string;
  testId?: string;
}) {
  const t = useTranslations("staffConsole.fields");
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        spellCheck={false}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn(INPUT, "pe-11 font-mono tracking-[0.04em]", invalid ? "border-red-line" : "border-line")}
        data-testid={testId}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? t("hide") : t("show")}
        aria-pressed={shown}
        className={cn(
          "absolute end-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-sm border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text",
          focusRing,
        )}
      >
        <Icon name={shown ? "eyeOff" : "eye"} size={15} />
      </button>
    </div>
  );
}

export function ErrorLine({
  id,
  code,
  children,
  testId,
}: {
  id?: string;
  code?: string | null;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <p
      id={id}
      role="alert"
      data-code={code ?? undefined}
      className="m-0 flex items-start gap-2 text-[13px] leading-snug font-bold text-red-text"
      data-testid={testId}
    >
      <Icon name="alert" size={14} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function Eyebrow({ children, tone = "red" }: { children: ReactNode; tone?: "red" | "muted" }) {
  return (
    <span
      className={cn(
        "flex items-center gap-2 font-mono text-[11px] font-bold tracking-[0.14em] uppercase rtl:tracking-normal",
        tone === "red" ? "text-red-text" : "text-muted",
      )}
    >
      {children}
    </span>
  );
}
