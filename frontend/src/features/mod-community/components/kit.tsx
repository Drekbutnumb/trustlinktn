"use client";

import { useTranslations } from "next-intl";
import type { ReactNode, Ref } from "react";

import { Button, EmptyState, Icon, Kbd, Mono, toast } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { AGE_CLASS, ageLevel, shortId, type DecisionDef } from "../data";

/** The small heading of a block (as in "Ma boutique"): a tinted dot, mono capitals, a rule. */
export function SectionLabel({
  children,
  trailing,
  as: Tag = "h3",
}: {
  children: ReactNode;
  trailing?: ReactNode;
  as?: "h2" | "h3";
}) {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
      <Tag className="m-0 font-mono text-[10.5px] font-medium tracking-[0.12em] text-muted uppercase">
        {children}
      </Tag>
      <span className="h-px flex-1 bg-line2" aria-hidden />
      {trailing}
    </div>
  );
}

/** Filter pills with their counts (as in the inbox and Messages). */
export function FilterChips<T extends string>({
  items,
  value,
  onChange,
  label,
  count,
  aria,
  testId,
}: {
  items: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: (v: T) => string;
  count?: (v: T) => number | null | undefined;
  aria: string;
  testId: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={aria}>
      {items.map((f) => {
        const n = count?.(f);
        return (
          <button
            key={f}
            type="button"
            aria-pressed={value === f}
            onClick={() => onChange(f)}
            className={cn(
              "inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
              value === f
                ? "border-text bg-text text-bg"
                : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
            )}
            data-testid={`${testId}-${f}`}
          >
            {label(f)}
            {n != null ? <span className="font-mono text-[10.5px] opacity-70">{n}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** An id: short in mono, the whole id copied by the button. `labelled` says "Identifiant" before
 * it (a header; inside a facts list the row already names it). */
export function CopyId({
  id,
  className,
  labelled = false,
}: {
  id: string;
  className?: string;
  labelled?: boolean;
}) {
  const t = useTranslations("modCommunity.kit");
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {labelled ? <span className="text-[11.5px] text-faint">{t("idLabel")}</span> : null}
      <Mono className="text-[11px] text-muted" title={id}>
        {shortId(id)}
      </Mono>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard?.writeText(id);
            toast.success(t("copied"), { description: id });
          } catch {
            toast.error(t("copyFailed"));
          }
        }}
        aria-label={t("copy")}
        title={t("copy")}
        className="grid size-6 place-items-center rounded-xs border-0 bg-transparent text-faint hover:bg-panel2 hover:text-text"
      >
        <Icon name="copy" size={12} />
      </button>
    </span>
  );
}

/** How long ago, coloured once it waits too long (thresholds in data.ts). */
export function Age({
  since,
  now,
  limits,
  className,
}: {
  since: string | null | undefined;
  now: number;
  limits?: { warn: number; red: number };
  className?: string;
}) {
  const format = useFormatter();
  if (!since) return null;
  const level = limits ? ageLevel(since, now, limits) : "ok";
  return (
    <time
      dateTime={since}
      title={format.dateTime(new Date(since), {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })}
      className={cn("font-mono text-[10.5px] whitespace-nowrap", AGE_CLASS[level], className)}
      data-age={level}
    >
      {format.relativeTime(new Date(since), now)}
    </time>
  );
}

/** A full date for the history lines. */
export function useWhen() {
  const format = useFormatter();
  return (iso: string | null | undefined) =>
    iso
      ? format.dateTime(new Date(iso), {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—";
}

/** The words of the codes this section's calls answer (the rest come from `errors.codes`). */
export const SECTION_ERROR_CODES = [
  "own_content",
  "not_visible",
  "not_restorable",
  "no_open_reports",
  "reason_required",
  "invalid_action",
  "own_proposal",
  "proposal_not_found",
  "already_decided",
  "slug_taken",
  "invalid_slug",
  "slug_needed",
  "community_not_found",
  "user_not_found",
  "already_animateur",
  "animateurs_full",
  "user_not_active",
  "community_archived",
  "animateur_not_found",
] as const;

/** An API error as one sentence: this section's words, else the app's, else a plain failure. */
export function useErrorText() {
  const t = useTranslations("modCommunity.errors");
  const codes = useTranslations("errors.codes");
  return (error: unknown, adminOnly = false): string => {
    if (!(error instanceof ApiError)) return t("failed");
    if (error.status === 403 && error.code === "forbidden")
      return adminOnly ? t("adminOnly") : t("staffOnly");
    if ((SECTION_ERROR_CODES as readonly string[]).includes(error.code))
      return t(error.code as (typeof SECTION_ERROR_CODES)[number], {
        limit: Number(error.details.limit ?? 0),
      });
    if (codes.has(error.code as never)) return codes(error.code as never);
    return t("failed");
  };
}

/** An error in place of a list or a case: one line (403 = "réservé aux administrateurs"). */
export function ErrorLine({
  error,
  adminOnly,
  onRetry,
  testId,
}: {
  error: unknown;
  adminOnly?: boolean;
  onRetry?: () => void;
  testId?: string;
}) {
  const t = useTranslations("modCommunity.kit");
  const text = useErrorText()(error, adminOnly);
  const denied = error instanceof ApiError && error.status === 403;
  return (
    <p
      role={denied ? "note" : "alert"}
      className="m-0 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-4 py-3 text-[13.5px] text-muted"
      data-testid={testId ?? (denied ? "modc-denied" : "modc-error")}
    >
      <Icon
        name={denied ? "padlock" : "alert"}
        size={15}
        className={denied ? "text-muted" : "text-red-text"}
      />
      <span className="min-w-0 flex-1">{text}</span>
      {onRetry && !denied ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          {t("retry")}
        </Button>
      ) : null}
    </p>
  );
}

/** The shortcuts under a list: each key in <Kbd>, then what it does. */
export function ShortcutLegend({ items }: { items: { keys: readonly string[]; label: string }[] }) {
  const t = useTranslations("modCommunity.kit");
  return (
    <div
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line2 px-3.5 py-2.5 text-[11.5px] text-faint max-[900px]:hidden"
      aria-label={t("shortcuts")}
      data-testid="modc-shortcuts"
    >
      {items.map((s) => (
        <span key={s.label} className="inline-flex items-center gap-1">
          {s.keys.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
          <span>{s.label}</span>
        </span>
      ))}
    </div>
  );
}

/** The search inside a loaded list ("/" focuses it). */
export function ListSearch({
  value,
  onChange,
  placeholder,
  ref,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  ref?: Ref<HTMLInputElement>;
}) {
  return (
    <label className="relative block">
      <Icon
        name="search"
        size={15}
        className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
      />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 w-full rounded-tile border border-line-hi bg-input ps-9 pe-10 text-[13.5px] text-text outline-none focus:border-text"
        data-testid="modc-search"
      />
      <Kbd className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2">/</Kbd>
    </label>
  );
}

/**
 * The queue's two panes: the list on the start side, the open case on the other. On a phone,
 * the list, then the case alone (with its back link) once one is open.
 */
export function SplitView({
  list,
  detail,
  open,
  testId,
}: {
  list: ReactNode;
  detail: ReactNode;
  open: boolean;
  testId: string;
}) {
  return (
    <div
      className="grid min-h-[620px] grid-cols-[minmax(290px,370px)_minmax(0,1fr)] items-start gap-4 max-[900px]:grid-cols-1"
      data-testid={testId}
      data-open={open ? "true" : "false"}
    >
      <section
        className={cn(
          "sticky top-4 flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-panel max-[900px]:static max-[900px]:max-h-none",
          open && "max-[900px]:hidden",
        )}
      >
        {list}
      </section>
      <div className={cn("min-w-0", !open && "max-[900px]:hidden")}>{detail}</div>
    </div>
  );
}

/** The case pane with nothing chosen yet. */
export function PickOne({ title, text }: { title: string; text: string }) {
  return (
    <EmptyState
      bordered
      align="center"
      size="lg"
      icon={<Icon name="list" size={20} />}
      title={title}
      text={text}
      className="min-h-[320px]"
    />
  );
}

/** The phone's way back from a case to its list. */
export function BackToList({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="mb-3 hidden items-center gap-1.5 border-0 bg-transparent p-0 text-[13px] font-bold text-text max-[900px]:inline-flex"
      data-testid="modc-back"
    >
      <Icon name="arrowLeft" size={14} className="rtl:rotate-180" />
      {label}
    </button>
  );
}

/** The sticky bar of a case: its decisions, each with its key (shown with <Kbd>). */
export function ActionBar<Id extends string>({
  label,
  defs,
  onPick,
  labelOf,
  empty,
  testId,
}: {
  label: string;
  defs: readonly DecisionDef<Id>[];
  onPick: (id: Id) => void;
  labelOf: (id: Id) => string;
  empty?: string;
  testId: string;
}) {
  return (
    <div
      className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-line-hi bg-panel px-3 py-2.5 shadow-lg max-[640px]:bottom-[76px]"
      data-testid={testId}
    >
      <span className="me-1 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {label}
      </span>
      {defs.length === 0 && empty ? <span className="text-[13px] text-muted">{empty}</span> : null}
      {defs.map((d) => (
        <Button
          key={d.id}
          size="sm"
          variant={d.variant}
          onClick={() => onPick(d.id)}
          data-testid={`${testId}-${d.id}`}
        >
          <Icon name={d.icon} size={13} />
          {labelOf(d.id)}
          <Kbd className="ms-1 border-current py-0 text-current opacity-80">
            {d.key.toUpperCase()}
          </Kbd>
        </Button>
      ))}
    </div>
  );
}

/** A label / value cell of a facts strip (as in "Mes litiges"). */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 border-e border-line2 px-3 py-2 last:border-e-0">
      <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{label}</dt>
      <dd className="m-0 mt-0.5 truncate text-[13px] font-bold">{children}</dd>
    </div>
  );
}
