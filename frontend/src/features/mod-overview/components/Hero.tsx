"use client";

import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/ui";
import { Link } from "@/i18n";

import { type Briefing, getTimeseries, type MyWork } from "../api";
import {
  ageHours,
  ageLevel,
  ageParts,
  BAND,
  type BandId,
  countText,
  LAST_24H,
  lastWeek,
  oldestWaiting,
  QUEUES,
  totalWaiting,
} from "../data";
import { type QueueSlots, readySummaries, type Slot, useResource } from "../hooks";
import { RedPill, useItemTitle } from "./parts";

export interface HeroWho {
  name: string;
  rank: "admin" | "moderator";
}

export function Hero({
  slots,
  mine,
  briefing,
  now,
  round,
  admin,
  who,
}: {
  slots: QueueSlots;
  mine: Slot<MyWork>;
  briefing: Slot<Briefing>;
  now: number;
  round: number;
  admin: boolean;
  who?: HeroWho;
}) {
  const t = useTranslations("modOverview");
  const tr = useTranslations("staffConsole.rank");
  const queueT = useTranslations("modOverview.queues");
  const titleOf = useItemTitle();
  const ready = readySummaries(slots);
  const loaded = Object.keys(ready).length;
  const pending = Object.values(slots).some((s) => s?.state === "loading");
  const waiting = totalWaiting(ready);
  const oldest = oldestWaiting(ready, QUEUES);
  const busyQueues = QUEUES.filter((q) => q.waitsOn === "staff" && (ready[q.id]?.count ?? 0) > 0);
  const watcher = ready.watcher;
  const attention = watcher?.facts.find((f) => f.key === "attention")?.n ?? 0;
  const myCount =
    mine.state === "ready" ? mine.data.claims.length + mine.data.tickets.length : null;
  const oldAge = oldest ? ageHours(oldest.item.at, now) : 0;
  const oldLate = oldest ? ageLevel(oldAge, oldest.queue) === "late" : false;
  const oldParts = ageParts(oldAge);
  const stats = briefing.state === "ready" ? briefing.data.stats : null;
  const day = stats
    ? LAST_24H.map((x) => ({
        key: x.key,
        n: typeof stats[x.key] === "number" ? (stats[x.key] as number) : 0,
      }))
    : null;
  const quietDay = !!day && day.every((x) => x.n === 0);
  const week = useResource(getTimeseries, 7, round, quietDay && admin);
  const weekRows = week.state === "ready" ? lastWeek(week.data.series) : null;

  const band: Record<BandId, { v: React.ReactNode; sub: React.ReactNode; pill?: string }> = {
    waiting: {
      v: countText(waiting.n, waiting.more),
      sub: t("band.waitingSub", { n: busyQueues.length }),
    },
    oldest: {
      v: oldest ? t(`age.${oldParts.unit}`, { n: oldParts.n }) : "—",
      sub: oldest ? queueT(`${oldest.queue.id}.title`) : t("band.oldestNone"),
      pill: oldLate ? t("band.late") : undefined,
    },
    mine: {
      v: myCount ?? "—",
      sub: t("band.mineSub"),
    },
    alerts: {
      v: watcher ? countText(watcher.count, watcher.more) : "—",
      sub: t("band.alertsSub", { n: attention }),
      pill: attention ? String(attention) : undefined,
    },
  };

  return (
    <div className="flex flex-col gap-4" data-testid="overview-hero">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-[420px]">
          {who ? (
            <p
              className={
                "m-0 mb-1.5 flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-[0.14em] uppercase rtl:tracking-normal " +
                (who.rank === "admin" ? "text-red-text" : "text-muted")
              }
              data-testid="overview-who"
              data-rank={who.rank}
            >
              <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
              {tr(who.rank)}
              <span aria-hidden="true" className="text-faint">·</span>
              <bdi className="font-sans text-[12px] font-bold tracking-normal text-text normal-case">
                {who.name}
              </bdi>
            </p>
          ) : null}
          {loaded === 0 && pending ? (
            <Skeleton className="h-9 w-80 max-w-full" />
          ) : loaded === 0 ? null : (
            <h2
              className="m-0 truncate font-display text-[28px] leading-tight font-bold tracking-[-0.01em]"
              data-testid="overview-headline"
            >
              {waiting.n
                ? t("hero", { n: waiting.n, more: waiting.more ? "yes" : "no" })
                : t("heroNone")}
            </h2>
          )}
        </div>
        {day ? (
          <p
            className="m-0 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted"
            data-testid="overview-24h"
            data-range={quietDay && weekRows ? "7d" : "24h"}
          >
            {quietDay && weekRows ? (
              <>
                <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
                  {t("last7.k")}
                </span>
                {weekRows.map((x) => (
                  <span key={x.key}>
                    <strong className="font-display text-[15px] text-text">{x.n}</strong>{" "}
                    {t(`last7.${x.key}`, { n: x.n })}
                  </span>
                ))}
              </>
            ) : quietDay ? (
              <>
                <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
                  {t("last24.k")}
                </span>
                <span>{t("last24.quiet")}</span>
              </>
            ) : (
              <>
                <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
                  {t("last24.k")}
                </span>
                {day.map((x) => (
                  <span key={x.key}>
                    <strong className="font-display text-[15px] text-text">{x.n}</strong>{" "}
                    {t(`last24.${x.key}`, { n: x.n })}
                  </span>
                ))}
              </>
            )}
          </p>
        ) : null}
      </div>
      {oldest ? (
        <p className="mx-0 -mt-2 mb-0 truncate text-[14px] text-muted">
          {t("heroOldest", {
            queue: queueT(`${oldest.queue.id}.title`),
            age: t(`age.${oldParts.unit}`, { n: oldParts.n }),
          })}{" "}
          <Link href={oldest.item.href} className="font-bold text-text">
            {titleOf(oldest.item)}
          </Link>
        </p>
      ) : null}

      <dl
        className="m-0 grid grid-cols-4 overflow-hidden rounded-xl border border-line2 bg-input max-[760px]:grid-cols-2"
        data-testid="overview-band"
      >
        {BAND.map((k) => (
          <div
            key={k}
            className="border-e border-line2 px-5 py-4 last:border-e-0 max-[760px]:border-b max-[760px]:even:border-e-0"
          >
            <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t(`band.${k}`)}
            </dt>
            <dd className="m-0 mt-1 flex items-center gap-2">
              <span className="font-display text-[26px] font-bold" data-testid={`band-${k}`}>
                {band[k].v}
              </span>
              {band[k].pill ? <RedPill>{band[k].pill}</RedPill> : null}
            </dd>
            <dd className="m-0 mt-0.5 truncate text-[12px] leading-snug text-muted">
              {band[k].sub}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
