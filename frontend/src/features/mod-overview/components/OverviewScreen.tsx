"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { LiveDot } from "@/components/brand";
import {
  isStaff,
  ModerationFrame,
  refreshModCounts,
  SecureAccessCard,
  useConsole,
} from "@/features/staff-console";
import { usePathname, useRouter } from "@/i18n";
import { ApiError, useMe } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import { getBriefing, getMyWork, getOpenAlerts, getStats, getWorker } from "../api";
import { PARTS, type PartId, parsePart, REFRESH_MS, totalWaiting } from "../data";
import { readySummaries, useNow, useQueues, useResource, useShortcuts, type Slot } from "../hooks";
import { Hero } from "./Hero";
import { ImpactPart } from "./ImpactPart";
import { MinePart, MyWorkCard } from "./MyWork";
import { NumbersPart } from "./NumbersPart";
import { RetryContext } from "./parts";
import { QueueBoard } from "./QueueBoard";
import { Since, useHelpKeys } from "./Shortcuts";
import { SystemCard } from "./SystemCard";
import { WatchCard } from "./WatchCard";
import { WorkerLine } from "./WorkerLine";

const ALERTS_SHOWN = 20;

const PART_OF_ACTION = {
  partToday: "today",
  partMine: "mine",
  partNumbers: "numbers",
  partImpact: "impact",
} as const satisfies Record<string, PartId>;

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
  const console = useConsole();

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
  const admin = me?.role === "admin";
  const asked = useResource(getStats, true, round, staff && admin);
  const stats: Slot<Awaited<ReturnType<typeof getStats>>> = staff && !admin ? ADMIN_ONLY : asked;
  const briefing = useResource(getBriefing, true, round, staff);
  const alerts = useResource(getOpenAlerts, ALERTS_SHOWN, round, staff);
  const worker = useResource(getWorker, true, round, staff);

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
    } else if (action in PART_OF_ACTION) {
      e.preventDefault();
      setPart(PART_OF_ACTION[action as keyof typeof PART_OF_ACTION]);
    }
  });

  const ready = readySummaries(slots);
  const waiting = totalWaiting(ready);
  const myCount = mine.state === "ready" ? mine.data.claims.length + mine.data.tickets.length : 0;
  const counts: Record<PartId, number | undefined> = {
    today: waiting.n || undefined,
    mine: myCount || undefined,
    numbers: undefined,
    impact: undefined,
  };
  const subs = PARTS.map((id) => ({ id, label: t(`parts.${id}`), count: counts[id] }));
  const head = ready.claims_submitted?.head ?? [];
  const mineHref = `${pathname}?part=mine`;
  const helpKeys = useHelpKeys(part);
  const sys = stats.state === "ready" ? stats.data.queues : null;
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
      <RetryContext.Provider value={refresh}>
        <div className="flex flex-col gap-6" data-testid="mod-overview" data-part={part}>
          <WorkerLine worker={worker} />
          {part === "today" ? (
            <>
              {console?.access ? (
                <SecureAccessCard
                  emailCodeOn={console.access.email_code_on}
                  firstSignIn={console.access.first_sign_in}
                  onSetUp={ROUTES.consoleAccess}
                />
              ) : null}
              <Hero
                slots={slots}
                mine={mine}
                briefing={briefing}
                now={now}
                round={round}
                admin={me?.role === "admin"}
                who={console ? { name: console.name, rank: console.rank } : undefined}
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
          ) : part === "impact" ? (
            <ImpactPart round={round} />
          ) : (
            <NumbersPart stats={stats} briefing={briefing} round={round} />
          )}
        </div>
      </RetryContext.Provider>
    </ModerationFrame>
  );
}
