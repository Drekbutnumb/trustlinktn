"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import type { PhoneLookup, Tier } from "@/lib/api";
import { signInHref } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import styles from "../verify.module.css";

/**
 * A number's report (private, signed in, watermarked and logged): counts and the evidence state only,
 * never a list, never the reporters. A verified store checking a buyer also gets the buyer report
 * (reviewed claims: count, different stores; finished orders). Signed out: the sign-in gate.
 */
export function PhoneReport({ result }: { result: PhoneLookup | null }) {
  const t = useTranslations("verify.phone");
  const tiers = useTranslations("tiers");

  if (!result) {
    return (
      <section className={cn(styles.block, "mt-6")} data-testid="phone-gate">
        <div className="flex items-start gap-3">
          <Icon name="padlock" size={18} strokeWidth={2.2} className="mt-0.5 text-muted" />
          <div>
            <strong className="text-[15px]">{t("gateTitle")}</strong>
            <p className="mt-1 mb-0 text-[13.5px] leading-[1.55] text-text-soft">{t("gateText")}</p>
            <Link
              href={signInHref(ROUTES.check)}
              className={cn(styles.go, "mt-3 inline-flex no-underline")}
            >
              {t("signIn")}
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const side = result.claims_by_buyers;
  const tier = side.tier as Tier;
  const buyer = result.buyer_report;
  return (
    <section aria-labelledby="phone-title" className="mt-6" data-testid="phone-report">
      <header className={styles.reportHead}>
        <span aria-hidden="true" className={styles.mark}>
          <Icon name="phone" size={18} strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="phone-title" className="m-0 font-mono text-[20px] font-bold">
            {result.display}
          </h2>
          <span className={cn(styles.chip, "mt-1 gap-1.5")}>
            <Icon name="padlock" size={12} strokeWidth={2.4} />
            {t("private")}
          </span>
        </div>
      </header>
      <div className={styles.block}>
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={cn(
              "inline-flex h-8 items-center rounded-sm px-3 text-[13px] font-bold",
              TIER_LOOK[tier].chipClassName,
            )}
          >
            {tiers(`${tier}.label`)}
          </span>
          <span className="text-[13.5px] text-text-soft">
            {t("counts", {
              reviewed: side.reviewed_total,
              under: side.under_review + side.under_final_review,
            })}
          </span>
        </div>
        {buyer ? (
          <div className="mt-3 border-t border-line2 pt-3 text-[13.5px]">
            <strong>{t("buyerK")}</strong>
            <p className="mt-1 mb-0 text-text-soft">
              {buyer.reported
                ? t("buyerReported", { n: buyer.total, stores: buyer.distinct_stores })
                : t("buyerClean")}{" "}
              {t("buyerOrders", {
                n: buyer.orders_delivered_confirmed,
                stores: buyer.stores_delivered,
              })}
            </p>
            <p className="mt-2 mb-0 font-mono text-[11.5px] text-faint">
              {t("watermark", { code: buyer.watermark })}
            </p>
          </div>
        ) : null}
        <p className="mt-3 mb-0 text-[12.5px] leading-[1.5] text-muted">{t("note")}</p>
      </div>
    </section>
  );
}
