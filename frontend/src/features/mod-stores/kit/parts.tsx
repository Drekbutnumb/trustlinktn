"use client";

import { useFormatter } from "next-intl";

import { Icon, Kbd, Mono, toast, Tooltip } from "@/components/ui";
import { cn } from "@/lib/utils";

import { AGE_CLASS, ageLevel, shortId, type AgeThresholds } from "./logic";

/**
 * Small pieces of the moderator queues, label-free like src/components/ui: every word comes from
 * the page that uses them.
 */

/** A section head as on "Ma boutique": the section's dot, a small mono label, a hairline. */
export function SectionHead({
  children,
  id,
  end,
}: {
  children: React.ReactNode;
  id?: string;
  end?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
      <h3
        id={id}
        className="m-0 font-mono text-[10.5px] font-medium tracking-[0.12em] whitespace-nowrap text-muted uppercase"
      >
        {children}
      </h3>
      <span className="h-px flex-1 bg-line2" aria-hidden />
      {end}
    </div>
  );
}

/** How long ago, coloured once it waited too long (thresholds from the page's data). */
export function AgeTag({
  at,
  now,
  thresholds,
  className,
}: {
  at: string;
  now: number;
  thresholds?: AgeThresholds;
  className?: string;
}) {
  const format = useFormatter();
  const level = thresholds ? ageLevel(at, now, thresholds) : "fresh";
  return (
    <time
      dateTime={at}
      title={format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
      className={cn(
        "font-mono text-[10.5px] whitespace-nowrap",
        AGE_CLASS[level],
        level !== "fresh" && "font-bold",
        className,
      )}
      data-age={level}
    >
      {format.relativeTime(new Date(Math.min(Date.parse(at), now)), now)}
    </time>
  );
}

/** A date written in full (absolute), in mono. */
export function FullDate({ at }: { at: string | null | undefined }) {
  const format = useFormatter();
  if (!at) return null;
  return (
    <Mono className="text-[12.5px]">
      {format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
    </Mono>
  );
}

/** A short id in mono with a copy button (the whole id goes to the clipboard). */
export function CopyId({
  id,
  copyLabel,
  copiedLabel,
  showId = true,
  className,
}: {
  id: string;
  copyLabel: string;
  copiedLabel: string;
  /** false: only the button (the value is already written beside it). */
  showId?: boolean;
  className?: string;
}) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      toast.success(copiedLabel, { description: id });
    } catch {
      toast.error(copyLabel);
    }
  };
  return (
    <span
      className={cn(
        "inline-flex h-[26px] items-center gap-1 rounded-sm border border-line bg-input pe-0.5",
        showId ? "ps-2" : "ps-0.5",
        className,
      )}
      data-testid="copy-id"
    >
      {showId ? (
        <Mono className="text-[11px] text-muted" title={id}>
          {shortId(id)}
        </Mono>
      ) : null}
      <Tooltip content={copyLabel}>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`${copyLabel} ${id}`}
          className="grid size-[22px] place-items-center rounded-xs border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
        >
          <Icon name="copy" size={12} />
        </button>
      </Tooltip>
    </span>
  );
}

/** Filter chips with their counts (black when on, as on Messages and "Ma boutique"). */
export function FilterChips<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {items.map((f) => (
        <button
          key={f.id}
          type="button"
          aria-pressed={value === f.id}
          onClick={() => onChange(f.id)}
          className={cn(
            "inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
            value === f.id
              ? "border-text bg-text text-bg"
              : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
          )}
          data-testid={`filter-${f.id}`}
        >
          {f.label}
          {f.count != null ? (
            <span className="font-mono text-[10.5px] opacity-70">{f.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/** The search inside a list (looks only in what the list already holds). */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (q: string) => void;
  placeholder: string;
  label: string;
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
        aria-label={label}
        className="h-10 w-full rounded-md border border-line-hi bg-input ps-9 pe-3 text-[13.5px] text-text outline-none placeholder:text-muted focus:border-text"
        data-testid="queue-search"
      />
    </label>
  );
}

/** The keys of the page, each with its <Kbd> (the list lives in the page's data). */
export function ShortcutHints({
  items,
  className,
}: {
  items: readonly { keys: readonly string[]; label: string }[];
  className?: string;
}) {
  return (
    <ul
      className={cn(
        "m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-1 p-0 text-[11.5px] text-faint max-[900px]:hidden",
        className,
      )}
      data-testid="shortcuts"
    >
      {items.map((s) => (
        <li key={s.label} className="inline-flex items-center gap-1">
          {s.keys.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
          <span>{s.label}</span>
        </li>
      ))}
    </ul>
  );
}

/** A one-line error or refusal, in the red text colour. */
export function ErrorLine({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="m-0 flex items-start gap-1.5 text-[12.5px] leading-snug text-red-text"
      data-testid="error-line"
    >
      <Icon name="alert" size={14} className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** A short notice inside a case (a fact the moderator must see before deciding). */
export function Notice({
  tone = "warn",
  icon = "info",
  children,
  testId,
}: {
  tone?: "warn" | "info" | "ok";
  icon?: "info" | "alert" | "check" | "lock";
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-tile border px-3.5 py-2.5 text-[13px] leading-snug",
        tone === "warn" && "border-line bg-warn-bg text-warn-text",
        tone === "info" && "border-line bg-panel2 text-text-soft",
        tone === "ok" && "border-line bg-green-bg text-green",
      )}
      data-testid={testId}
    >
      <Icon name={icon} size={15} className="mt-px shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
