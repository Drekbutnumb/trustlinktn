"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { SegmentedSwitch, Skeleton } from "@/components/ui";
import { ImpactHead, ImpactNumbers } from "@/features/info";
import { Link } from "@/i18n";
import { IMPACT_DAY_RANGES, type ImpactDayRange } from "@/lib/impact";
import { ROUTES } from "@/lib/routes";

import { getImpact } from "../api";
import { useResource } from "../hooks";
import { ErrorLine, SectionHead } from "./parts";

export function ImpactPart({ round }: { round: number }) {
  const t = useTranslations("modOverview.impact");
  const [days, setDays] = useState<ImpactDayRange>(90);
  const impact = useResource(getImpact, days, round);

  return (
    <div className="flex flex-col gap-5" data-testid="impact-part">
      <section aria-labelledby="impact-k">
        <SectionHead id="impact-k" label={t("k")}>
          <SegmentedSwitch<string>
            size="sm"
            aria-label={t("daysAria")}
            value={String(days)}
            onValueChange={(v) => setDays(Number(v) as ImpactDayRange)}
            options={IMPACT_DAY_RANGES.map((d) => ({
              value: String(d),
              label: d === 0 ? t("allDays") : t("days", { n: d }),
            }))}
          />
        </SectionHead>
        <p className="m-0 mt-2 text-[13px] leading-[1.55] text-muted">
          {t("sub")}{" "}
          <Link
            href={ROUTES.transparency}
            className="font-bold text-text"
            data-testid="impact-public"
          >
            {t("public")} ›
          </Link>
        </p>
      </section>
      {impact.state === "loading" ? <Skeleton className="h-[320px] w-full rounded-xl" /> : null}
      {impact.state === "error" ? (
        <div className="rounded-xl border border-line bg-panel px-4 py-3.5">
          <ErrorLine error={impact.error} />
        </div>
      ) : null}
      {impact.state === "ready" ? (
        <>
          <ImpactHead impact={impact.data} />
          <ImpactNumbers impact={impact.data} idPrefix="impact" />
        </>
      ) : null}
    </div>
  );
}
