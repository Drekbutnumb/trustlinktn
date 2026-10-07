"use client";

import { useFormatter, useTranslations, type DateTimeFormatOptions } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useMe } from "@/lib/api";
import { disputeHref, scanReportHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { initialsOf } from "../adapters";
import {
  followStore,
  getDeadlines,
  getStoreNews,
  getSuggestedStores,
  getToursSeen,
  getWeekStats,
  markTourSeen,
  type Deadlines,
  type StoreCard,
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
  // drawing: the week's items until a day is picked; a second click on that day shows the week again
  const [picked, setPicked] = useState<string | null>(null);
  if (!data) return null;
  const day = (iso: string, opts: DateTimeFormatOptions) =>
    format.dateTime(new Date(`${iso}T12:00:00Z`), opts);
  const items = data.days
    .filter((d) => picked === null || d.date === picked)
    .flatMap((d) => d.items.map((it) => ({ ...it, date: d.date })));
  const when = (date: string, deadline: string) =>
    `${date === data.from ? t("today") : day(date, { weekday: "short" })} ${format.dateTime(
      new Date(deadline),
      { hour: "2-digit", minute: "2-digit" },
    )}`;

  return (
    <SideSection
      raised
      id="side-agenda"
      title={t("title")}
      action={
        <span className="font-mono text-[10.5px] whitespace-nowrap text-faint">
          {t("range", {
            from: day(data.from, { day: "numeric", month: "short" }),
            to: day(data.to, { day: "numeric", month: "short" }),
          })}
        </span>
      }
    >
      <div className="mt-2.5 grid grid-cols-7 gap-1">
        {data.days.map((d, i) => {
          const on = picked === d.date;
          return (
            <button
              key={d.date}
              type="button"
              aria-pressed={on}
              aria-label={t("dayAria", {
                date: day(d.date, { weekday: "long", day: "numeric" }),
                n: d.items.length,
              })}
              onClick={() => setPicked(on ? null : d.date)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-md border border-transparent bg-transparent pt-[7px] pb-1.5 text-text hover:bg-panel2",
                on && "border-line-hi bg-panel2",
              )}
            >
              <span
                className={cn(
                  "font-mono text-[10px] uppercase",
                  i === 0 ? "font-bold text-red-text" : "font-medium text-faint",
                )}
              >
                {day(d.date, { weekday: "narrow" })}
              </span>
              <span className="font-display text-[15px] leading-none font-bold">
                {day(d.date, { day: "numeric" })}
              </span>
              <span aria-hidden="true" className="flex h-1.5 gap-[3px]">
                {d.items.slice(0, 3).map((it, k) => (
                  <span
                    key={k}
                    className={cn("size-1.5 rounded-full", it.mine ? "bg-red" : "bg-line-hi")}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-2.5 border-t border-line2 pt-2">
        {items.length > 0 ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {items.map((it, i) => (
              <li key={i}>
                <Link
                  href={disputeHref(it.claim_id)}
                  className="-mx-1.5 flex min-h-[38px] items-center gap-[9px] rounded-pill px-1.5 py-[3px] text-text no-underline hover:bg-panel2"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-[7px] shrink-0 rounded-full",
                      it.mine ? "bg-red" : "bg-line-hi",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-[13px]">
                      {t(`kind.${it.kind}`, { mine: it.mine ? "yes" : "no" })}
                    </strong>
                    {it.title ? (
                      <span className="block truncate text-[11.5px] text-muted">
                        « {it.title} »
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px] font-semibold whitespace-nowrap",
                      it.mine ? "text-warn-text" : "text-faint",
                    )}
                  >
                    {when(it.date, it.deadline)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 pt-2 pb-1.5 text-[12.5px] text-muted">
            {picked === null ? t("nothingWeek") : t("nothing")}
          </p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-3.5 text-[11px] text-faint">
        <span className="inline-flex items-center gap-[5px]">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-red" />
          {t("mine")}
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-line-hi" />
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
  const inTime =
    week.answers_due > 0
      ? format.number(week.answered_in_time / week.answers_due, { style: "percent" })
      : "—";
  const last = week.days.length - 1;
  return (
    <SideSection id="side-week" title={t("title")}>
      <div className="mt-2.5 grid grid-cols-3 overflow-hidden rounded-strip border border-line bg-input">
        {(
          [
            [String(week.filed), t("filed"), false],
            [inTime, t("inTime"), false],
            [String(week.resolved), t("resolved"), true],
          ] as const
        ).map(([v, k, ok]) => (
          <div key={k} className="border-e border-line2 ps-3 pe-2 pt-[11px] pb-2.5 last:border-e-0">
            <span
              className={cn(
                "block font-display text-[21px] font-bold tracking-[-0.02em]",
                ok && "text-green",
              )}
            >
              {v}
            </span>
            <span className="mt-0.5 block text-[11px] leading-[1.3] text-muted">{k}</span>
          </div>
        ))}
      </div>
      <div role="img" aria-label={t("barsAria")} className="mt-3.5 flex h-[62px] items-end gap-2">
        {week.days.map((d, i) => (
          <span
            key={d.date}
            className="flex h-full flex-1 flex-col items-center justify-end gap-[5px]"
            title={format.dateTime(new Date(`${d.date}T12:00:00Z`), { weekday: "long" })}
          >
            <span className="flex items-end gap-0.5">
              <span
                className="w-[9px] rounded-t-bar bg-line-hi"
                style={{ height: Math.max(2, Math.round((d.filed / top) * 38)) }}
              />
              <span
                className="w-[9px] rounded-t-bar bg-green"
                style={{ height: Math.max(2, Math.round((d.resolved / top) * 38)) }}
              />
            </span>
            <span
              className={cn(
                "font-mono text-[10.5px] uppercase",
                i === last ? "font-bold text-text" : "font-medium text-faint",
              )}
            >
              {format.dateTime(new Date(`${d.date}T12:00:00Z`), { weekday: "narrow" })}
            </span>
          </span>
        ))}
      </div>
      <div className="mt-[7px] flex gap-3.5 text-[11.5px] text-faint">
        <span className="inline-flex items-center gap-[5px]">
          <span aria-hidden="true" className="size-2 rounded-[2px] bg-line-hi" />
          {t("legendFiled")}
        </span>
        <span className="inline-flex items-center gap-[5px]">
          <span aria-hidden="true" className="size-2 rounded-[2px] bg-green" />
          {t("legendResolved")}
        </span>
      </div>
    </SideSection>
  );
}

/** The dot before what moved at a store (drawing `storeNews`: the dispute's edge colours). */
const NEWS_DOT: Record<News["items"][number]["kind"], string> = {
  dispute_new: "var(--amber)",
  dispute_answered: "var(--blue)",
  dispute_resolved: "var(--green)",
  dispute_decided: "var(--blue)",
};

/**
 * "CHEZ LES BOUTIQUES SUIVIES": what moved at the stores the reader follows (HOME-4), and under it
 * verified stores to follow (the opt-in directory; never a ranking, never paid). With nothing
 * followed yet the section is "BOUTIQUES VÉRIFIÉES" with the directory only.
 */
export function StoreNews() {
  const t = useTranslations("home.news");
  const sug = useTranslations("home.side.suggested");
  const format = useFormatter();
  const { isSignedIn } = useMe();
  const news = useLoad<News>(getStoreNews, isSignedIn);
  const stores = useLoad<StoreCard[]>(getSuggestedStores);
  const [followed, setFollowed] = useState<ReadonlySet<string>>(new Set());
  const items = news?.items ?? [];
  const directory = stores ?? [];
  if (items.length === 0 && directory.length === 0) return null;
  const chip =
    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] font-bold no-underline";
  return (
    <SideSection id="side-news" title={items.length ? t("title") : sug("title")}>
      {items.length ? (
        <ul className="m-0 -mx-2 mt-1.5 flex list-none flex-col p-0">
          {items.slice(0, 6).map((n, i) => (
            <li key={i}>
              <Link
                href={disputeHref(n.case_number)}
                className="flex items-center gap-2.5 rounded-tile px-2 py-[7px] text-text no-underline hover:bg-panel2"
              >
                <span
                  className="flex size-[34px] shrink-0 items-center justify-center rounded-md font-display text-[11.5px] font-bold"
                  style={{ background: "var(--avatar-bg)", color: "var(--avatar-text)" }}
                >
                  {initialsOf(n.store.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-[5px] text-[13.5px] font-bold">
                    {n.store.name}
                    {n.store.verified ? (
                      <Icon name="verify" size={13} strokeWidth={2.4} className="text-red-text" />
                    ) : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12px] text-muted">
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ background: NEWS_DOT[n.kind] }}
                    />
                    <span className="truncate">{t(`kind.${n.kind}`)}</span>
                  </span>
                </span>
                <span className="font-mono text-[10.5px] whitespace-nowrap text-faint">
                  {format.dateTime(new Date(n.at), { day: "2-digit", month: "2-digit" })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {directory.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] text-faint" title={sug("note")}>
            {items.length ? sug("more") : sug("follow")}
          </span>
          {directory.slice(0, 6).map((s) => {
            const on = followed.has(s.profile_id);
            return isSignedIn ? (
              <button
                key={s.profile_id}
                type="button"
                aria-pressed={on}
                className={cn(
                  chip,
                  "cursor-pointer bg-transparent",
                  on ? "border-line text-muted" : "border-line-hi text-text",
                )}
                onClick={async () => {
                  setFollowed((prev) => {
                    const copy = new Set(prev);
                    if (on) copy.delete(s.profile_id);
                    else copy.add(s.profile_id);
                    return copy;
                  });
                  await followStore(s.profile_id, !on).catch(() => undefined);
                }}
              >
                {s.display_name}
                <span aria-hidden="true" className="font-mono text-[12px]">
                  {on ? "✓" : "+"}
                </span>
              </button>
            ) : (
              <Link
                key={s.profile_id}
                href={scanReportHref(s.url)}
                className={cn(chip, "border-line-hi text-text")}
              >
                {s.display_name}
              </Link>
            );
          })}
        </div>
      ) : null}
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
