"use client";

import { useFormatter, useTranslations } from "next-intl";
import { type RefObject, useCallback, useEffect, useState } from "react";

import { CornerBrackets } from "@/components/brand";
import { Button, Chip, Icon, type IconName, Kbd, Mono, toast } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  keyLabel,
  OWN_ERROR_CODES,
  shortId,
  systemNoteKey,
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
export function useNoteText(): (h: {
  note?: string | null;
  code?: string | null;
}) => string | null {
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

/** The look of a status: a neutral outline, its text and a 6 px dot (green once finished). */
export const OUTLINE_CHIP = "border-line-hi bg-transparent text-text";

/** A status as a chip: the dot says whether the ticket is still open (facts, no verdict). */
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
    <Chip
      variant="neutral"
      size={size}
      dot
      dotClassName={open ? "bg-muted" : "bg-green"}
      className={OUTLINE_CHIP}
      data-testid="ticket-status"
    >
      {name}
    </Chip>
  );
}

/** "il y a 2 j" in muted mono (the red word "en retard" says when it is late). */
export function Age({ at, tone, now }: { at: string; tone: Tone; now: number }) {
  const format = useFormatter();
  return (
    <time
      dateTime={at}
      className={cn(
        "shrink-0 font-mono text-[11px] whitespace-nowrap",
        tone === "done" ? "text-faint" : "text-muted",
      )}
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

/** Which ends of a scrolling row hide chips (physical sides, so RTL works): a CSS mask fades them. */
export function useFadeMask(ref: RefObject<HTMLElement | null>): string | undefined {
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const max = el.scrollWidth - el.clientWidth;
      const rtl = getComputedStyle(el).direction === "rtl";
      const pos = Math.abs(el.scrollLeft);
      const fromStart = max > 1 && pos > 1;
      const toEnd = max > 1 && pos < max - 1;
      const next = rtl ? { left: toEnd, right: fromStart } : { left: fromStart, right: toEnd };
      setEdges((e) => (e.left === next.left && e.right === next.right ? e : next));
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      ro.disconnect();
    };
  }, [ref]);
  if (!edges.left && !edges.right) return undefined;
  return `linear-gradient(to right, ${edges.left ? "transparent" : "black"} 0, black 24px, black calc(100% - 24px), ${edges.right ? "transparent" : "black"} 100%)`;
}

/**
 * The empty state of the moderator pages (as on "Réclamations"): the viewfinder corners, a 24 px
 * title, one sentence, the red "open the oldest ↵" when there is one, the keys of the list.
 */
export function EmptyCase({
  icon,
  title,
  text,
  action,
  keys,
  keysLabel,
  children,
  testId,
  className,
}: {
  icon: IconName;
  title: string;
  text?: string;
  action?: { label: string; onClick: () => void; testId?: string } | null;
  keys?: readonly { keys: readonly string[]; label: string }[];
  keysLabel?: string;
  children?: React.ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center gap-4 p-8 text-center",
        className,
      )}
      data-testid={testId}
    >
      <CornerBrackets state="locked" />
      <span className="grid size-12 place-items-center rounded-tile bg-panel2 text-muted">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <p className="m-0 font-display text-[24px] font-bold tracking-[-0.01em]">{title}</p>
        {text ? (
          <p className="m-0 mt-1 max-w-[440px] text-[13.5px] leading-normal text-muted">{text}</p>
        ) : null}
      </div>
      {action ? (
        <Button onClick={action.onClick} data-testid={action.testId}>
          {action.label}
          <Kbd className="border-on-red/50 text-on-red">↵</Kbd>
        </Button>
      ) : null}
      {children}
      {keys?.length ? (
        <ul
          className="m-0 flex list-none flex-wrap justify-center gap-x-4 gap-y-2 p-0 text-[12px] text-muted"
          aria-label={keysLabel}
        >
          {keys.map((k) => (
            <li key={k.label} className="inline-flex items-center gap-1.5">
              {k.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
              {k.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
