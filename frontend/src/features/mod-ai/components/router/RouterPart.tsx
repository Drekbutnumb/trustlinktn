"use client";

import { useTranslations } from "next-intl";

import { Chip, Skeleton } from "@/components/ui";
import { useFormatter } from "@/i18n";

import { getRouter, type AiRouter } from "../../api";
import {
  ENGINES,
  RISK_CHIP,
  RISKS,
  ROUTER_DAYS,
  ROUTER_DEFAULT_DAYS,
  ROUTER_SETTINGS,
} from "../../data";
import { ErrorLine, FilterChip, Kicker, Panel, Tiles } from "../bits";
import { useAiQuery } from "../useAiQuery";
import { useLoad } from "../useLoad";
import { DailyChart } from "./DailyChart";
import { TasksTable } from "./TasksTable";

/**
 * "IA › Routeur": for each AI task, who answered (the local model, the external AI as teacher, or
 * the rules), how many external calls were saved, and how often the local model agreed with the
 * teacher. Information on how the AI works, never a decision.
 */
export function RouterPart({ round }: { round: number }) {
  const t = useTranslations("modAi.router");
  const format = useFormatter();
  const q = useAiQuery();
  const asked = Number(q.get("days"));
  const days = (ROUTER_DAYS as readonly number[]).includes(asked) ? asked : ROUTER_DEFAULT_DAYS;
  const router = useLoad(`router:${days}`, (s) => getRouter(days, s), round);
  const r: AiRouter | null = router.data;
  const pct = (v: number | null | undefined) =>
    v == null ? "—" : format.number(v, { style: "percent", maximumFractionDigits: 0 });

  return (
    <div className="flex flex-col gap-6" data-testid="ai-router">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("daysAria")}>
          {ROUTER_DAYS.map((d) => (
            <FilterChip
              key={d}
              active={d === days}
              onClick={() => q.set({ days: d === ROUTER_DEFAULT_DAYS ? null : d })}
              testId={`ai-router-days-${d}`}
            >
              {t("days", { n: d })}
            </FilterChip>
          ))}
        </div>
        <span className="flex-1" />
        <span className="text-[12.5px] text-faint">{t("informs")}</span>
      </div>
      {router.error ? <ErrorLine error={router.error} onRetry={router.reload} /> : null}
      {!r ? (
        router.loading ? (
          <Skeleton className="h-[104px] w-full rounded-xl" />
        ) : null
      ) : (
        <>
          <Tiles
            testId="ai-router-tiles"
            items={[
              { k: "calls", label: t("tiles.calls"), value: r.totals.calls },
              {
                k: "local",
                label: t("tiles.local"),
                value: pct(r.totals.local_share),
                sub: t("tiles.localSub", { n: r.totals.engines.local }),
              },
              {
                k: "saved",
                label: t("tiles.saved"),
                value: r.totals.saved_calls,
                sub: t("tiles.savedSub", { n: r.totals.teacher_calls }),
              },
              {
                k: "agreement",
                label: t("tiles.agreement"),
                value: pct(r.totals.agreement),
                sub: t("tiles.agreementSub", { agreed: r.totals.agreed, n: r.totals.compared }),
              },
            ]}
          />
          <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-[26px] max-[1100px]:grid-cols-1">
            <div className="flex min-w-0 flex-col gap-6">
              <section aria-labelledby="ai-daily-title">
                <Kicker
                  id="ai-daily-title"
                  trailing={
                    <span
                      className="flex flex-wrap items-center gap-3"
                      data-testid="ai-engines-legend"
                    >
                      {ENGINES.map((e) => (
                        <span
                          key={e.id}
                          className="inline-flex items-center gap-1.5 text-[11.5px] text-muted"
                        >
                          <span
                            aria-hidden
                            className="size-2 rounded-xs"
                            style={{ background: e.color }}
                          />
                          {t(`engines.${e.id}`)}
                        </span>
                      ))}
                    </span>
                  }
                >
                  {t("daily")}
                </Kicker>
                <Panel className="mt-3">
                  <DailyChart days={r.daily} />
                </Panel>
              </section>
              <section aria-labelledby="ai-tasks-title">
                <Kicker id="ai-tasks-title">{t("tasks", { n: r.tasks.length })}</Kicker>
                <Panel className="mt-3 overflow-x-auto p-0">
                  <TasksTable tasks={r.tasks} />
                </Panel>
              </section>
            </div>
            <aside className="flex flex-col gap-5">
              <section aria-labelledby="ai-settings-title" data-testid="ai-router-settings">
                <Kicker id="ai-settings-title">{t("settingsTitle")}</Kicker>
                <Panel className="mt-3 flex flex-col gap-3">
                  {ROUTER_SETTINGS.map((s) => {
                    const v = r.settings[s.key];
                    return (
                      <div key={s.key} className="flex flex-col gap-0.5">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-[12.5px] font-bold">
                            {t(`settings.${s.key}.k`)}
                          </span>
                          <span className="font-mono text-[13px] font-bold">
                            {s.kind === "share"
                              ? pct(v)
                              : s.kind === "days"
                                ? t("days", { n: v })
                                : s.kind === "times"
                                  ? `× ${format.number(v)}`
                                  : format.number(v)}
                          </span>
                        </span>
                        <span className="text-[12px] leading-snug text-muted">
                          {t(`settings.${s.key}.text`)}
                        </span>
                      </div>
                    );
                  })}
                  <p className="m-0 text-[11.5px] text-faint">{t("settingsNote")}</p>
                </Panel>
              </section>
              <section aria-labelledby="ai-risk-title">
                <Kicker id="ai-risk-title">{t("riskTitle")}</Kicker>
                <Panel className="mt-3 flex flex-col gap-2 text-[12.5px] leading-snug text-muted">
                  {RISKS.map((k) => (
                    <p key={k} className="m-0 flex items-start gap-2">
                      <Chip variant={RISK_CHIP[k]}>{t(`risk.${k}`)}</Chip>
                      <span>{t(`riskText.${k}`)}</span>
                    </p>
                  ))}
                </Panel>
              </section>
              <p className="m-0 text-[12px] text-faint">
                {t("since", {
                  at: format.dateTime(new Date(r.since), { dateStyle: "medium" }),
                })}
              </p>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
