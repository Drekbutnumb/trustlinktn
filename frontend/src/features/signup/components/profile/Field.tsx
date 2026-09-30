"use client";

/**
 * One field of the profile form (drawing: step 3 grid): the label row with its privacy pill
 * ("privé" filled grey + padlock, "public" outlined + eye), the 50px input with its leading
 * icon (or the mono "@" of the nickname), an optional trailing part (eye toggle, match check)
 * and the line under it (hint, live status or error).
 *
 * The input itself is passed by the caller (it owns value, handlers and aria); `inputClass()`
 * gives it the drawing's look and the border of its state.
 */
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/ui";
import { cn } from "@/lib/utils";

export type Privacy = "private" | "public";

/**
 * Border of a field (drawing): `ok` green, `warn` amber (a format the server would refuse),
 * `error` red (taken, refused by the server), `bad` the softer red of a password that does not
 * pass yet.
 */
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
  /** JetBrains Mono (nickname, passwords, store link) instead of IBM Plex Sans. */
  mono?: boolean;
  /** Leading room: 42px for an icon, 34px for the "@". */
  lead?: "icon" | "at" | "none";
  /** Trailing room for the eye toggle (50px) or the match check (44px). */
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
  /** The input's id (the label points at it). */
  id: string;
  label: string;
  privacy?: Privacy;
  /** Leading icon, or `"at"` for the nickname's mono "@". */
  lead?: IconName | "at";
  /** Leading icon size (drawing: 17 for user / mail, 16 for the padlock). */
  leadSize?: number;
  leadStrokeWidth?: number;
  /** Extra classes of the input's wrapper (the shake of a refused nickname). */
  controlClassName?: string;
  /** Things drawn over the input's end (eye toggle, match check, platform chip). */
  trailing?: ReactNode;
  /** The line under the input (hint, status, error). */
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

/** The grey hint under a field. */
export function FieldHint({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <span id={id} className="text-[12.5px] leading-[1.4] text-muted">
      {children}
    </span>
  );
}

/** A server (or format) error under a field: announced when it appears. */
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
