"use client";

import { useTranslations } from "next-intl";

import { useFormatter } from "@/i18n";
import { asTier } from "@/lib/api";
import { tierLook } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import type { PublicCarrier } from "../../api";
import { Label } from "../common";
import { useAppLabel } from "../lists/parts";

/** The facts everyone sees about a delivery company: its state, the claims, the deliveries. */
export function CarrierFacts({ facts }: { facts: PublicCarrier | null }) {
  const t = useTranslations("modSystem.carriers");
  const tiers = useTranslations("tiers");
  const format = useFormatter();
  const outcomeLabel = useAppLabel("outcomes");
  if (!facts)
    return (
      <section className="flex flex-col gap-1.5" data-testid="carrier-facts">
        <Label>{t("factsK")}</Label>
        <p className="m-0 text-[12.5px] text-muted">{t("noFacts")}</p>
      </section>
    );
  const tier = asTier(facts.claims.tier);
  const s = facts.stats;
  const cells: [string, string][] = [
    [t("stats.orders"), String(s.orders)],
    [t("stats.delivered"), String(s.delivered)],
    [t("stats.refused"), String(s.refused)],
    [t("stats.returned"), String(s.returned)],
    [
      t("stats.delivered_rate"),
      s.delivered_rate == null ? "—" : format.number(s.delivered_rate, { style: "percent" }),
    ],
    [
      t("stats.avg_days"),
      s.avg_days_to_deliver == null
        ? "—"
        : format.number(s.avg_days_to_deliver, { maximumFractionDigits: 1 }),
    ],
  ];
  return (
    <section className="flex flex-col gap-2" data-testid="carrier-facts">
      <div className="flex flex-wrap items-center gap-2">
        <Label>{t("factsK")}</Label>
        <span
          className={cn(
            "inline-flex h-6 items-center rounded-xs px-2 text-[11.5px] font-bold",
            tierLook(tier).chipClassName,
          )}
        >
          {tiers(`${tier}.label`)}
        </span>
        {!s.enough_data ? <span className="text-[12px] text-muted">{t("fewData")}</span> : null}
      </div>
      <dl className="m-0 grid grid-cols-3 overflow-hidden rounded-md border border-line2 text-[12.5px]">
        {cells.map(([k, v]) => (
          <div
            key={k}
            className="min-w-0 border-e border-b border-line2 px-3 py-2 [&:nth-child(3n)]:border-e-0 [&:nth-last-child(-n+3)]:border-b-0"
          >
            <dt className="truncate text-[11.5px] text-muted">{k}</dt>
            <dd className="m-0 mt-0.5 font-mono font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-[12.5px] text-muted">
        {t("claimsLine", {
          review: facts.claims.under_review,
          final: facts.claims.under_final_review ?? 0,
          reviewed: facts.claims.reviewed_total,
        })}
      </p>
      {Object.keys(facts.claims.by_outcome).length ? (
        <p className="m-0 flex flex-wrap gap-1.5 text-[12px]">
          {Object.entries(facts.claims.by_outcome).map(([code, n]) => (
            <span key={code} className="rounded-xs border border-line px-2 py-0.5">
              {outcomeLabel(code) ?? code} · <span className="font-mono font-bold">{n}</span>
            </span>
          ))}
        </p>
      ) : null}
    </section>
  );
}
