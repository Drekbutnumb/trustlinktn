"use client";

import { useLocale, useTranslations } from "next-intl";

import { Chip, Skeleton } from "@/components/ui";
import { FindingPrecision } from "@/features/mod-findings";
import { Link, useFormatter } from "@/i18n";
import { moderationHref } from "@/lib/routes";

import { getBriefing, type AiOverview } from "../../api";
import { mapOf, statOf, type AiPart } from "../../data";
import { ErrorLine, Tiles } from "../bits";
import { useLoad } from "../useLoad";
import { Briefing } from "./Briefing";
import { FastTrackCard, FeedbackCard, GlossaryCard, ModelsRow, ProvidersCard } from "./cards";
import { Predictions24h } from "./Predictions24h";
import { TripwireCard } from "./TripwireCard";

type Go = (part: AiPart, extra?: Record<string, string | null>) => void;

export function OverviewPart({
  overview,
  error,
  round,
  onRetry,
  go,
}: {
  overview: AiOverview | null;
  error: unknown;
  round: number;
  onRetry: () => void;
  go: Go;
}) {
  const t = useTranslations("modAi.overview");
  const format = useFormatter();
  const locale = useLocale();
  const brief = useLoad(`briefing:${locale}`, (s) => getBriefing(locale, s), round);
  const b = brief.data;
  const stats = (b?.stats ?? null) as Record<string, unknown> | null;
  const attention = statOf(stats, "open_attention_alerts");
  const oldest = stats?.oldest_waiting_hours;
  const reports = mapOf(stats, "open_content_reports");
  const reportsTotal = Object.values(reports).reduce((n, v) => n + v, 0);

  return (
    <div className="flex flex-col gap-6" data-testid="ai-overview">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          {b ? (
            <h2 className="m-0 font-display text-[30px] font-bold" data-testid="ai-hero">
              {attention ? t("heroAlerts", { n: attention }) : t("heroCalm")}
            </h2>
          ) : (
            <Skeleton className="h-9 w-80 max-w-full" />
          )}
          <p className="m-0 mt-1 text-[14px] text-muted">{t("heroSub")}</p>
        </div>
        {overview ? (
          <p className="m-0 flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2 text-[12.5px] text-muted">
            <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
              {t("aiState")}
            </span>
            <Chip variant={overview.ai_enabled ? "green" : "warn"} dot>
              {overview.ai_enabled ? t("aiOn") : t("aiOff")}
            </Chip>
            {b ? (
              <span className="font-mono text-[11px]">
                {t("at", {
                  at: format.dateTime(new Date(b.generated_at), {
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                })}
              </span>
            ) : null}
          </p>
        ) : null}
      </div>

      {brief.error ? <ErrorLine error={brief.error} onRetry={brief.reload} /> : null}
      {b ? (
        <Tiles
          testId="ai-tiles"
          items={[
            {
              k: "waiting",
              label: t("tiles.waiting"),
              value: (
                <Link href={moderationHref("claims")} className="text-text no-underline">
                  {statOf(stats, "claims_waiting_review")}
                </Link>
              ),
              sub:
                typeof oldest === "number" ? t("tiles.waitingSub", { h: oldest }) : t("tiles.none"),
            },
            {
              k: "final",
              label: t("tiles.final"),
              value: statOf(stats, "waiting_final_review"),
              sub: t("tiles.finalSub"),
            },
            {
              k: "reports",
              label: t("tiles.reports"),
              value: reportsTotal,
              sub: t("tiles.reportsSub", { n: reports.ai ?? 0 }),
            },
            {
              k: "day",
              label: t("tiles.day"),
              value: statOf(stats, "claims_filed_24h"),
              sub: t("tiles.daySub", {
                fast: statOf(stats, "fast_tracked_24h"),
                posts: statOf(stats, "posts_24h"),
                comments: statOf(stats, "comments_24h"),
              }),
            },
          ]}
        />
      ) : brief.loading ? (
        <Skeleton className="h-[104px] w-full rounded-xl" />
      ) : null}

      {error ? <ErrorLine error={error} onRetry={onRetry} /> : null}

      <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-[26px] max-[1100px]:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-6">
          <Briefing briefing={b} loading={brief.loading} go={go} />
          {overview ? (
            <Predictions24h rows={overview.predictions_24h} go={go} />
          ) : (
            <Skeleton className="h-40 w-full rounded-xl" />
          )}
          {overview ? <FastTrackCard stats={overview.fast_track} /> : null}
          <FindingPrecision />
        </div>
        <aside className="flex flex-col gap-5" data-testid="ai-overview-side">
          {overview ? (
            <>
              <ProvidersCard providers={overview.providers ?? null} go={go} />
              <GlossaryCard glossary={overview.glossary} go={go} />
              <FeedbackCard rows={overview.feedback_7d} />
              <TripwireCard counts={overview.instruction_text} />
            </>
          ) : (
            <Skeleton className="h-64 w-full rounded-xl" />
          )}
        </aside>
      </div>
      {overview ? <ModelsRow models={overview.models} go={go} /> : null}
    </div>
  );
}
