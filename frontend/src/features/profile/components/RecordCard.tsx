"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Seal } from "@/components/brand";
import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { Record_ } from "../api";
import { WHYS, type Eye } from "../data";
import { delay, dialFill, parcels } from "../rules";
import styles from "./Profile.module.css";

type Rec = {
  account_state?: { status?: string; since?: string | null } | null;
  orders?: {
    placed?: number;
    finished?: number;
    received?: number;
    said_received_median_hours?: number | null;
    returned_or_refused?: number;
    not_picked_up?: number;
    contested?: number;
  } | null;
  reports?: { reviewed?: number; stores?: number; answered?: number } | null;
  how_it_went?: { good?: number; problem?: number } | null;
};

/**
 * "Fiche de fiabilité" (drawing profile-desktop): the facts of her orders, kept by TrustLinkTN.
 * Seen by her, and by a store only inside a confirmed order with her — then watermarked with the
 * store, the order and the time, and logged. Never public.
 */
export function RecordCard({
  record,
  eye,
  isMe,
  watermark,
}: {
  record: Record_;
  eye: Eye;
  isMe: boolean;
  watermark: string | null;
}) {
  const t = useTranslations("profile.record");
  const [why, setWhy] = useState(false);
  const r = record as Rec;
  const o = r.orders ?? {};
  const placed = o.placed ?? 0;
  const finished = o.finished ?? 0;
  const problems = (o.returned_or_refused ?? 0) + (o.not_picked_up ?? 0);
  const reviewed = r.reports?.reviewed ?? 0;
  const d = delay(o.said_received_median_hours);
  const fill = dialFill(o.said_received_median_hours);
  const ok = r.account_state?.status !== "suspended";
  const byMonth = ((o as { by_month?: { month: string; n: number }[] }).by_month ?? []).slice(-7);
  const maxMonth = Math.max(1, ...byMonth.map((m) => m.n));
  return (
    <section
      className={cn(
        styles.record,
        "relative overflow-hidden rounded-xl border border-line-hi bg-panel",
      )}
      aria-label={t("k")}
      data-testid="record"
    >
      {watermark ? (
        <div className={styles.wm} aria-hidden>
          {[8, 34, 60, 86].map((y) => (
            <span key={y} style={{ top: `${y}%` }}>
              {`${watermark} · `.repeat(3)}
            </span>
          ))}
        </div>
      ) : null}
      <div className="relative z-[2] flex items-center gap-3 border-b border-dashed border-line-hi px-4 py-2.5">
        <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.14em] text-(--st-hi) uppercase">
          {t("k")}
        </p>
        <span className="inline-flex items-center gap-1.5 rounded-sm border border-line px-2 py-0.5 font-mono text-[10px] text-muted">
          <Icon name="padlock" size={11} />
          {t("keptBy")}
        </span>
      </div>
      <div className="relative z-[2] grid grid-cols-[1.25fr_1fr_1fr_1fr_1fr] max-[1100px]:grid-cols-2 max-[560px]:grid-cols-1">
        <Cell k={t("state")} className={styles.sealCell}>
          <div className="flex items-center gap-3">
            {ok ? (
              // the round seal of the drawing: kept by TrustLinkTN, facts and not a mark
              <Seal size={84} text={t("sealText")} />
            ) : (
              <span className={cn(styles.seal, styles.sealOff)} aria-hidden>
                <Icon name="alert" size={26} strokeWidth={2.6} />
              </span>
            )}
            <div className="min-w-0">
              <strong className="mt-1 block font-display text-[19px] leading-tight">
                {t(ok ? "stateOk" : "stateLimited")}
              </strong>
              <span className="text-[12px] text-muted">
                {t(reviewed ? "stateReports" : "stateClean", { n: reviewed })}
              </span>
            </div>
          </div>
        </Cell>
        <Cell k={t("orders")}>
          <Big n={placed} unit={t("ordersUnit")} />
          {byMonth.length ? (
            <span className="mt-2 flex h-6 items-end gap-[3px]" aria-hidden>
              {byMonth.map((m, i) => (
                <i
                  key={m.month}
                  className="w-2.5 rounded-[2px]"
                  style={{
                    height: `${Math.max(12, Math.round((m.n / maxMonth) * 100))}%`,
                    background: i === byMonth.length - 1 ? "var(--st)" : "var(--line-hi)",
                  }}
                />
              ))}
            </span>
          ) : null}
          <span className="text-[12px] text-muted">{t("ordersSub", { n: finished })}</span>
        </Cell>
        <Cell k={t("finished")}>
          <Big n={finished} unit={t("finishedUnit")} />
          <span className="mt-2 flex flex-wrap gap-1" aria-hidden>
            {parcels(finished, placed - finished - problems).map((on, i) => (
              <i
                key={i}
                className={cn(
                  "size-3.5 rounded-xs border-[1.5px]",
                  on
                    ? "border-green bg-[color-mix(in_srgb,var(--green)_30%,transparent)]"
                    : "border-dashed border-line-hi",
                )}
              />
            ))}
          </span>
          <span className="mt-1.5 block text-[12px] text-muted">
            {t("finishedSub", { n: problems })}
          </span>
        </Cell>
        <Cell k={t("saidReceived")}>
          <div className="flex items-end gap-2">
            <svg viewBox="0 0 44 26" width="58" height="34" aria-hidden className="shrink-0">
              <path
                d="M4 24a18 18 0 0 1 36 0"
                fill="none"
                stroke="var(--line-hi)"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <path
                d="M4 24a18 18 0 0 1 36 0"
                fill="none"
                stroke="var(--green)"
                strokeWidth="4"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={`${Math.round(fill * 100)} 100`}
              />
            </svg>
            <strong className="font-display text-[26px] leading-none">
              {d ? t(d.unit === "h" ? "hours" : "days", { n: d.n }) : "—"}
            </strong>
          </div>
          <span className="mt-1.5 block text-[12px] text-muted">{t("saidReceivedSub")}</span>
        </Cell>
        <Cell k={t("reports")}>
          <strong className="block font-display text-[26px] leading-none">
            {reviewed ? reviewed : t("none")}
          </strong>
          <span className="mt-2 flex items-center gap-1.5 text-[12px]">
            <i
              className={cn(
                "size-2 rounded-full",
                reviewed ? "border-[1.5px] border-line-hi" : "bg-green",
              )}
            />
            {t("reportsAgainst", { n: reviewed })}
          </span>
          <span className="mt-1.5 block text-[12px] text-muted">{t("reportsSub")}</span>
        </Cell>
      </div>
      <div className="relative z-[2] flex flex-wrap items-center gap-3 border-t border-line2 px-4 py-2.5 text-[12.5px] text-muted">
        <Icon name="eye" size={14} />
        <span className="flex-1">
          {t(eye === "me" ? "noteMe" : isMe ? "noteBorrowed" : "noteStore")}
        </span>
        <button
          type="button"
          aria-expanded={why}
          onClick={() => setWhy((w) => !w)}
          className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-text"
        >
          {t("why")}
        </button>
      </div>
      {why ? (
        <dl className="relative z-[2] m-0 grid gap-2 border-t border-line2 px-4 py-3 text-[12.5px]">
          {WHYS.map((k) => (
            <div key={k}>
              <dt className="inline font-bold">{t(`whys.${k}.k`)} </dt>
              <dd className="m-0 inline text-muted">{t(`whys.${k}.v`)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

function Cell({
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
      className={cn("border-e border-dashed border-line-hi px-4 py-3.5 last:border-e-0", className)}
    >
      <p className="m-0 mb-1.5 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
        {k}
      </p>
      {children}
    </div>
  );
}

function Big({ n, unit }: { n: number; unit: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <strong className="font-display text-[30px] leading-none">{n}</strong>
      <span className="text-[13px] font-bold">{unit}</span>
    </div>
  );
}
