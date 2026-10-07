"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { SegmentedSwitch, Skeleton } from "@/components/ui";

import { type Briefing, getTimeseries, type Stats, type Timeseries } from "../api";
import {
  CLAIM_STATUSES,
  DAY_RANGES,
  type DayRange,
  DELIVERY_TYPES,
  DIRECTIONS,
  known,
  LAST_24H,
  LOOKUP_KINDS,
  OUTCOME_CATEGORIES,
  platformName,
  ROLES,
  sectionHref,
  sortedCounts,
  STAT_TILES,
  type StatTile,
  sumOf,
} from "../data";
import { type Slot, useResource } from "../hooks";
import { BarList } from "./BarList";
import { DayChart } from "./DayChart";
import { ErrorLine, SectionHead } from "./parts";

/**
 * "Chiffres": the platform's numbers (`GET /admin/stats`) and its days
 * (`GET /admin/stats/timeseries`), administrators only; every staff member keeps the last 24 hours
 * the briefing gives. Counts only, never people.
 */
export function NumbersPart({
  stats,
  briefing,
  round,
}: {
  stats: Slot<Stats>;
  briefing: Slot<Briefing>;
  round: number;
}) {
  const t = useTranslations("modOverview");
  const [days, setDays] = useState<DayRange>(30);
  const admin = stats.state !== "error" || stats.error.status !== 403;
  const series = useResource(getTimeseries, days, round, admin);
  const b = briefing.state === "ready" ? briefing.data.stats : null;

  return (
    <div className="flex flex-col gap-6" data-testid="numbers-part">
      {b ? (
        <section aria-labelledby="numbers-24h">
          <SectionHead id="numbers-24h" label={t("last24.k")} />
          <dl className="m-0 mt-3 grid grid-cols-4 overflow-hidden rounded-xl border border-line2 bg-input max-[760px]:grid-cols-2">
            {LAST_24H.map((x) => {
              const v = typeof b[x.key] === "number" ? (b[x.key] as number) : 0;
              return (
                <div key={x.key} className="border-e border-line2 px-4 py-3.5 last:border-e-0">
                  <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                    {t(`last24.${x.key}`, { n: v })}
                  </dt>
                  <dd className="m-0 mt-1 font-display text-[26px] font-bold">{v}</dd>
                </div>
              );
            })}
          </dl>
        </section>
      ) : null}

      {stats.state === "error" ? (
        <div
          className="rounded-xl border border-line bg-panel px-4 py-3.5"
          data-testid="numbers-restricted"
        >
          <ErrorLine error={stats.error} />
        </div>
      ) : null}
      {stats.state === "loading" ? <Skeleton className="h-[92px] w-full rounded-xl" /> : null}
      {stats.state === "ready" ? <Platform s={stats.data} /> : null}

      {admin ? (
        <section aria-labelledby="numbers-days" data-testid="numbers-days">
          <SectionHead id="numbers-days" label={t("days.k")}>
            <SegmentedSwitch<string>
              size="sm"
              aria-label={t("days.aria")}
              value={String(days)}
              onValueChange={(v) => setDays(Number(v) as DayRange)}
              options={DAY_RANGES.map((d) => ({ value: String(d), label: t("days.n", { n: d }) }))}
            />
          </SectionHead>
          <div className="mt-3 rounded-xl border border-line bg-panel px-4 py-3.5">
            {series.state === "loading" ? <Skeleton className="h-[240px] w-full" /> : null}
            {series.state === "error" ? <ErrorLine error={series.error} /> : null}
            {series.state === "ready" ? <DayChart series={series.data.series} /> : null}
          </div>
          {series.state === "ready" ? <Totals ts={series.data} /> : null}
        </section>
      ) : null}
    </div>
  );
}

