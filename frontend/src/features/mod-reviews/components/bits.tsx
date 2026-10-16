"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { Icon, Kbd, Mono, Skeleton, toast } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import {
  AGE_CLASS,
  ageLevel,
  OWN_ERRORS,
  shortId,
  shortcutOf,
  type KeyAction,
  type Part,
} from "../data";

/** A card's head, as on "Ma boutique": the section's dot, the mono kicker, a rule fading out. */
export function CardHead({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-2.5">
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
      <h3 className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
        {children}
      </h3>
      <span
        aria-hidden
        className="h-px flex-1 bg-linear-to-r from-line to-transparent rtl:bg-linear-to-l"
      />
      {end}
    </div>
  );
}

/** A card of the opened case. */
export function Box({
  title,
  end,
  children,
  className,
  testId,
}: {
  title: ReactNode;
  end?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section
      className={cn("rounded-xl border border-line bg-panel px-[18px] py-4", className)}
      data-testid={testId}
    >
      <CardHead end={end}>{title}</CardHead>
      {children}
    </section>
  );
}

/** Stars as on the store's reviews (warn colour, the empty ones faded). */
export function Stars({ n, size = 12 }: { n: number | null; size?: number }) {
  const t = useTranslations("modReviews");
  if (n == null) return <span className="text-[12px] text-muted">{t("noStars")}</span>;
  return (
    <span
      className="inline-flex items-center gap-0.5 text-warn-text"
      role="img"
      aria-label={t("starsOf", { n })}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name="star" size={size} className={i <= n ? "" : "opacity-25"} />
      ))}
    </span>
  );
}

/** How long it waits, coloured after the thresholds of data.ts. */
export function Age({ at, now, className }: { at: string; now: number; className?: string }) {
  const format = useFormatter();
  const level = ageLevel(at, now);
  return (
    <time
      dateTime={at}
      title={format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
      className={cn(
        "font-mono text-[11px] whitespace-nowrap",
        AGE_CLASS[level],
        level !== "fresh" && "font-bold",
        className,
      )}
      data-age={level}
    >
      {format.relativeTime(new Date(at), now)}
    </time>
  );
}

/** A full date and its relative time. */
export function When({ at, now }: { at: string; now: number }) {
  const format = useFormatter();
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <Mono className="text-[12.5px]">
        {format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
      </Mono>
      <Age at={at} now={now} />
    </span>
  );
}

/** An id, short in mono, with a copy button (the whole id goes to the clipboard). */
export function CopyId({ id, label }: { id: string; label: string }) {
  const t = useTranslations("modReviews");
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setDone(true);
      toast.success(t("copied", { what: label }));
      window.setTimeout(() => setDone(false), 1400);
    } catch {
      toast.error(t("copyFailed"));
    }
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <Mono className="text-[12px] text-text" title={id}>
        {shortId(id)}
      </Mono>
      <button
        type="button"
        onClick={copy}
        aria-label={t("copyId", { what: label })}
        title={t("copyId", { what: label })}
        className="grid size-6 place-items-center rounded-xs border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
        data-testid="copy-id"
      >
        <Icon name={done ? "check" : "copy"} size={13} />
      </button>
    </span>
  );
}

/** A key cap of the section (letters from data.ts, Enter / Esc translated). */
export function KeyCap({
  action,
  part,
  className,
}: {
  action: KeyAction;
  part: Part;
  className?: string;
}) {
  const t = useTranslations("modReviews");
  const s = shortcutOf(action, part);
  if (!s) return null;
  return (
    <Kbd className={cn("ms-1", className)}>
      {s.word ? t(`caps.${s.word}` as "caps.enter") : s.cap}
    </Kbd>
  );
}

/** The words of an API error: the section's own, else `errors.codes`, else a generic line. */
export function useErrorWords(): (e: unknown) => string {
  const t = useTranslations("modReviews");
  const codes = useTranslations("errors.codes");
  return (e: unknown) => {
    if (!(e instanceof ApiError)) return t("errors.generic");
    if ((OWN_ERRORS as readonly string[]).includes(e.code))
      return t(`errors.${e.code}` as "errors.generic");
    if (codes.has(e.code as never)) return codes(e.code as never);
    return t("errors.generic");
  };
}

/** A failed list: one line (403 says the pages are for staff), a retry. */
export function QueueError({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const t = useTranslations("modReviews");
  const words = useErrorWords();
  const denied = error.status === 403;
  return (
    <p
      role="alert"
      className="m-0 flex flex-wrap items-center gap-2 rounded-tile border border-line bg-panel2 px-4 py-3 text-[13px]"
      data-testid={denied ? "mod-reviews-denied" : "mod-reviews-error"}
    >
      <Icon name="alert" size={15} className="text-warn-text" />
      <span className="flex-1">{denied ? t("errors.staffOnly") : words(error)}</span>
      {denied ? null : (
        <button
          type="button"
          onClick={onRetry}
          className="h-7 rounded-md border border-line bg-transparent px-2.5 text-[12px] font-bold text-text hover:bg-panel"
        >
          {t("retry")}
        </button>
      )}
    </p>
  );
}

/** Placeholder rows while a list loads. */
export function ListSkeleton({ grid }: { grid?: boolean }) {
  return grid ? (
    <div className="grid grid-cols-3 gap-2 p-3" aria-hidden>
      {Array.from({ length: 9 }, (_, i) => (
        <Skeleton key={i} className="aspect-square rounded-tile" />
      ))}
    </div>
  ) : (
    <div className="flex flex-col" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-line2 px-4 py-3.5">
          <Skeleton className="size-9 rounded-tile" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Placeholder of the opened case. */
export function CaseSkeleton() {
  return (
    <div className="flex flex-col gap-4 p-5" aria-hidden>
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-[320px] w-full rounded-tile" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

/** One filter chip with its count, as on the other lists of the app. */
export function FilterChip({
  on,
  onClick,
  label,
  count,
  testId,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  count: number;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold whitespace-nowrap",
        on
          ? "border-text bg-text text-bg"
          : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
        !on && count === 0 && "opacity-60",
      )}
      data-testid={testId}
    >
      {label}
      <span className="font-mono text-[10.5px] opacity-70">{count}</span>
    </button>
  );
}

/** The search inside a loaded list. */
export function ListSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <label className="relative block">
      <Icon
        name="search"
        size={15}
        className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 w-full rounded-md border border-line bg-input ps-9 pe-3 text-[13.5px] text-text outline-none placeholder:text-muted focus:border-line-hi"
        data-testid="mod-reviews-search"
      />
    </label>
  );
}
