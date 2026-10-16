"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { LiveDot } from "@/components/brand";
import { isStaff, ModerationFrame, refreshModCounts } from "@/features/shell";
import { usePathname, useRouter } from "@/i18n";
import { ApiError, useMe } from "@/lib/api";

import { getBriefing, getMyWork, getOpenAlerts, getStats } from "../api";
import { PARTS, type PartId, parsePart, REFRESH_MS, totalWaiting } from "../data";
import {
  readySummaries,
  useNow,
  useQueues,
  useResource,
  useShortcuts,
  type Slot,
} from "../hooks";
import { Hero } from "./Hero";
import { MinePart, MyWorkCard } from "./MyWork";
import { NumbersPart } from "./NumbersPart";
import { QueueBoard } from "./QueueBoard";
import { Since, useHelpKeys } from "./Shortcuts";
import { SystemCard } from "./SystemCard";
import { WatchCard } from "./WatchCard";

/** How many open alerts the side card reads (the tile counts them all). */
const ALERTS_SHOWN = 20;

/**
 * The moderator's home (`/moderation`): what waits in every queue with its oldest item and age,
 * what I hold ("Mon travail"), the platform's numbers and days, the watcher's briefing and alerts,
 * the background work that fails. Parts in `?part=` (Aujourd'hui, Mon travail, Chiffres); it
 * reloads itself every minute while visible, and on R.
 */
/** What a moderator's page shows for the administrators' numbers, without asking the API. */
const ADMIN_ONLY = {
  state: "error",
  error: new ApiError({ status: 403, code: "forbidden", message: "administrators only" }),
} as const;

export function OverviewScreen() {
  const t = useTranslations("modOverview");
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const part = parsePart(params.get("part"));
  const { me } = useMe();
  const staff = isStaff(me?.role);

  const [round, setRound] = useState(0);
  const [refreshedAt, setRefreshedAt] = useState(() => Date.now());
  const refresh = useCallback(() => {
    refreshModCounts();
    setRound((n) => n + 1);
    setRefreshedAt(Date.now());
  }, []);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  const now = useNow(30_000);
  const slots = useQueues(round, staff);
  const mine = useResource(getMyWork, true, round, staff);
  // the platform's numbers are an administrator's: a moderator never asks (it would be a 403)
  const admin = me?.role === "admin";
  const asked = useResource(getStats, true, round, staff && admin);
  const stats: Slot<Awaited<ReturnType<typeof getStats>>> = staff && !admin ? ADMIN_ONLY : asked;
  const briefing = useResource(getBriefing, true, round, staff);
  const alerts = useResource(getOpenAlerts, ALERTS_SHOWN, round, staff);

  const setPart = useCallback(
    (p: string) => {
      const id = parsePart(p);
      router.replace(id === "today" ? pathname : `${pathname}?part=${id}`, { scroll: false });
    },
    [router, pathname],
  );

  useShortcuts((action, e) => {
    if (action === "refresh") {
      e.preventDefault();
      refresh();
    } else if (action === "partToday" || action === "partMine" || action === "partNumbers") {
      e.preventDefault();
      setPart(action === "partToday" ? "today" : action === "partMine" ? "mine" : "numbers");
    }
  });

  const ready = readySummaries(slots);
  const waiting = totalWaiting(ready);
  const myCount = mine.state === "ready" ? mine.data.claims.length + mine.data.tickets.length : 0;
  const counts: Record<PartId, number | undefined> = {
    today: waiting.n || undefined,
    mine: myCount || undefined,
    numbers: undefined,
  };
  const subs = PARTS.map((id) => ({ id, label: t(`parts.${id}`), count: counts[id] }));
  const head = ready.claims_submitted?.head ?? [];
  const mineHref = `${pathname}?part=mine`;
  const helpKeys = useHelpKeys(part);
  const sys = stats.state === "ready" ? stats.data.queues : null;
  // the tabs' numbers, as this page already read them (the same meaning as each section's)
  const tabCounts = {
    claims: ready.claims_submitted?.count,
    tickets: ready.tickets?.count,
    appeals: ready.appeals?.count,
    system: sys ? sys.jobs_failing + sys.evidence_failed : undefined,
  };

  return (
    <ModerationFrame
      section="overview"
      subs={subs}
      sub={part}
      onSub={setPart}
      counts={tabCounts}
      refresh={{ onRefresh: refresh, ownKey: true, testId: "overview-refresh" }}
      help={{
        testId: "overview-shortcuts",
        notes: (
          <p className="m-0 inline-flex items-center gap-2">
            <LiveDot size={8} />
            <Since at={refreshedAt} />
          </p>
        ),
        groups: [{ title: t("shortcuts.k"), keys: helpKeys }],
      }}
    >
      <div className="flex flex-col gap-6" data-testid="mod-overview" data-part={part}>
        {part === "today" ? (
          <>
            <Hero
              slots={slots}
              mine={mine}
              briefing={briefing}
              now={now}
              round={round}
              admin={me?.role === "admin"}
            />
            <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-[26px] max-[1100px]:grid-cols-1">
              <QueueBoard slots={slots} now={now} />
              <aside className="flex flex-col gap-6" data-testid="overview-side">
                <MyWorkCard mine={mine} now={now} allHref={mineHref} />
                <WatchCard briefing={briefing} alerts={alerts} now={now} />
                <SystemCard stats={stats} alerts={alerts} />
              </aside>
            </div>
          </>
        ) : part === "mine" ? (
          <MinePart mine={mine} next={head} now={now} />
        ) : (
          <NumbersPart stats={stats} briefing={briefing} round={round} />
        )}
      </div>
    </ModerationFrame>
  );
}
