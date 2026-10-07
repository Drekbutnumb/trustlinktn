"use client";

import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import type { Briefing, MyWork } from "../api";
import {
  AGE_TONE,
  ageHours,
  ageLevel,
  ageParts,
  BAND,
  type BandId,
  countText,
  LAST_24H,
  oldestWaiting,
  QUEUES,
  totalWaiting,
} from "../data";
import { type QueueSlots, readySummaries, type Slot } from "../hooks";
import { useItemTitle } from "./parts";

/**
 * The top of "Aujourd'hui": what waits on staff in one sentence, the oldest thing and its queue,
 * the last 24 hours (from the briefing's numbers), then the four numbers of the band.
 */
export function Hero({
  slots,
  mine,
  briefing,
  now,
}: {
  slots: QueueSlots;
  mine: Slot<MyWork>;
  briefing: Slot<Briefing>;
  now: number;
}) {
  const t = useTranslations("modOverview");
  const queueT = useTranslations("modOverview.queues");
  const titleOf = useItemTitle();
  const ready = readySummaries(slots);
  const loaded = Object.keys(ready).length;
  const waiting = totalWaiting(ready);
  const oldest = oldestWaiting(ready, QUEUES);
  const busyQueues = QUEUES.filter((q) => q.waitsOn === "staff" && (ready[q.id]?.count ?? 0) > 0);
  const watcher = ready.watcher;
  const attention = watcher?.facts.find((f) => f.key === "attention")?.n ?? 0;
  const myCount =
    mine.state === "ready" ? mine.data.claims.length + mine.data.tickets.length : null;
  const oldAge = oldest ? ageHours(oldest.item.at, now) : 0;
  const oldLevel = oldest ? ageLevel(oldAge, oldest.queue) : "fresh";
  const oldParts = ageParts(oldAge);
  const stats = briefing.state === "ready" ? briefing.data.stats : null;

  const band: Record<BandId, { v: React.ReactNode; sub: React.ReactNode; tone?: string }> = {
    waiting: {
      v: countText(waiting.n, waiting.more),
      sub: t("band.waitingSub", { n: busyQueues.length }),
    },
    oldest: {
      v: oldest ? t(`age.${oldParts.unit}`, { n: oldParts.n }) : "—",
      sub: oldest ? queueT(`${oldest.queue.id}.title`) : t("band.oldestNone"),
      tone: AGE_TONE[oldLevel],
    },
    mine: {
      v: myCount ?? "—",
      sub: t("band.mineSub"),
    },
    alerts: {
      v: watcher ? countText(watcher.count, watcher.more) : "—",
      sub: t("band.alertsSub", { n: attention }),
      tone: attention ? "text-red-text" : undefined,
    },
  };

  return (
    <div className="flex flex-col gap-4" data-testid="overview-hero">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1">
          {loaded === 0 ? (
            <Skeleton className="h-9 w-80 max-w-full" />
          ) : (
            <h2 className="m-0 font-display text-[30px] leading-tight font-bold">
              {waiting.n
                ? t("hero", { n: waiting.n, more: waiting.more ? "yes" : "no" })
                : t("heroNone")}
            </h2>
          )}
          {oldest ? (
            <p className="m-0 mt-1 text-[14px] text-muted">
              {t("heroOldest", {
                queue: queueT(`${oldest.queue.id}.title`),
                age: t(`age.${oldParts.unit}`, { n: oldParts.n }),
              })}{" "}
              <Link href={oldest.item.href} className="font-bold text-text">
                {titleOf(oldest.item)}
              </Link>
            </p>
          ) : null}
        </div>
        {stats ? (
          <p
            className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2 text-[12.5px] text-muted"
            data-testid="overview-24h"
          >
            <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
              {t("last24.k")}
            </span>
            {LAST_24H.map((x) => (
              <span key={x.key}>
                <strong className="font-display text-[15px] text-text">
                  {typeof stats[x.key] === "number" ? (stats[x.key] as number) : 0}
                </strong>{" "}
                {t(`last24.${x.key}`, {
                  n: typeof stats[x.key] === "number" ? (stats[x.key] as number) : 0,
                })}
              </span>
            ))}
          </p>
        ) : null}
      </div>

      <dl
        className="m-0 grid grid-cols-4 overflow-hidden rounded-xl border border-line2 bg-input max-[760px]:grid-cols-2"
        data-testid="overview-band"
      >
        {BAND.map((k) => (
          <div
            key={k}
            className="border-e border-line2 px-4 py-3.5 last:border-e-0 max-[760px]:border-b max-[760px]:even:border-e-0"
          >
            <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t(`band.${k}`)}
            </dt>
            <dd
              className={cn("m-0 mt-1 font-display text-[26px] font-bold", band[k].tone)}
              data-testid={`band-${k}`}
            >
              {band[k].v}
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
