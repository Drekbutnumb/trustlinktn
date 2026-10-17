"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Seal } from "@/components/brand";
import { Icon } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import { WHYS } from "../data";
import { monthBars, outOfTen, rawCounts, replyFill, replySpeed } from "../rules";
import styles from "./Store.module.css";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The strength of each line of the 5…1 spread. */
const SPREAD = ["5", "4", "3", "2", "1"] as const;
const SPREAD_OPACITY = [1, 0.6, 0.38, 0.24, 0.14];

/**
 * "Fiche de faits" (drawing store-desktop `.sp-rec`): a record kept by TrustLinkTN, never by the
 * store — a ticket notched on both sides, the evidence state as a turning seal, then one small
 * instrument per number (orders by month, "comme sur la photo", reply time, buyers' rating).
 * Never the trust score.
 */
export function FactsRecord({ facts }: { facts: Any }) {
  const t = useTranslations("store.facts");
  const tiers = useTranslations("tiers");
  const format = useFormatter();
  const [why, setWhy] = useState(false);
  const orders = obj(facts.orders);
  const pictured = obj(facts.as_pictured);
  const ratings = obj(facts.ratings);
  const spread = obj(ratings.spread);
  const disputes = obj(facts.disputes);
  const state = str(facts.evidence_state);
  const bars = monthBars((orders.by_month as { month: string; n: number }[] | undefined) ?? []);
  const minAnswers = num(pictured.min_answers) || 1;
  const ten = outOfTen(num(pictured.yes), num(pictured.answered), minAnswers);
  // fewer answers than the setting: the two counts ("1 sur 2"), never a score out of ten
  const raw = rawCounts(num(pictured.yes), num(pictured.answered), minAnswers);
  const boxes = raw ? Math.min(raw.answered, 10) : 10;
  const filled = raw ? raw.yes : (ten ?? 0);
  const reply = facts.reply_hours == null ? null : Math.max(1, Math.round(num(facts.reply_hours)));
  const speed = replySpeed(facts.reply_hours as number | null | undefined);
  const avg = num(ratings.average);
  const since = str(facts.since);
  return (
    <section
      className={cn(
        styles.facts,
        "relative overflow-hidden rounded-xl border border-line-hi bg-panel",
      )}
      aria-label={t("k")}
      data-testid="store-facts"
      data-guide="facts-record"
    >
      <span aria-hidden className={cn(styles.notch, styles.notchStart)} />
      <span aria-hidden className={cn(styles.notch, styles.notchEnd)} />
      <div className="flex h-[42px] items-center gap-2.5 border-b-[1.5px] border-dashed border-line-hi bg-input px-[18px]">
        <p className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-(--st-ink) uppercase">
          {t("k")}
        </p>
        <span aria-hidden className="h-px flex-1 bg-linear-to-r from-line to-transparent" />
        <span className="font-mono text-[11px] text-faint">
          {str(facts.record_number) ? `N° ${str(facts.record_number)} · ` : ""}
          {t("upToDate")}
        </span>
        <span className="inline-flex h-5 items-center gap-[5px] rounded-xs border border-line px-[7px] font-mono text-[9.5px] font-semibold tracking-[0.06em] whitespace-nowrap text-faint">
          <Icon name="padlock" size={11} strokeWidth={2.4} />
          {t("keptBy")}
        </span>
      </div>
      <div className={styles.factsGrid}>
        <div className={styles.sealCell}>
          <Seal size={106} text={t("sealText")} className="relative shrink-0" />
          <div className="relative min-w-0 text-text">
            <p className={K}>{t("evidence")}</p>
            <strong className="mt-1.5 block font-display text-[20px] leading-[1.15] font-bold tracking-[-0.01em]">
              {state && tiers.has(`${state}.label` as never)
                ? tiers(`${state}.label` as never)
                : t("noEvidence")}
            </strong>
            <p className={cn(SUB, "mt-1.5")}>
              {t("disputesLine", { n: num(disputes.public) })}
              {num(disputes.public)
                ? `, ${t("disputesAnswered", { n: num(disputes.answered) })}`
                : ""}
            </p>
          </div>
        </div>
        <Cell k={t("orders")}>
          <Value v={num(orders.finished_total)} small={t("finished")} />
          <span className={VIZ} aria-hidden>
            {bars.map((b, i) => (
              <i
                key={b.month}
                className="max-w-4 flex-1 rounded-t-bar rounded-b-[1px]"
                style={{
                  height: `${Math.max(12, Math.round(b.h * 100))}%`,
                  background: i === bars.length - 1 ? "var(--st)" : "var(--line-hi)",
                }}
              />
            ))}
          </span>
          <p className={SUB}>
            {since
              ? t("byMonthSince", {
                  date: format.dateTime(new Date(since), { month: "long", year: "numeric" }),
                })
              : t("byMonth")}
          </p>
        </Cell>
        <Cell k={t("asPictured")}>
          <Value
            v={raw ? raw.yes : (ten ?? "—")}
            small={raw ? t("outOfN", { n: raw.answered }) : ten != null ? t("outOf10") : undefined}
          />
          <span className={cn(VIZ, "gap-1")} aria-hidden>
            {Array.from({ length: boxes }, (_, i) => (
              <i
                key={i}
                className={cn(
                  "h-[17px] w-[13px] rounded-bar border-[1.5px]",
                  (ten != null || raw) && i < filled
                    ? "border-green bg-[color-mix(in_srgb,var(--green)_30%,transparent)]"
                    : "border-dashed border-line-hi",
                )}
              />
            ))}
          </span>
          <p className={SUB}>{t("answered", { n: num(pictured.answered) })}</p>
        </Cell>
        <Cell k={t("reply")}>
          <Value v={reply ? <bdi>{t("replyValue", { h: reply })}</bdi> : "—"} />
          <span className={VIZ} aria-hidden>
            <svg width="74" height="40" viewBox="0 0 84 46" fill="none" strokeLinecap="round">
              <path d="M8 42A34 34 0 0 1 76 42" stroke="var(--line-hi)" strokeWidth="6" />
              <path
                d="M8 42A34 34 0 0 1 76 42"
                stroke="var(--green)"
                strokeWidth="6"
                strokeDasharray={`${(replyFill(facts.reply_hours as number | null) * 106.8).toFixed(1)} 107`}
              />
            </svg>
            {speed ? (
              <span className="ms-[9px] mb-[3px] font-mono text-[10px] text-faint">
                {t(`speed.${speed}`)}
              </span>
            ) : null}
          </span>
          <p className={SUB}>
            {num(facts.delivery_days_median) > 0
              ? t("deliveredIn", { n: Math.round(num(facts.delivery_days_median)) })
              : t("replySub")}
          </p>
        </Cell>
        <Cell k={t("ratings")}>
          <Value
            v={avg ? format.number(avg, { maximumFractionDigits: 1 }) : "—"}
            small={avg ? t("outOf5") : undefined}
          />
          <span className={cn(VIZ, "flex-col items-stretch justify-end gap-[7px]")} aria-hidden>
            <span className="relative inline-flex self-start text-line-hi">
              <Stars />
              <span
                className="absolute start-0 top-0 flex overflow-hidden text-text"
                style={{ width: `${Math.round((avg / 5) * 100)}%` }}
              >
                <Stars />
              </span>
            </span>
            <span className="flex h-1.5 gap-0.5 overflow-hidden rounded-bar">
              {SPREAD.map((k, i) => (
                <span
                  key={k}
                  className="bg-text"
                  style={{ flex: Math.max(num(spread[k]), 0.6), opacity: SPREAD_OPACITY[i] }}
                />
              ))}
            </span>
          </span>
          <p className={SUB}>{t("reviews", { n: num(ratings.count) })}</p>
        </Cell>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 border-t border-line2 bg-input px-[18px] py-[9px] text-[12.5px] text-muted">
        <span className="flex-1">{t("cannotEdit")}</span>
        <button
          type="button"
          aria-expanded={why}
          onClick={() => setWhy((w) => !w)}
          className="border-0 bg-transparent p-0 text-[13px] font-bold text-text"
        >
          {t("why")}
        </button>
      </div>
      {why ? (
        <dl className="m-0 grid grid-cols-3 gap-4 border-t border-dashed border-line-hi px-[18px] pt-3.5 pb-4 text-[12.5px] leading-normal max-[820px]:grid-cols-1">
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

/** The drawing's small type: `.dp-k` label, `.sp-rviz` instrument row, `.sp-rsub` line. */
const K = "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase";
const VIZ = "mt-[11px] flex h-[34px] items-end gap-[3px]";
const SUB = "m-0 mt-[9px] text-[12px] leading-[1.4] text-muted";

function Cell({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col border-s border-dashed border-line-hi px-4 pt-[15px] pb-3.5 hover:bg-input">
      <p className={K}>{k}</p>
      {children}
    </div>
  );
}

function Value({ v, small }: { v: React.ReactNode; small?: string }) {
  return (
    <div className="mt-[7px] font-display text-[27px] leading-none font-bold tracking-[-0.02em] whitespace-nowrap">
      {v}
      {small ? (
        <small className="ms-[5px] text-[13px] font-semibold tracking-normal text-muted">
          {small}
        </small>
      ) : null}
    </div>
  );
}

function Stars() {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <Icon
          key={i}
          name="star"
          size={15}
          fill="currentColor"
          strokeWidth={1}
          className="shrink-0"
        />
      ))}
    </>
  );
}
