"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { Chip, Icon, Mono, Skeleton, toast } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError, isTier } from "@/lib/api";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import {
  ACCOUNT_STATUSES,
  AGE_TONE_CLASS,
  COMMENT_STATUSES,
  PRODUCT_STATUSES,
  REPORT_STATUSES,
  SHOWN_COMMENT_STATUSES,
  ageHours,
  ageTone,
  isKnownError,
  shortId,
  toneOf,
} from "../data";

/** The small mono uppercase label of every panel (as on "Ma boutique"). */
export const LABEL = "font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase";

/** Ticks now and then so the ages stay true while the page is open. */
export function useNow(ms = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

/** A panel of the case: the section's dot, a mono title, an optional count and an end slot. */
export function Section({
  title,
  count,
  aside,
  children,
  className,
  testId,
}: {
  title: string;
  count?: number | string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section
      className={cn("min-w-0 rounded-xl border border-line bg-panel", className)}
      data-testid={testId}
    >
      <header className="flex min-h-[42px] flex-wrap items-center gap-2.5 border-b border-line2 px-4 py-2">
        <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
        <h3 className={cn("m-0 font-bold", LABEL)}>{title}</h3>
        {count !== undefined ? (
          <span className="font-mono text-[10.5px] text-faint">{count}</span>
        ) : null}
        <span className="flex-1" />
        {aside}
      </header>
      <div className="px-4 py-3.5">{children}</div>
    </section>
  );
}

const KNOWN_STATUS = new Set<string>([
  ...COMMENT_STATUSES,
  ...SHOWN_COMMENT_STATUSES,
  ...PRODUCT_STATUSES,
  ...REPORT_STATUSES,
  ...ACCOUNT_STATUSES,
]);

/** A state in words (a code this build doesn't know reads as itself). */
export function useStatusWord(): (status: string) => string {
  const t = useTranslations("modMarket.status");
  return useCallback((s: string) => (KNOWN_STATUS.has(s) ? t(s as "open") : s), [t]);
}

/** A state as a chip (a comment, a product, a report, an account), its colour from data.ts. */
export function StatusChip({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const word = useStatusWord();
  return (
    <Chip variant={toneOf(status)} size={size} data-status={status}>
      {word(status)}
    </Chip>
  );
}

/** An evidence tier, the same filled chip as everywhere in the app. */
export function TierChip({ tier }: { tier: string | null | undefined }) {
  const tiers = useTranslations("tiers");
  if (!tier || !isTier(tier)) return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-xs px-[7px] py-[3px] text-[10.5px] leading-[1.2] font-bold",
        TIER_LOOK[tier].chipClassName,
      )}
      data-testid="tier-chip"
    >
      {tiers(`${tier}.label` as "resolved.label")}
    </span>
  );
}

/** How long ago, coloured once it waits past the thresholds of data.ts; the date on hover. */
export function Age({ at, now }: { at: string | null | undefined; now: number }) {
  const format = useFormatter();
  const hours = ageHours(at, now);
  if (hours === null || !at) return null;
  const tone = ageTone(hours);
  return (
    <span
      className={cn(
        "font-mono text-[11px] whitespace-nowrap",
        AGE_TONE_CLASS[tone],
        tone !== "calm" && "font-bold",
      )}
      title={format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
      data-age={tone}
    >
      {format.relativeTime(new Date(at), now)}
    </span>
  );
}

/** A full date and time, in mono. */
export function When({ at }: { at: string | null | undefined }) {
  const format = useFormatter();
  if (!at) return <span className="text-faint">—</span>;
  return (
    <Mono className="text-[12px] text-text-soft">
      {format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" })}
    </Mono>
  );
}

/** An id, short in mono, with a copy button (the whole id goes to the clipboard). */
export function CopyId({ id, label }: { id: string; label?: string }) {
  const t = useTranslations("modMarket.copy");
  const copy = () =>
    navigator.clipboard.writeText(id).then(
      () => toast.success(t("done"), { description: id }),
      () => toast.error(t("failed")),
    );
  return (
    <span className="inline-flex items-center gap-1" data-testid="copy-id">
      {label ? <span className={LABEL}>{label}</span> : null}
      <Mono className="text-[11.5px] text-text-soft" title={id}>
        {shortId(id)}
      </Mono>
      <button
        type="button"
        onClick={copy}
        aria-label={t("aria", { id: shortId(id) })}
        className="grid size-6 place-items-center rounded-xs border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
      >
        <Icon name="copy" size={13} />
      </button>
    </span>
  );
}

/** A link of the case (to another page of the app); `external` opens a new tab. */
export function CaseLink({
  href,
  children,
  icon = "arrowRight",
  external,
  testId,
}: {
  href: string;
  children: ReactNode;
  icon?: "arrowRight" | "link" | "user" | "storefront" | "tag";
  external?: boolean;
  testId?: string;
}) {
  const className =
    "inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-transparent px-2.5 text-[12.5px] font-bold text-text no-underline hover:border-line-hi hover:bg-panel2";
  const inner = (
    <>
      <Icon name={icon} size={13} className="text-muted rtl:-scale-x-100" />
      {children}
    </>
  );
  return external ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className={className}
      data-testid={testId}
    >
      {inner}
    </a>
  ) : (
    <Link href={href} className={className} data-testid={testId}>
      {inner}
    </Link>
  );
}

/** Turns an API error into words: this section's codes, else the app's, else a generic line. */
export function useErrorText(): (e: unknown) => string {
  const t = useTranslations("modMarket.errors");
  const codes = useTranslations("errors.codes");
  return useCallback(
    (e: unknown) => {
      if (e instanceof ApiError) {
        if (isKnownError(e.code)) return t(e.code);
        if (codes.has(e.code as never)) return codes(e.code as never);
        if (e.status === 403) return t("denied");
        if (e.status === 0) return t("network");
      }
      return t("generic");
    },
    [t, codes],
  );
}

/** A 403: one line, never a broken page. */
export function isForbidden(e: unknown): boolean {
  return e instanceof ApiError && e.status === 403;
}

export function Denied() {
  const t = useTranslations("modMarket.errors");
  return (
    <p
      className="m-0 rounded-lg border border-line bg-panel px-4 py-3 text-[13.5px] text-muted"
      data-testid="mod-market-denied"
    >
      {t("denied")}
    </p>
  );
}

/** An error line with a retry button. */
export function ErrorLine({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const t = useTranslations("modMarket");
  return (
    <p
      role="alert"
      className="m-0 flex flex-wrap items-center gap-2 rounded-lg border border-acc-line bg-acc-bg px-3 py-2 text-[13px] text-red-text"
    >
      <Icon name="alert" size={14} />
      <span className="min-w-0 flex-1">{text}</span>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="h-7 rounded-md border border-current bg-transparent px-2 text-[12px] font-bold text-red-text"
        >
          {t("retry")}
        </button>
      ) : null}
    </p>
  );
}

export function RowsSkeleton({ n = 6 }: { n?: number }) {
  return (
    <div className="flex flex-col" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex flex-col gap-2 border-b border-line2 px-4 py-3.5">
          <Skeleton className="h-2.5 w-28" />
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-2.5 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function CaseSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden data-testid="case-loading">
      <Skeleton className="h-28 rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
    </div>
  );
}
