"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import type { Segment } from "@/lib/masked-text";
import { tierLook } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import type { CompanyClaims, CompanyStats } from "../api";
import { STAT_CELLS, type StatCell } from "../data";
import { tierOf } from "../rules";

/** The drawing's small label (".dp-k"): mono, spaced capitals. */
export const KICKER = "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] uppercase";

/** The tier of a company's claims as the filled chip of the level map (the evidence state). */
export function TierChip({ claims, className }: { claims: CompanyClaims; className?: string }) {
  const tiers = useTranslations("tiers");
  const tier = tierOf(claims);
  return (
    <span
      data-tier={tier}
      className={cn(
        "inline-flex h-6 items-center rounded-xs px-2 text-[11.5px] font-bold",
        tierLook(tier).chipClassName,
        className,
      )}
    >
      {tiers(`${tier}.label`)}
    </span>
  );
}

/** One value of the stats, written for its kind (a count, a share, days), "—" when unknown. */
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

/**
 * The delivery facts of a company, from orders the buyers confirmed: a grid of six cells, or the
 * "not enough data yet" line while too few orders from too few stores exist (`enough_data`).
 */
export function StatsGrid({ stats, compact = false }: { stats: CompanyStats; compact?: boolean }) {
  const t = useTranslations("delivery.stats");
  const text = useStatText();
  if (!stats.enough_data) {
    return (
      <p
        data-testid="delivery-few-data"
        className="m-0 rounded-md border border-dashed border-line-hi px-3 py-2.5 text-[13px] leading-[1.45] text-muted"
      >
        {compact ? t("fewShort") : t("few")}
      </p>
    );
  }
  const cells = compact
    ? STAT_CELLS.filter((c) => c.key === "deliveredRate" || c.key === "avgDays")
    : STAT_CELLS;
  return (
    <dl
      className={cn(
        "m-0 grid gap-px overflow-hidden rounded-md border border-line2 bg-line2",
        compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3",
      )}
    >
      {cells.map((cell) => (
        <div key={cell.key} className="min-w-0 bg-bg px-3 py-2.5">
          <dt className="truncate text-[12px] text-muted">{t(cell.key)}</dt>
          <dd className="m-0 mt-0.5 font-mono text-[15px] font-bold text-text">
            {text(cell, stats)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Masked public text: plain parts as text, each hidden part a bar nobody sees through. */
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

/** A section of the company's view: its small label, then its body. */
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
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className={cn(KICKER, "text-faint")}>
          {label}
        </h2>
        {extra}
      </div>
      {children}
    </section>
  );
}
