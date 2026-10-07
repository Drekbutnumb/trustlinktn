"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { Icon, Mono, Skeleton, toast, Tooltip } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError, toApiError } from "@/lib/api";
import { moderationHref, postHref, productHref, disputeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { sectionError, shortId, type LinkTarget } from "../data";

/** The small mono uppercase label of every card (as in "Ma boutique"). */
export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase",
        className,
      )}
    >
      {children}
    </p>
  );
}

/** A card of the section: the glass panel of every built page. */
export function Panel({
  label,
  children,
  className,
  actions,
  ...rest
}: {
  label?: ReactNode;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
} & Omit<React.ComponentProps<"section">, "children">) {
  return (
    <section className={cn("rounded-xl border border-line bg-panel p-4", className)} {...rest}>
      {label || actions ? (
        <div className="mb-2 flex items-center gap-2">
          {label ? <Label>{label}</Label> : null}
          <span className="flex-1" />
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/** An id in mono (its first 8 characters) with a copy button that copies all of it. */
export function CopyId({ id, className }: { id: string; className?: string }) {
  const t = useTranslations("modSystem.common");
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <Mono className="text-[11.5px] text-muted" title={id}>
        {shortId(id)}
      </Mono>
      <button
        type="button"
        onClick={async (e) => {
          e.stopPropagation();
          try {
            await navigator.clipboard?.writeText(id);
            toast.success(t("copied"), { description: id });
          } catch {
            toast.error(t("copyFailed"));
          }
        }}
        aria-label={t("copyId")}
        title={t("copyId")}
        className="grid size-6 place-items-center rounded-md border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
      >
        <Icon name="copy" size={13} />
      </button>
    </span>
  );
}

/** "il y a 3 min", with the full date on hover. */
export function Ago({ at, now, className }: { at: string; now?: number; className?: string }) {
  const format = useFormatter();
  const [fallback] = useState(() => Date.now());
  const date = new Date(at);
  return (
    <time
      dateTime={at}
      title={format.dateTime(date, { dateStyle: "medium", timeStyle: "short" })}
      className={cn("font-mono text-[10.5px] whitespace-nowrap text-faint", className)}
    >
      {format.relativeTime(date, now ?? fallback)}
    </time>
  );
}

/** A full date and time in mono (what the API says, to the minute). */
export function When({ at }: { at: string | null | undefined }) {
  const format = useFormatter();
  if (!at) return <span className="text-muted">—</span>;
  return (
    <Mono className="text-[12px]">
      {format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
    </Mono>
  );
}

/** The words of an API error: the app's own when the code has them, else this section's. */
export function useErrorText() {
  const codes = useTranslations("errors.codes");
  const t = useTranslations("modSystem.errors");
  return (e: unknown): string => {
    const err = toApiError(e);
    if (codes.has(err.code as never)) return codes(err.code as never);
    const own = sectionError(err.code);
    return own ? t(own) : t("generic");
  };
}

/** An API error in place: the words, then the code and the API's detail in mono (for staff). */
export function ErrorLine({ error, className }: { error: unknown; className?: string }) {
  const text = useErrorText();
  const err = error instanceof ApiError ? error : toApiError(error);
  return (
    <p
      role="alert"
      className={cn(
        "m-0 flex flex-wrap items-baseline gap-x-2 text-[12.5px] text-red-text",
        className,
      )}
      data-testid="system-error"
    >
      <span>{text(err)}</span>
      <Mono className="text-[11px] text-muted">
        {err.code}
        {err.message && err.message !== err.code ? ` · ${err.message}` : ""}
      </Mono>
    </p>
  );
}

/** The one line a moderator sees on an administrator's part (instead of a broken page). */
export function Denied({ testId = "system-denied" }: { testId?: string }) {
  const t = useTranslations("modSystem.common");
  return (
    <p
      className="m-0 flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-3 text-[13.5px] text-muted"
      data-testid={testId}
    >
      <Icon name="padlock" size={15} className="shrink-0" />
      {t("denied")}
    </p>
  );
}

/** An on / off switch (the drawn one of "Ma boutique › Réglages"). */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  testId,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-10 shrink-0 rounded-full border border-line-hi disabled:opacity-60",
        checked ? "bg-green" : "bg-panel2",
      )}
      data-testid={testId}
    >
      <span
        className={cn(
          "absolute top-[2px] size-[18px] rounded-full bg-text motion-safe:transition-[inset-inline-start] motion-safe:duration-normal",
          checked ? "start-[18px]" : "start-[2px]",
        )}
      />
    </button>
  );
}

/** A filter pill with its count (the filters of every list of the app). */
export function FilterChip({
  active,
  onClick,
  children,
  count,
  tone,
  testId,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number | null;
  tone?: "red" | "warn";
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold whitespace-nowrap",
        active
          ? "border-text bg-text text-bg"
          : "border-line bg-transparent text-text hover:border-line-hi",
      )}
      data-testid={testId}
    >
      {children}
      {count != null ? (
        <span
          className={cn(
            "font-mono text-[11px] font-medium",
            !active && tone === "red" && count > 0
              ? "text-red-text"
              : !active && tone === "warn" && count > 0
                ? "text-warn-text"
                : "opacity-75",
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

/** Rows that stand for a list while it loads. */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2 p-3" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-12 rounded-md" />
      ))}
    </div>
  );
}

/** Where an id opens (another moderator section or a public page). */
export function linkHref(to: LinkTarget, id: string): string {
  switch (to) {
    case "product":
      return productHref(id);
    case "post":
      return postHref(id);
    case "dispute":
      return disputeHref(id);
    default:
      return moderationHref(to, id);
  }
}

/** A link to another page with an id: its kind, the short id, an arrow. */
export function IdLink({ to, id, label }: { to: LinkTarget; id: string; label?: ReactNode }) {
  const t = useTranslations("modSystem.links");
  return (
    <Tooltip content={id}>
      <Link
        href={linkHref(to, id)}
        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-panel2 px-2 text-[12px] font-bold text-text no-underline hover:border-line-hi"
      >
        {label ?? t(to)}
        <Mono className="text-[11px] font-medium text-muted">{shortId(id)}</Mono>
        <Icon name="chevronRight" size={12} className="rtl:rotate-180" />
      </Link>
    </Tooltip>
  );
}
