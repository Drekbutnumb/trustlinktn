"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Seal } from "@/components/brand";
import { Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import { WHYS } from "../data";
import { monthBars, outOfTen, replyFill } from "../rules";
import styles from "./Store.module.css";

type Any = Record<string, unknown>;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Any) : {});
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * "Fiche de faits" (drawing store-desktop): a record kept by TrustLinkTN, never by the store — the
 * evidence state as a seal, then one small instrument per number (orders by month, "comme sur la
 * photo", reply time, buyers' rating). Never the trust score.
 */
export function FactsRecord({ facts }: { facts: Any }) {
  const t = useTranslations("store.facts");
  const tiers = useTranslations("tiers");
  const format = useFormatter();
  const [why, setWhy] = useState(false);
  const orders = obj(facts.orders);
  const pictured = obj(facts.as_pictured);
  const ratings = obj(facts.ratings);
  const disputes = obj(facts.disputes);
  const state = str(facts.evidence_state);
  const bars = monthBars((orders.by_month as { month: string; n: number }[] | undefined) ?? []);
  const ten = outOfTen(num(pictured.yes), num(pictured.answered));
  const reply = facts.reply_hours == null ? null : Math.max(1, Math.round(num(facts.reply_hours)));
  const avg = num(ratings.average);
  return (
    <section
      className={cn(
        styles.facts,
        "relative overflow-hidden rounded-xl border border-line-hi bg-panel",
      )}
      aria-label={t("k")}
      data-testid="store-facts"
    >
      <div className="flex items-center gap-3 border-b border-dashed border-line-hi px-4 py-2.5">
        <p className="m-0 flex-1 font-mono text-[10.5px] tracking-[0.14em] text-(--st-hi) uppercase">
          {t("k")}
        </p>
        <span className="font-mono text-[10.5px] text-faint">
          {str(facts.record_number) ? `N° ${str(facts.record_number)} · ` : ""}
          {t("upToDate")}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-sm border border-line px-2 py-0.5 font-mono text-[10px] text-muted">
          <Icon name="padlock" size={11} />
          {t("keptBy")}
        </span>
      </div>
      <div className="grid grid-cols-[1.25fr_1fr_1fr_1fr_1fr] max-[1100px]:grid-cols-2 max-[560px]:grid-cols-1">
        <Cell k={t("evidence")} className={styles.sealCell}>
          <div className="flex items-center gap-3">
            <Seal size={84} text={t("sealText")} />
            <div className="min-w-0">
              <strong className="mt-1 block font-display text-[19px] leading-tight">
                {state && tiers.has(`${state}.label` as never)
                  ? tiers(`${state}.label` as never)
                  : t("noEvidence")}
              </strong>
              <span className="text-[12px] text-muted">
                {t("disputesLine", { n: num(disputes.public) })}
                {num(disputes.public)
                  ? `, ${t("disputesAnswered", { n: num(disputes.answered) })}`
                  : ""}
              </span>
            </div>
          </div>
        </Cell>
        <Cell k={t("orders")}>
          <div className="flex items-baseline gap-1.5">
            <strong className="font-display text-[30px] leading-none">
              {num(orders.finished_total)}
            </strong>
            <span className="text-[13px] font-bold">{t("finished")}</span>
          </div>
          <span className="mt-2 flex h-7 items-end gap-[3px]" aria-hidden>
            {bars.map((b, i) => (
              <i
                key={b.month}
                className="w-2.5 rounded-[2px]"
                style={{
                  height: `${Math.max(12, Math.round(b.h * 100))}%`,
                  background: i === bars.length - 1 ? "var(--st-hi)" : "var(--line-hi)",
                }}
              />
            ))}
          </span>
          <span className="mt-1.5 block text-[12px] text-muted">{t("byMonth")}</span>
        </Cell>
        <Cell k={t("asPictured")}>
          <div className="flex items-baseline gap-1.5">
            <strong className="font-display text-[30px] leading-none">{ten ?? "—"}</strong>
            {ten != null ? <span className="text-[13px] font-bold">{t("outOf10")}</span> : null}
          </div>
          <span className="mt-2 flex gap-[3px]" aria-hidden>
            {Array.from({ length: 10 }, (_, i) => (
              <i
                key={i}
                className={cn(
                  "h-3.5 w-2.5 rounded-[2px] border",
                  ten != null && i < ten
                    ? "border-green bg-[color-mix(in_srgb,var(--green)_35%,transparent)]"
                    : "border-line-hi",
                )}
              />
            ))}
          </span>
          <span className="mt-1.5 block text-[12px] text-muted">
            {t("answered", { n: num(pictured.answered) })}
          </span>
        </Cell>
        <Cell k={t("reply")}>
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
                strokeDasharray={`${Math.round(replyFill(facts.reply_hours as number | null) * 100)} 100`}
              />
            </svg>
            <strong className="font-display text-[26px] leading-none">
              {reply ? `~${reply} h` : "—"}
            </strong>
          </div>
          <span className="mt-1.5 block text-[12px] text-muted">
            {num(facts.delivery_days_median) > 0
              ? t("deliveredIn", { n: Math.round(num(facts.delivery_days_median)) })
              : t("replySub")}
          </span>
        </Cell>
        <Cell k={t("ratings")}>
          <div className="flex items-baseline gap-1.5">
            <strong className="font-display text-[30px] leading-none">
              {avg ? format.number(avg, { maximumFractionDigits: 1 }) : "—"}
            </strong>
            {avg ? <span className="text-[13px] font-bold">{t("outOf5")}</span> : null}
          </div>
          <span className="mt-2 flex gap-0.5 text-warn-text" aria-hidden>
            {[1, 2, 3, 4, 5].map((i) => (
              <Icon
                key={i}
                name="star"
                size={12}
                className={i <= Math.round(avg) ? "" : "opacity-25"}
              />
            ))}
          </span>
          <span className="mt-1.5 block text-[12px] text-muted">
            {t("reviews", { n: num(ratings.count) })}
          </span>
        </Cell>
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line2 px-4 py-2.5 text-[12.5px] text-muted">
        <span className="flex-1">{t("cannotEdit")}</span>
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
        <dl className="m-0 grid gap-2 border-t border-line2 px-4 py-3 text-[12.5px]">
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
