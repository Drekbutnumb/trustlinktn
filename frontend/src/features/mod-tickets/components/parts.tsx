"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { Chip, Icon, Kbd, Mono, toast } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  keyLabel,
  OWN_ERROR_CODES,
  shortId,
  systemNoteKey,
  TONE_VAR,
  type ShortcutId,
  type Tone,
} from "../data";

/** A section's small mono key (as on the Messages page and "Ma boutique"). */
export const LABEL =
  "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase";
/** A facts card (the Messages page's context boxes). */
export const CARD = "rounded-xl border border-line bg-bg px-4 py-3.5";

/** "now", ticking once a minute so ages stay true while the page is open. */
export function useNow(stepMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(id);
  }, [stepMs]);
  return now;
}

/** The API's error envelope in words: this page's own codes, then `errors.codes`, then generic. */
export function useErrorText(): (e: unknown) => string {
  const t = useTranslations("modTickets");
  const errors = useTranslations("errors.codes");
  return useCallback(
    (e: unknown) => {
      if (e instanceof ApiError) {
        if ((OWN_ERROR_CODES as readonly string[]).includes(e.code))
          return t(`errors.${e.code}` as "errors.invalid_status");
        if (errors.has(e.code as never)) return errors(e.code as never);
      }
      return t("errors.generic");
    },
    [t, errors],
  );
}

/**
 * A status step's note in words (null: none): a note the platform wrote itself (`code`) worded
 * here, a moderator's note as written (a code this page doesn't know: the API's English default).
 */
export function useNoteText(): (h: { note?: string | null; code?: string | null }) => string | null {
  const t = useTranslations("modTickets.systemNotes");
  return useCallback(
    (h: { note?: string | null; code?: string | null }) => {
      const key = systemNoteKey(h.code);
      if (key) return t(key);
      return h.note?.trim() ? h.note : null;
    },
    [t],
  );
}

/** Copy a value (an id, a number) with a toast that says so. */
export function CopyButton({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const t = useTranslations("modTickets.case");
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={async () => {
        try {
          await navigator.clipboard?.writeText(value);
          toast.success(t("copied"), { description: value });
        } catch {
          toast.error(t("copyFailed"));
        }
      }}
      className={cn(
        "inline-grid size-6 shrink-0 place-items-center rounded-sm border-0 bg-transparent text-faint hover:bg-panel2 hover:text-text",
        className,
      )}
      data-testid="copy-id"
    >
      <Icon name="copy" size={13} />
    </button>
  );
}

/** An id in short mono form with its copy button. */
export function IdLine({ id, label }: { id: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Mono className="text-[12px] text-muted" title={id}>
        {shortId(id)}
      </Mono>
      <CopyButton value={id} label={label} />
    </span>
  );
}

/** A status as a chip: still open in the strong look, closed in green (facts, no verdict). */
export function StatusChip({
  name,
  open,
  size = "sm",
}: {
  name: string;
  open: boolean;
  size?: "sm" | "md";
}) {
  return (
    <Chip variant={open ? "strong" : "green"} size={size} dot data-testid="ticket-status">
      {name}
    </Chip>
  );
}

/** "il y a 2 j", coloured by the age tone of the row. */
export function Age({ at, tone, now }: { at: string; tone: Tone; now: number }) {
  const format = useFormatter();
  return (
    <time
      dateTime={at}
      className="shrink-0 font-mono text-[11px] font-semibold whitespace-nowrap"
      style={{ color: TONE_VAR[tone] }}
      title={format.relativeTime(new Date(at), now)}
    >
      {format.relativeTime(new Date(at), { now, style: "short" })}
    </time>
  );
}

/** A date and time in mono ("06/10 · 05:37"). */
export function When({ at, withYear = false }: { at: string; withYear?: boolean }) {
  const format = useFormatter();
  const d = new Date(at);
  return (
    <Mono className="text-[11.5px] text-muted">
      {format.dateTime(d, {
        day: "2-digit",
        month: "2-digit",
        ...(withYear ? { year: "numeric" } : {}),
      })}
      {" · "}
      {format.dateTime(d, { hour: "2-digit", minute: "2-digit" })}
    </Mono>
  );
}

/** A staff member or an author: @nickname linking to the account page of moderation. */
export function PersonLink({
  person,
  className,
}: {
  person: { user_id: string; nickname: string };
  className?: string;
}) {
  return (
    <Link
      href={moderationHref("users", person.user_id)}
      className={cn("font-bold text-text no-underline hover:underline", className)}
    >
      <bdi>@{person.nickname}</bdi>
    </Link>
  );
}

/** A key hint next to a button. */
export function KeyHint({ id, className }: { id: ShortcutId; className?: string }) {
  return (
    <Kbd className={cn("ms-1 hidden px-1 py-0 text-[10px] md:inline-flex", className)}>
      {keyLabel(id)}
    </Kbd>
  );
}

/** One fact line: a muted key and its value (end-aligned), hairline above. */
export function Fact({
  k,
  children,
  className,
}: {
  k: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline gap-2.5 border-t border-line2 py-1.5 text-[13px] first-of-type:border-t-0",
        className,
      )}
    >
      <span className="shrink-0 text-muted">{k}</span>
      <span className="min-w-0 flex-1 text-end font-bold [overflow-wrap:anywhere]">{children}</span>
    </div>
  );
}
