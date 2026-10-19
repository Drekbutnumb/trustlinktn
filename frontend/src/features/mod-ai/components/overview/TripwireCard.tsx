"use client";

import { useTranslations } from "next-intl";

import { KeyValue, KeyValueList } from "@/components/ui";

import type { AiOverview } from "../../api";
import { TRIPWIRE_PLACES } from "../../data";
import { Kicker, Panel } from "../bits";

export function TripwireCard({ counts }: { counts: AiOverview["instruction_text"] | undefined }) {
  const t = useTranslations("modAi.overview.tripwire");
  if (!counts) return null;
  const places = Object.entries(counts.last_30_days_by_where);
  return (
    <section aria-labelledby="ai-trip-title" data-testid="ai-tripwire">
      <Kicker id="ai-trip-title">{t("title")}</Kicker>
      <Panel className="mt-3">
        <p className="m-0 mb-3 text-[12.5px] leading-normal text-muted">{t("rule")}</p>
        <KeyValueList density="compact">
          <KeyValue label={t("total")} value={counts.total} mono />
          <KeyValue label={t("week")} value={counts.last_7_days} mono />
          <KeyValue
            label={t("where")}
            value={
              places.length
                ? places
                    .map(([w, n]) =>
                      (TRIPWIRE_PLACES as readonly string[]).includes(w)
                        ? `${t(`places.${w as (typeof TRIPWIRE_PLACES)[number]}`)} ${n}`
                        : `${w} ${n}`,
                    )
                    .join(" · ")
                : t("none")
            }
          />
        </KeyValueList>
      </Panel>
    </section>
  );
}