/** The counters: accounts, claims, lookups, sanctions, and the counts behind them. */
function Platform({ s }: { s: Stats }) {
  const t = useTranslations("modOverview");
  const lookups = sumOf(s.lookups_24h);
  const tiles: Record<StatTile, { v: number; sub?: string }> = {
    users: { v: s.users.total, sub: t("stats.usersSub", { n: s.users.new_7d }) },
    newUsers: { v: s.users.new_7d },
    claimsNew: { v: s.claims.new_7d, sub: t("stats.claimsSub", { n: sumOf(s.claims.by_status) }) },
    lookups: { v: lookups },
    sanctions: { v: s.active_sanctions },
    suspended: { v: s.users.suspended },
  };
  const statusRows = CLAIM_STATUSES.map((c) => ({
    key: c,
    label: t(`claimStatus.${c}`),
    n: s.claims.by_status[c] ?? 0,
  })).filter((r) => r.n > 0);
  const otherStatus = sortedCounts(s.claims.by_status)
    .filter(([c]) => !known(CLAIM_STATUSES, c))
    .map(([c, n]) => ({ key: c, label: c, n }));
  return (
    <section
      aria-labelledby="numbers-platform"
      className="flex flex-col gap-3"
      data-testid="numbers-platform"
    >
      <SectionHead id="numbers-platform" label={t("stats.k")} />
      <dl className="m-0 grid grid-cols-6 overflow-hidden rounded-xl border border-line2 bg-input max-[1100px]:grid-cols-3 max-[560px]:grid-cols-2">
        {STAT_TILES.map((k) => (
          <div key={k} className="border-e border-b border-line2 px-4 py-3.5 last:border-e-0">
            <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t(`stats.${k}`)}
            </dt>
            <dd className="m-0 mt-1 font-display text-[26px] font-bold" data-testid={`stat-${k}`}>
              {tiles[k].v}
            </dd>
            {tiles[k].sub ? (
              <dd className="m-0 mt-0.5 text-[12px] text-muted">{tiles[k].sub}</dd>
            ) : null}
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-3 gap-2.5 max-[1100px]:grid-cols-2 max-[700px]:grid-cols-1">
        <BarList
          title={t("stats.byStatus")}
          rows={[...statusRows, ...otherStatus]}
          empty={t("stats.none")}
          testId="bars-status"
        />
        <BarList
          title={t("stats.byRole")}
          rows={sortedCounts(s.users.by_role).map(([c, n]) => ({
            key: c,
            label: known(ROLES, c) ? t(`roles.${c}`) : c,
            n,
          }))}
          color="var(--step-amber)"
          empty={t("stats.none")}
        />
        <BarList
          title={t("stats.lookups24")}
          rows={sortedCounts(s.lookups_24h).map(([c, n]) => ({
            key: c,
            label: known(LOOKUP_KINDS, c) ? t(`lookupKinds.${c}`) : c.replace(/_/g, " "),
            n,
          }))}
          color="var(--step-blue)"
          empty={t("stats.none")}
        />
        <BarList
          title={t("stats.queues")}
          rows={[
            {
              key: "submitted",
              n: s.queues.claims_to_review,
              href: sectionHref("claims", "submitted"),
            },
            {
              key: "evidence_requested",
              n: s.queues.claims_waiting_for_evidence,
              href: sectionHref("claims", "evidence_requested"),
            },
            {
              key: "disputed",
              n: s.queues.claims_disputed,
              href: sectionHref("claims", "disputed"),
            },
            {
              key: "stores",
              n: s.queues.stores_to_review,
              href: sectionHref("stores", "ownership"),
            },
          ].map((r) => ({ ...r, label: t(`stats.queue.${r.key as "submitted"}`) }))}
          color="var(--red)"
          empty={t("stats.none")}
        />
      </div>
    </section>
  );
}

/** The period's claims by type, platform and direction, the outcomes, the first-decision time. */
function Totals({ ts }: { ts: Timeseries }) {
  const t = useTranslations("modOverview");
  const types = useTranslations("claimTypes");
  const closed: Record<string, number> = {};
  for (const d of ts.series)
    for (const [k, n] of Object.entries(d.claims_closed)) closed[k] = (closed[k] ?? 0) + n;
  const avg = ts.totals.avg_hours_to_first_moderation;
  return (
    <div className="mt-2.5 flex flex-col gap-2.5" data-testid="numbers-totals">
      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-line px-3 py-2 text-[12.5px] text-muted">
        <span>
          <strong className="font-display text-[15px] text-text">{ts.totals.claims_filed}</strong>{" "}
          {t("totals.filed", { n: ts.totals.claims_filed, days: ts.days })}
        </span>
        <span>
          <strong className="font-display text-[15px] text-text">
            {avg != null ? t("totals.hours", { h: Math.round(avg * 10) / 10 }) : "—"}
          </strong>{" "}
          {t("totals.firstDecision")}
        </span>
        <span className="font-mono text-[10.5px] text-faint">
          {t("totals.from", { from: ts.from, tz: ts.timezone })}
        </span>
      </p>
      <div className="grid grid-cols-4 gap-2.5 max-[1200px]:grid-cols-2 max-[700px]:grid-cols-1">
        <BarList
          title={t("totals.byType")}
          rows={sortedCounts(ts.totals.by_type).map(([c, n]) => ({
            key: c,
            label:
              c === "unclassified"
                ? t("totals.unclassified")
                : types.has(c as never)
                  ? types(c as never)
                  : known(DELIVERY_TYPES, c)
                    ? t(`deliveryTypes.${c}`)
                    : c.replace(/_/g, " "),
            n,
          }))}
          empty={t("stats.none")}
          testId="bars-type"
        />
        <BarList
          title={t("totals.byPlatform")}
          rows={sortedCounts(ts.totals.by_platform).map(([c, n]) => ({
            key: c,
            label: platformName(c) ?? t("platformUnknown"),
            n,
          }))}
          color="var(--step-blue)"
          empty={t("stats.none")}
        />
        <BarList
          title={t("totals.byDirection")}
          rows={sortedCounts(ts.totals.by_direction).map(([c, n]) => ({
            key: c,
            label: known(DIRECTIONS, c) ? t(`directions.${c}`) : c,
            n,
          }))}
          color="var(--step-amber)"
          empty={t("stats.none")}
        />
        <BarList
          title={t("totals.closed")}
          rows={sortedCounts(closed).map(([c, n]) => ({
            key: c,
            label: known(OUTCOME_CATEGORIES, c) ? t(`categories.${c}`) : c,
            n,
          }))}
          color="var(--green)"
          empty={t("stats.none")}
        />
      </div>
    </div>
  );
}
