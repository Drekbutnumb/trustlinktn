"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui";
import { cn } from "@/lib/utils";

export type Privacy = "private" | "public";

export type FieldTone = "neutral" | "ok" | "warn" | "error" | "bad";

const TONE_BORDER: Record<FieldTone, string> = {
  neutral: "border-line",
  ok: "border-green",
  warn: "border-amber",
  error: "border-red",
  bad: "border-red/70",
};

export interface InputClassOptions {
  tone?: FieldTone;
  mono?: boolean;
  lead?: "icon" | "at" | "none";
  trail?: "toggle" | "check" | "none";
}

export function inputClass({
  tone = "neutral",
  mono = false,
  lead = "icon",
  trail = "none",
}: InputClassOptions = {}): string {
  return cn(
    "h-[50px] w-full min-w-0 rounded-md border bg-input text-[16px] text-text",
    "transition-[border-color] duration-300 ease-[ease]",
    mono ? "font-mono" : "font-sans",
    lead === "icon" ? "ps-[42px]" : lead === "at" ? "ps-[34px]" : "ps-3.5",
    trail === "toggle" ? "pe-[50px]" : trail === "check" ? "pe-11" : "pe-3.5",
    TONE_BORDER[tone],
  );
}

export function PrivacyPill({ privacy }: { privacy: Privacy }) {
  const t = useTranslations("signup.profile.privacy");
  const isPrivate = privacy === "private";
  return (
    <span
      data-slot="privacy-pill"
      data-privacy={privacy}
      className={cn(
        "inline-flex h-6 items-center gap-[5px] rounded-full border px-[9px] text-[11.5px] font-bold tracking-[0.01em]",
        isPrivate ? "border-line bg-panel2 text-muted" : "border-line-hi bg-transparent text-text",
      )}
    >
      <Icon name={isPrivate ? "lock" : "eye"} size={isPrivate ? 12 : 13} strokeWidth={2.4} />
      {t(privacy)}
    </span>
  );
}

export interface FieldProps {
  id: string;
  label: string;
  privacy?: Privacy;
  lead?: IconName | "at";
  leadSize?: number;
  leadStrokeWidth?: number;
  controlClassName?: string;
  trailing?: ReactNode;
  note?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Field({
  id,
  label,
  privacy,
  lead,
  leadSize = 17,
  leadStrokeWidth = 2,
  controlClassName,
  trailing,
  note,
  className,
  children,
}: FieldProps) {
  return (
    <div data-slot="field" className={cn("flex min-w-0 flex-col gap-2", className)}>
      <span className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[14px] font-bold">
          {label}
        </label>
        {privacy ? <PrivacyPill privacy={privacy} /> : null}
      </span>
      <div className={cn("relative", controlClassName)}>
        {lead === "at" ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute start-3.5 top-0 flex h-[50px] items-center font-mono text-[16px] text-faint"
          >
            @
          </span>
        ) : lead ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute start-3.5 top-0 flex h-[50px] items-center text-faint"
          >
            <Icon name={lead} size={leadSize} strokeWidth={leadStrokeWidth} />
          </span>
        ) : null}
        {children}
        {trailing}
      </div>
      {note}
    </div>
  );
}

export function FieldHint({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <span id={id} className="text-[12.5px] leading-[1.4] text-muted">
      {children}
    </span>
  );
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <span
      id={id}
      role="alert"
      data-slot="field-error"
      className="text-[12.5px] leading-[1.4] font-semibold text-red-text"
    >
      {children}
    </span>
  );
}
