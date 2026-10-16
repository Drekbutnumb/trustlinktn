"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Chip, Icon, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import { alertItem, type Briefing, type WatcherAlert } from "../api";
import {
  briefingFacts,
  itemHref,
  known,
  QUEUES,
  sectionHref,
  shortId,
  WATCHER_KINDS,
} from "../data";
import type { Slot } from "../hooks";
import { AgeChip, CopyId, ErrorLine, LineText, SectionHead } from "./parts";

const WATCHER = QUEUES.find((q) => q.id === "watcher") ?? { warnH: 12, lateH: 24 };

/**
 * "Veille": the briefing of the platform watcher (written by the external AI when it answers,
 * else by rules) as information with the alerts it cites, then the open alerts. It informs; the
 * moderator decides. Hidden when the API refuses it (403 / 404).
 */
export function WatchCard({
  briefing,
  alerts,
  now,
}: {
  briefing: Slot<Briefing>;
  alerts: Slot<{ items: WatcherAlert[] }>;
  now: number;
}) {
  const t = useTranslations("modOverview");
  const format = useFormatter();
  const hidden =
    briefing.state === "error" && (briefing.error.status === 403 || briefing.error.status === 404);
  if (hidden) return null;
  const b = briefing.state === "ready" ? briefing.data : null;
  const list = alerts.state === "ready" ? alerts.data.items : [];
  const cited = new Set(b?.first_alert_ids ?? []);
  const external = b?.engine === "external";
  return (
    <section aria-labelledby="watch-card" data-testid="watch-card">
      <SectionHead id="watch-card" label={t("watch.k")} color="var(--green)">
        <Link
          href={sectionHref("ai", "watcher")}
          className="text-[12px] font-bold text-text no-underline hover:underline"
        >
          {t("watch.all")} ›
        </Link>
      </SectionHead>
      <div className="mt-3 rounded-xl border border-line bg-panel px-5 py-4">
        {briefing.state === "loading" ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-4/5" />
          </div>
        ) : null}
        {briefing.state === "error" ? <ErrorLine error={briefing.error} /> : null}
        {b ? (
          <div data-testid="briefing">
            <div className="flex flex-wrap items-center gap-1.5">
              <Icon name="sparkles" size={14} className="text-muted" />
              <strong className="text-[13px]">{t("watch.briefing")}</strong>
              <Chip variant="neutral" data-testid="briefing-engine">
                {external ? t("watch.engineAi") : t("watch.engineRules")}
              </Chip>
              <span className="flex-1" />
              <span className="font-mono text-[10.5px] text-faint">
                {format.dateTime(new Date(b.generated_at), { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
            {external ? (
              <p className="m-0 mt-2 text-[13px] leading-normal whitespace-pre-line text-text">
                {b.text}
              </p>
            ) : (
              <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
                {briefingFacts(b.stats).map((f) => (
                  <li key={f.key} className="flex gap-2 text-[13px] leading-snug">
                    <span aria-hidden className="mt-[7px] size-1 shrink-0 rounded-full bg-muted" />
                    <span>
                      {f.key === "alerts"
                        ? t("brief.alerts", {
                            n: f.values.n as number,
                            kinds: kindNames(String(f.values.kinds), t),
                          })
                        : f.key === "waiting" && f.values.h === -1
                          ? t("brief.waitingNoAge", { n: f.values.n as number })
                          : t(`brief.${f.key}`, f.values as never)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {b.first_alert_ids.length ? (
              <div
                className="mt-2.5 flex flex-wrap items-center gap-1.5"
                data-testid="briefing-cited"
              >
                <span className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  {t("watch.cited")}
                </span>
                {b.first_alert_ids.map((id) => {
                  const a = list.find((x) => x.id === id);
                  return (
                    <Link
                      key={id}
                      href={itemHref("ai", id, "watcher")}
                      className="inline-flex items-center gap-1 rounded-xs border border-line-hi bg-panel2 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-text no-underline hover:border-faint"
                    >
                      {a ? kindNames(a.kind, t) : t("watch.alert")} · #{shortId(id)}
                    </Link>
                  );
                })}
              </div>
            ) : null}
            <p className="m-0 mt-2.5 text-[11.5px] leading-snug text-faint">{t("watch.note")}</p>
          </div>
        ) : null}
      </div>

      {alerts.state === "ready" && list.length ? (
        <ul
          className="m-0 mt-2 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0"
          data-testid="watch-alerts"
        >
          {list.slice(0, 4).map((a) => {
            const item = alertItem(a);
            return (
              <li key={a.id} className="flex items-start gap-2.5 px-5 py-3">
                <span
                  aria-hidden
                  className={cn(
                    "mt-[6px] size-[7px] shrink-0 rounded-full",
                    a.severity === "attention" ? "bg-red" : "bg-muted",
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      href={item.href}
                      className="text-[13px] font-bold text-text no-underline hover:underline"
                    >
                      {kindNames(a.kind, t)}
                    </Link>
                    {cited.has(a.id) ? <Chip variant="neutral">{t("watch.citedOne")}</Chip> : null}
                    {a.severity === "attention" ? (
                      <Chip
                        variant="neutral"
                        dot
                        dotClassName="bg-red"
                        className="border-line-hi bg-transparent text-text"
                      >
                        {t("watch.attention")}
                      </Chip>
                    ) : null}
                  </div>
                  {item.sub ? (
                    <p className="m-0 mt-0.5 truncate text-[12px] text-muted">
                      <LineText line={item.sub} />
                    </p>
                  ) : null}
                  <CopyId id={a.id} className="mt-0.5" />
                </div>
                <AgeChip at={a.created_at} now={now} warnH={WATCHER.warnH} lateH={WATCHER.lateH} />
              </li>
            );
          })}
        </ul>
      ) : null}
      {alerts.state === "ready" && list.length === 0 ? (
        <p className="m-0 mt-2 flex items-center gap-1.5 text-[12.5px] font-semibold text-muted">
          <Icon name="check" size={13} /> {t("watch.none")}
        </p>
      ) : null}
    </section>
  );
}

/** Alert kinds in the app's words (a comma-separated list of codes, or one code). */
function kindNames(codes: string, t: ReturnType<typeof useTranslations<"modOverview">>): string {
  return codes
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .map((c) => (known(WATCHER_KINDS, c) ? t(`watcherKinds.${c}`) : c.replace(/_/g, " ")))
    .join(", ");
}
