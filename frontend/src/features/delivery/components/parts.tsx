"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Segment } from "@/lib/masked-text";
import { cn } from "@/lib/utils";

import type { CompanyClaims, CompanyStats } from "../api";
import { STAT_CELLS, type StatCell } from "../data";
import { claimCounts, dotOf, tierOf } from "../rules";

export const KICKER = "m-0 font-mono text-[11px] tracking-[0.12em] uppercase";

export function Pill({
  dot,
  children,
  className,
  testId,
}: {
  dot?: string | null;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        "inline-flex min-h-7 max-w-full items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-[13px] leading-[1.35] text-muted",
        className,
      )}
    >
      {dot ? (
        <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: dot }} />
      ) : null}
      <span className="min-w-0">{children}</span>
    </span>
  );
}

export function ClaimsPill({ claims, className }: { claims: CompanyClaims; className?: string }) {
  const t = useTranslations("delivery.claims");
  const tiers = useTranslations("tiers");
  const tier = tierOf(claims);
  const counts = claimCounts(claims);
  return (
    <Pill
      dot={counts.total === 0 ? null : dotOf(tier)}
      className={className}
      testId="delivery-claims-pill"
    >
      <span data-tier={tier}>
        {counts.total === 0
          ? tiers("no_reports.label")
          : t("line", { reviewed: counts.reviewed, review: counts.review + counts.final })}
      </span>
    </Pill>
  );
}

export function useStatText(): (cell: StatCell, stats: CompanyStats) => string {
  const format = useFormatter();
  const t = useTranslations("delivery.stats");
  return (cell, stats) => {
    const value = cell.value(stats);
    if (value === null || value === undefined) return "—";
    if (cell.format === "percent") return format.number(value, { style: "percent" });
    if (cell.format === "days") {
      return t("days", { days: format.number(value, { maximumFractionDigits: 1 }) });
    }
    return format.number(value);
  };
}

const KPI_COLS = {
  2: "grid-cols-2",
  3: "grid-cols-3 max-[560px]:grid-cols-1",
} as const;

export function KpiStrip({
  cols,
  children,
  label,
  testId,
}: {
  cols: keyof typeof KPI_COLS;
  children: ReactNode;
  label?: string;
  testId?: string;
}) {
  return (
    <dl
      aria-label={label}
      data-testid={testId}
      className={cn(
        "m-0 grid gap-px overflow-hidden rounded-xl border border-line2 bg-line2",
        KPI_COLS[cols],
      )}
    >
      {children}
    </dl>
  );
}

export function Kpi({
  label,
  value,
  sub,
  testId,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-1 bg-input px-4 py-3.5"
      data-testid={testId}
    >
      <dt className={cn(KICKER, "text-muted")}>{label}</dt>
      <dd className="m-0 self-end font-display text-[28px] leading-[1.1] font-bold text-text">
        {value}
      </dd>
      {sub ? <dd className="m-0 text-[13px] leading-[1.4] text-muted">{sub}</dd> : null}
    </div>
  );
}

export function StatsGrid({ stats, compact = false }: { stats: CompanyStats; compact?: boolean }) {
  const t = useTranslations("delivery.stats");
  const text = useStatText();
  if (!stats.enough_data) {
    return (
      <p data-testid="delivery-few-data" className="m-0 text-[13px] leading-[1.45] text-muted">
        {compact ? t("fewShort") : t("few")}
      </p>
    );
  }
  const cells = compact ? STAT_CELLS.filter((c) => c.inList) : STAT_CELLS;
  return (
    <KpiStrip cols={compact ? 2 : 3}>
      {cells.map((cell) => (
        <Kpi
          key={cell.key}
          label={t(cell.key)}
          value={text(cell, stats)}
          sub={!compact && cell.sub ? t(cell.sub) : undefined}
        />
      ))}
    </KpiStrip>
  );
}

export function Masked({ segments }: { segments: Segment[] }) {
  const t = useTranslations("delivery.mask");
  return (
    <>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          <span key={i}>{s.text}</span>
        ) : (
          <span
            key={i}
            role="img"
            aria-label={t(s.what)}
            title={t(s.what)}
            className="mx-0.5 inline-block h-[1em] w-[84px] rounded-tag bg-(--mask) align-[-0.15em]"
          />
        ),
      )}
    </>
  );
}

export function Eyebrow({
  as: Tag = "p",
  id,
  children,
  extra,
  line = true,
}: {
  as?: "p" | "h2";
  id?: string;
  children: ReactNode;
  extra?: ReactNode;
  line?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-red" />
      <Tag id={id} className={cn(KICKER, "text-muted")}>
        {children}
      </Tag>
      {line ? <span aria-hidden className="h-px min-w-6 flex-1 bg-line2" /> : null}
      {extra}
    </div>
  );
}

export function Section({
  id,
  label,
  children,
  extra,
}: {
  id: string;
  label: string;
  children: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3.5">
      <Eyebrow as="h2" id={id} extra={extra}>
        {label}
      </Eyebrow>
      {children}
    </section>
  );
}
