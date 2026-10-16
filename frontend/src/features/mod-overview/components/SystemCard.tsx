"use client";

import { useTranslations } from "next-intl";

import { Icon, Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import type { Stats, WatcherAlert } from "../api";
import { known, SYSTEM_ALERT_KINDS, SYSTEM_JOBS_HREF, SYSTEM_ROWS, WATCHER_KINDS } from "../data";
import type { Slot } from "../hooks";
import { ErrorLine, SectionHead } from "./parts";

/**
 * The background work: the jobs that fail, the evidence the pipeline could not read, the jobs
 * parked or waiting (`GET /admin/stats`, administrators), and the watcher's alerts about them
 * (staff). Everything opens in "Système › Tâches".
 */
export function SystemCard({
  stats,
  alerts,
}: {
  stats: Slot<Stats>;
  alerts: Slot<{ items: WatcherAlert[] }>;
}) {
  const t = useTranslations("modOverview");
  const s = stats.state === "ready" ? stats.data.queues : null;
  const failing = s ? s.jobs_failing + s.evidence_failed : 0;
  const sysAlerts =
    alerts.state === "ready"
      ? alerts.data.items.filter((a) => SYSTEM_ALERT_KINDS.includes(a.kind))
      : [];
  return (
    <section aria-labelledby="system-card" data-testid="system-card">
      <SectionHead
        id="system-card"
        label={t("system.k")}
        count={s ? failing : undefined}
        color={failing ? "var(--red)" : "var(--green)"}
      >
        <Link
          href={SYSTEM_JOBS_HREF}
          className="text-[12px] font-bold text-text no-underline hover:underline"
          data-testid="system-open"
        >
          {t("system.open")} ›
        </Link>
      </SectionHead>
      <div className="mt-3 rounded-xl border border-line bg-panel px-5 py-4">
        {stats.state === "loading" ? <Skeleton className="h-16 w-full" /> : null}
        {stats.state === "error" ? <ErrorLine error={stats.error} /> : null}
        {s ? (
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2.5">
            {SYSTEM_ROWS.map((r) => (
              <div key={r.key} className="min-w-0">
                <dt className="truncate text-[12px] text-muted">{t(`system.${r.key}`)}</dt>
                <dd className="m-0 flex items-center gap-2">
                  <span
                    className={cn(
                      "font-display text-[22px] leading-tight font-bold",
                      s[r.key] ? "text-text" : "text-faint",
                    )}
                    data-testid={`system-${r.key}`}
                  >
                    {s[r.key]}
                  </span>
                  {r.tone === "red" && s[r.key] ? (
                    <span aria-hidden className="size-1.5 rounded-full bg-red" />
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {sysAlerts.length ? (
          <ul className="m-0 mt-2.5 flex list-none flex-col gap-1.5 border-t border-line2 p-0 pt-2.5">
            {sysAlerts.map((a) => (
              <li key={a.id} className="flex items-center gap-2 text-[12.5px]">
                <Icon name="alert" size={13} className="text-muted" />
                <span className="font-semibold">
                  {known(WATCHER_KINDS, a.kind) ? t(`watcherKinds.${a.kind}`) : a.kind}
                </span>
              </li>
            ))}
          </ul>
        ) : stats.state === "error" && alerts.state === "ready" ? (
          <p className="m-0 mt-2 text-[12.5px] text-muted">{t("system.noAlert")}</p>
        ) : null}
      </div>
    </section>
  );
}
