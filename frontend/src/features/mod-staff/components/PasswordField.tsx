"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Icon } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import { generatePassword, passwordStrength } from "../logic";

export const INPUT =
  "h-10 w-full min-w-0 rounded-md border bg-input px-3 text-[14px] text-text outline-none transition-[border-color,box-shadow] duration-fast placeholder:text-faint focus-visible:border-red-text focus-visible:shadow-[0_0_0_4px_color-mix(in_srgb,var(--red)_14%,transparent)]";

const TOOL =
  "grid size-8 shrink-0 place-items-center rounded-sm border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text";

export function PasswordField({
  id,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
  autoComplete = "new-password",
  testId,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  autoComplete?: "new-password" | "off";
  testId?: string;
}) {
  const t = useTranslations("modStaff.field");
  const ts = useTranslations("modStaff.strength");
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const strength = value ? passwordStrength(value) : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <input
            id={id}
            type={shown ? "text" : "password"}
            autoComplete={autoComplete}
            spellCheck={false}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={cn(INPUT, "pe-10 font-mono", invalid ? "border-red-line" : "border-line")}
            data-testid={testId}
          />
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? t("hide") : t("show")}
            aria-pressed={shown}
            className={cn(TOOL, "absolute end-1 top-1/2 -translate-y-1/2", focusRing)}
          >
            <Icon name={shown ? "eyeOff" : "eye"} size={15} />
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            onChange(generatePassword());
            setShown(true);
          }}
          disabled={disabled}
          className={cn(
            "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-line-hi bg-transparent px-3 text-[12.5px] font-bold text-text hover:bg-panel2 disabled:opacity-50",
            focusRing,
          )}
          data-testid="staff-generate-password"
        >
          <Icon name="sparkles" size={14} />
          {t("generate")}
        </button>
        <button
          type="button"
          onClick={copy}
          disabled={!value}
          aria-label={copied ? t("copied") : t("copy")}
          title={copied ? t("copied") : t("copy")}
          className={cn(TOOL, "size-10 rounded-md border border-line disabled:opacity-40", focusRing)}
          data-testid="staff-copy-password"
        >
          <Icon name={copied ? "check" : "copy"} size={15} className={copied ? "text-green" : undefined} />
        </button>
      </div>
      {strength ? (
        <span
          className={cn(
            "flex items-center gap-2 text-[11.5px] font-semibold",
            strength === "weak" ? "text-red-text" : strength === "ok" ? "text-warn-text" : "text-green",
          )}
          data-testid="staff-password-strength"
          data-strength={strength}
        >
          <span aria-hidden="true" className="flex gap-0.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={cn(
                  "h-1.5 w-5 rounded-bar",
                  i < (strength === "weak" ? 1 : strength === "ok" ? 2 : 3) ? "bg-current" : "bg-line",
                )}
              />
            ))}
          </span>
          {ts(strength)}
        </span>
      ) : null}
    </div>
  );
}
