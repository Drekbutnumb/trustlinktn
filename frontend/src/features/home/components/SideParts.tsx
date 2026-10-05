"use client";

import { useFormatter, useTranslations, type DateTimeFormatOptions } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { disputeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { initialsOf } from "../adapters";
import {
  getDeadlines,
  getStoreNews,
  getToursSeen,
  getWeekStats,
  markTourSeen,
  type Deadlines,
  type StoreNews as News,
  type WeekStats as Week,
} from "../api";
import styles from "../home.module.css";
import { SideSection } from "./LitigesSide";

/** Load once on mount (signed-in parts wait for the session). */
function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, enabled = true): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    load(controller.signal).then(setValue, () => undefined);
    return () => controller.abort();
  }, [enabled, load]);
  return value;
}

/** "VOS ÉCHÉANCES": the next seven days, a dot on each day something is due (HOME-2). */
export function Agenda() {
  const t = useTranslations("home.agenda");
  const format = useFormatter();
  const { isSignedIn } = useMe();
  const data = useLoad<Deadlines>(getDeadlines, isSignedIn);
  const [picked, setPicked] = useState<string | null>(null);
  if (!data) return null;
  const day = (iso: string, opts: DateTimeFormatOptions) =>
    format.dateTime(new Date(`${iso}T12:00:00Z`), opts);
  const current =
    data.days.find((d) => d.date === picked) ??
    data.days.find((d) => d.items.length) ??
    data.days[0];

  return (
    <SideSection
      raised
      id="side-agenda"
      title={t("title")}
      action={
        <span className="font-mono text-[11.5px] whitespace-nowrap text-faint">
          {t("range", {
            from: day(data.from, { day: "numeric", month: "short" }),
            to: day(data.to, { day: "numeric", month: "short" }),
          })}
        </span>
      }
    >
      <div className="grid grid-cols-7 gap-1">
        {data.days.map((d) => (
          <button
            key={d.date}
            type="button"
            aria-pressed={current?.date === d.date}
            aria-label={t("dayAria", {
              date: day(d.date, { weekday: "long", day: "numeric" }),
              n: d.items.length,
            })}
            onClick={() => setPicked(d.date)}
            className={cn(
              "flex flex-col items-center gap-0.5 rounded-md border-0 bg-transparent py-1.5 text-text",
              current?.date === d.date && "bg-panel2",
            )}
          >
            <span className="font-mono text-[10.5px] text-faint uppercase">
              {day(d.date, { weekday: "narrow" })}
            </span>
            <span className="font-display text-[16px] font-bold">
              {day(d.date, { day: "numeric" })}
            </span>
            <span className="flex h-1.5 gap-0.5">
              {d.items.slice(0, 3).map((it, i) => (
                <span
                  key={i}
                  className={cn("size-1.5 rounded-full", it.mine ? "bg-red" : "bg-muted")}
                />
              ))}
            </span>
          </button>
        ))}
      </div>
      {current && current.items.length > 0 ? (
        <ul className="m-0 mt-2.5 flex list-none flex-col gap-1.5 p-0">
          {current.items.map((it, i) => (
            <li key={i}>
              <Link
                href={disputeHref(it.claim_id)}
                className="flex items-start gap-2 rounded-md px-1.5 py-1.5 text-text no-underline hover:bg-panel2"
              >
                <span
                  className={cn(
                    "mt-1.5 size-1.5 shrink-0 rounded-full",
                    it.mine ? "bg-red" : "bg-muted",
                  )}
                />
                <span className="min-w-0 flex-1">
                  <strong className="block text-[13.5px]">
                    {t(`kind.${it.kind}`, { mine: it.mine ? "yes" : "no" })}
                  </strong>
                  {it.title ? (
                    <span className="block truncate text-[12.5px] text-muted">« {it.title} »</span>
                  ) : null}
                </span>
                <span className="font-mono text-[11.5px] text-muted">
                  {format.dateTime(new Date(it.deadline), { hour: "2-digit", minute: "2-digit" })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2.5 mb-0 text-[12.5px] text-muted">{t("nothing")}</p>
      )}
      <div className="mt-2 flex gap-3 text-[11.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-red" />
          {t("mine")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-muted" />
          {t("theirs")}
        </span>
      </div>
    </SideSection>
  );
}

/** "CETTE SEMAINE SUR TRUSTLINKTN": filed, answered in time, resolved, and the days (HOME-3). */
export function WeekStats() {
  const t = useTranslations("home.week");
  const format = useFormatter();
  const week = useLoad<Week>(getWeekStats);
  if (!week) return null;
  const top = Math.max(1, ...week.days.map((d) => Math.max(d.filed, d.resolved)));
  return (
    <SideSection id="side-week" title={t("title")}>
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            [String(week.filed), t("filed")],
            [`${week.answered_in_time}/${week.answers_due}`, t("inTime")],
            [String(week.resolved), t("resolved")],
          ] as const
        ).map(([v, k]) => (
          <div key={k} className="flex flex-col">
            <span className="font-display text-[22px] font-bold">{v}</span>
            <span className="text-[12px] text-muted">{k}</span>
          </div>
        ))}
      </div>
      <div role="img" aria-label={t("barsAria")} className="mt-3 flex h-12 items-end gap-1.5">
        {week.days.map((d) => (
          <span
            key={d.date}
            className="flex flex-1 items-end gap-0.5"
            title={format.dateTime(new Date(`${d.date}T12:00:00Z`), { weekday: "long" })}
          >
            <span
              className="flex-1 rounded-t-[2px] bg-line-hi"
              style={{ height: `${(d.filed / top) * 100}%`, minHeight: 2 }}
            />
            <span
              className="flex-1 rounded-t-[2px] bg-green"
              style={{ height: `${(d.resolved / top) * 100}%`, minHeight: 2 }}
            />
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex gap-3 text-[11.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-1 rounded-bar bg-line-hi" />
          {t("legendFiled")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-1 rounded-bar bg-green" />
          {t("legendResolved")}
        </span>
      </div>
    </SideSection>
  );
}

/** "CHEZ LES BOUTIQUES SUIVIES": what moved at the stores the reader follows (HOME-4). */
export function StoreNews() {
  const t = useTranslations("home.news");
  const format = useFormatter();
  const { isSignedIn } = useMe();
  const news = useLoad<News>(getStoreNews, isSignedIn);
  if (!news || news.items.length === 0) return null;
  return (
    <SideSection id="side-news" title={t("title")}>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {news.items.slice(0, 6).map((n, i) => (
          <li key={i}>
            <Link
              href={disputeHref(n.case_number)}
              className="flex items-center gap-2.5 rounded-md px-1 py-1.5 text-text no-underline hover:bg-panel2"
            >
              <span className={cn(styles.mark, "size-8 rounded-sm text-[11px]")}>
                {initialsOf(n.store.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-[13.5px] font-bold">
                  {n.store.name}
                  {n.store.verified ? (
                    <Icon name="verify" size={12} strokeWidth={2.4} className="text-red-text" />
                  ) : null}
                </span>
                <span className="block truncate text-[12.5px] text-muted">
                  {t(`kind.${n.kind}`)}
                </span>
              </span>
              <span className="font-mono text-[11px] text-faint">
                {format.dateTime(new Date(n.at), { day: "2-digit", month: "2-digit" })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </SideSection>
  );
}

const TOUR_KEY = "home";

/** A first visit (HOME-7): the three states in one card, until the reader says "Compris". */
export function FirstVisit() {
  const t = useTranslations("home.tour");
  const { isSignedIn } = useMe();
  const seen = useLoad<string[]>(getToursSeen, isSignedIn);
  const [closed, setClosed] = useState(false);
  if (!seen || seen.includes(TOUR_KEY) || closed) return null;
  return (
    <section
      aria-labelledby="tour-title"
      className="mt-4 rounded-xl border border-line bg-panel px-5 py-4"
      data-testid="first-visit"
    >
      <div className={styles.k}>{t("k")}</div>
      <h2 id="tour-title" className="m-0 mt-1 font-display text-[17px] font-bold">
        {t("title")}
      </h2>
      <p className="mt-1.5 mb-0 text-[13.5px] leading-[1.55] text-text-soft">{t("text")}</p>
      <div className="mt-3">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setClosed(true);
            void markTourSeen(TOUR_KEY).catch(() => undefined);
          }}
        >
          {t("ok")}
        </Button>
      </div>
    </section>
  );
}
