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
  record_number?: string | null;
  as_of?: string | null;
  account_state?: {
    status?: string;
    since?: string | null;
    email_confirmed?: boolean | null;
  } | null;
  orders?: {
    placed?: number;
    confirmed?: number;
    in_progress?: number;
    finished?: number;
    received?: number;
    said_received_median_hours?: number | null;
    returned_or_refused?: number;
    not_picked_up?: number;
    contested?: number;
    by_month?: { month: string; n: number }[];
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
  const [today] = useState(() => new Date().toDateString());
  const r = record as Rec;
  const o = r.orders ?? {};
  const placed = o.placed ?? 0;
  const confirmed = o.confirmed ?? placed;
  const finished = o.finished ?? 0;
  const problems = (o.returned_or_refused ?? 0) + (o.not_picked_up ?? 0);
  const inProgress = o.in_progress ?? Math.max(0, confirmed - finished - problems);
  const reviewed = r.reports?.reviewed ?? 0;
  const d = delay(o.said_received_median_hours);
  const fill = dialFill(o.said_received_median_hours);
  const ok = r.account_state?.status !== "suspended";
  const byMonth = (o.by_month ?? []).slice(-7);
  const maxMonth = Math.max(1, ...byMonth.map((m) => m.n));
  const asOf = r.as_of ? new Date(r.as_of) : null;
  const serial = r.record_number
    ? asOf && asOf.toDateString() !== today
      ? t("serialOn", { n: r.record_number, date: asOf })
      : t("serial", { n: r.record_number })
    : null;
  const stateSub = t(reviewed ? "stateReports" : "stateClean", { n: reviewed });
  return (
    <section
      className={cn(
        styles.record,
        "relative overflow-hidden rounded-xl border border-line-hi bg-panel",
      )}
      aria-label={t("k")}
      data-testid="record"
    >
      <span aria-hidden className={cn(styles.notch, "start-[-9px]")} />
      <span aria-hidden className={cn(styles.notch, "end-[-9px]")} />
      {watermark ? (
        <div className={styles.wm} aria-hidden>
          {[8, 34, 60, 86].map((y) => (
            <span key={y} style={{ top: `${y}%` }}>
              {`${watermark} · `.repeat(3)}
            </span>
          ))}
        </div>
      ) : null}
      <div className="relative z-[2] flex h-[42px] items-center gap-2.5 border-b-[1.5px] border-dashed border-line-hi bg-input px-[18px]">
        <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-(--stx) uppercase">
          {t("k")}
        </p>
        <span
          aria-hidden
          className="h-px flex-1 bg-[linear-gradient(90deg,var(--line),transparent)]"
        />
        {serial ? (
          <span className="font-mono text-[11px] text-faint max-[700px]:hidden">{serial}</span>
        ) : null}
        <span className="inline-flex h-5 items-center gap-[5px] rounded-xs border border-line px-[7px] font-mono text-[9.5px] font-semibold tracking-[0.06em] whitespace-nowrap text-faint">
          <Icon name="padlock" size={11} />
          {t("keptBy")}
        </span>
      </div>
      <div className="relative z-[2] grid grid-cols-[272px_repeat(4,minmax(0,1fr))] max-[1180px]:grid-cols-3 max-[700px]:grid-cols-1">
        <div
          className={cn(
            styles.sealCell,
            "relative flex items-center gap-[13px] overflow-hidden py-3.5 ps-4 pe-3",
          )}
        >
          {ok ? (
            // the round seal of the drawing: kept by TrustLinkTN, facts and not a mark
            <Seal size={106} text={t("sealText")} className="relative" />
          ) : (
            <span className={cn(styles.seal, styles.sealOff)} aria-hidden>
              <Icon name="alert" size={26} strokeWidth={2.6} />
            </span>
          )}
          <div className="relative min-w-0">
            <Key>{t("state")}</Key>
            <strong className="mt-1.5 block font-display text-[20px] leading-[1.15] font-bold tracking-[-0.01em]">
              {t(ok ? "stateOk" : "stateLimited")}
            </strong>
            <span className="mt-1.5 block text-[12px] leading-[1.4] text-muted">
              {r.account_state?.email_confirmed ? `${t("stateEmail")} · ${stateSub}` : stateSub}
            </span>
          </div>
        </div>
        <Cell k={t("orders")} sub={t("ordersSub", { n: placed })}>
          <Big n={confirmed} unit={t("ordersUnit")} />
          <Viz>
            {byMonth.map((m, i) => (
              <i
                key={m.month}
                className="max-w-4 flex-1"
                style={{
                  height: `${Math.max(12, Math.round((m.n / maxMonth) * 100))}%`,
                  borderRadius: "var(--r-bar) var(--r-bar) 1px 1px",
                  background: i === byMonth.length - 1 ? "var(--st)" : "var(--line-hi)",
                }}
              />
            ))}
          </Viz>
        </Cell>
        <Cell
          k={t("finished")}
          sub={`${t("inProgress", { n: inProgress })} · ${t("finishedSub", { n: problems })}`}
        >
          <Big n={finished} unit={t("finishedUnit")} />
          <Viz className="gap-1">
            {parcels(finished, inProgress, 8).map((on, i) => (
              <i
                key={i}
                className={cn(
                  "size-3.5 shrink-0 rounded-[4px] border-[1.5px]",
                  on
                    ? "border-green bg-[color-mix(in_srgb,var(--green)_30%,transparent)]"
                    : "border-dashed border-line-hi",
                )}
              />
            ))}
          </Viz>
        </Cell>
        <Cell k={t("saidReceived")} sub={t("saidReceivedSub")}>
          <strong className={valueCls}>
            {d ? t(d.unit === "h" ? "hours" : "days", { n: d.n }) : "—"}
          </strong>
          <Viz>
            <svg
              viewBox="0 0 84 46"
              width="74"
              height="40"
              fill="none"
              strokeLinecap="round"
              aria-hidden
              className="shrink-0"
            >
              <path d="M8 42A34 34 0 0 1 76 42" stroke="var(--line-hi)" strokeWidth="6" />
              <path
                d="M8 42A34 34 0 0 1 76 42"
                stroke="var(--green)"
                strokeWidth="6"
                pathLength={100}
                strokeDasharray={`${Math.round(fill * 100)} 100`}
              />
            </svg>
            <span className="ms-[9px] mb-[3px] font-mono text-[10px] text-faint">{t("fast")}</span>
          </Viz>
        </Cell>
        <Cell k={t("reports")} sub={t("reportsSub")}>
          <strong className={valueCls}>{reviewed ? reviewed : t("none")}</strong>
          <Viz className="flex-col items-start justify-end gap-1">
            <span className="flex items-center gap-1.5 text-[11.5px] whitespace-nowrap text-muted">
              <i
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  reviewed ? "border-[1.5px] border-line-hi" : "bg-green",
                )}
              />
              {t("reportsAgainst", { n: reviewed })}
            </span>
          </Viz>
        </Cell>
      </div>
      <div className="relative z-[2] flex flex-wrap items-center gap-2.5 border-t border-line2 bg-input px-[18px] py-[9px] text-[12.5px] text-muted">
        <Icon name="eye" size={14} />
        <span className="flex-1">
          {t(eye === "me" ? "noteMe" : isMe ? "noteBorrowed" : "noteStore")}
        </span>
        <button
          type="button"
          aria-expanded={why}
          onClick={() => setWhy((w) => !w)}
          className="inline-flex h-[30px] items-center rounded-sm border border-transparent bg-transparent ps-2.5 pe-1.5 text-[13px] font-bold text-text hover:border-line hover:bg-panel2 motion-safe:transition-colors"
        >
          {t("why")}
        </button>
      </div>
      {why ? (
        <dl className="relative z-[2] m-0 grid grid-cols-3 gap-4 border-t border-dashed border-line-hi px-[18px] pt-3.5 pb-4 text-[12.5px] leading-normal max-[700px]:grid-cols-1">
          {WHYS.map((k) => (
            <div key={k}>
              <dt className="block text-[13px] font-bold text-text">{t(`whys.${k}.k`)}</dt>
              <dd className="m-0 text-muted">{t(`whys.${k}.v`)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

const valueCls =
  "mt-[7px] block font-display text-[27px] leading-none font-bold tracking-[-0.02em] whitespace-nowrap";

function Key({ children }: { children: React.ReactNode }) {
  return (
    <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
      {children}
    </p>
  );
}

function Cell({ k, sub, children }: { k: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="relative flex min-w-0 flex-col border-s border-dashed border-line-hi px-4 pt-[15px] pb-3.5 hover:bg-input motion-safe:transition-colors max-[700px]:border-s-0 max-[700px]:border-t">
      <Key>{k}</Key>
      {children}
      <span className="mt-[9px] block text-[12px] leading-[1.4] text-muted">{sub}</span>
    </div>
  );
}

function Viz({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("mt-[11px] flex h-[34px] items-end gap-[3px]", className)} aria-hidden>
      {children}
    </span>
  );
}

function Big({ n, unit }: { n: number; unit: string }) {
  return (
    <strong className={valueCls}>
      {n}
      <small className="ms-[5px] text-[13px] font-semibold tracking-normal text-muted">
        {unit}
      </small>
    </strong>
  );
}
