"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import type { Tier } from "@/lib/api";
import { isolate } from "@/lib/bidi";
import { formatDinars } from "@/lib/money";
import { dashboardHref, disputeHref, storeOrderHref } from "@/lib/routes";
import { tierLook } from "@/lib/tiers";
import { cn } from "@/lib/utils";

import {
  confirmOrder,
  declineOutOfStock,
  getGlance,
  getReputation,
  getToday,
  getWatch,
  restoreTasks,
  snoozeTask,
  wentWell,
  type Glance,
  type Reputation,
  type Task,
  type Today,
  type Watch,
  getBench,
} from "../api";
import { GROUP_COLOR, GROUPS, QUEUE_KEYS, TASK_LOOK, TILES, UNDO_MS, WATCH_MINI } from "../data";
import { doneKey, isTyping, moveCursor, readDone, type DoneRow } from "../tools";
import { StoreGate } from "./StoreGate";

/** What a task's first action gives in "Fait aujourd'hui" (each with its words). */
type Result = "confirmed" | "declined" | "wentWell";

/** An action waiting for its "Annuler" time before it is sent. */
interface Pending {
  key: string;
  timer: number;
  work: () => Promise<unknown>;
}

/**
 * "Ma boutique › Aujourd'hui" (drawing dashboard-desktop, tab today; build map DSH-1): the four
 * tiles, then the queue of the day on a time ruler (before tonight, before tomorrow night, when you
 * can), each task with what it is about and where it is done. A task without a hard deadline can
 * wait until tomorrow ("Rappeler demain"; "Les remettre" brings them back). A task done here goes
 * to "Fait aujourd'hui", with "Annuler" for a few seconds before it is sent. J / K move along the
 * queue, Enter runs the task's first action. On the side: the last 7 days, the stores followed,
 * what the public sees.
 */
export function TodayScreen() {
  return (
    <StoreGate>
      <TodayTab />
    </StoreGate>
  );
}

function TodayTab() {
  const t = useTranslations("dashboard.today");
  const td = useTranslations("dashboard.today.later");
  const locale = useLocale();
  const format = useFormatter();
  const [today, setToday] = useState<Today | null>(null);
  const [glance, setGlance] = useState<Glance | null>(null);
  // the reply tile also says the category's median ("médiane du Marché", drawn), when known
  const [median, setMedian] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  // "Fait aujourd'hui": this device's list of the day, and the actions still in their undo time
  const [done, setDone] = useState<DoneRow[]>([]);
  const [waiting, setWaiting] = useState<Set<string>>(() => new Set());
  const pending = useRef<Map<string, Pending>>(new Map());
  const [cursor, setCursor] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const c = new AbortController();
    getToday(c.signal).then(setToday, () => undefined);
    getGlance(c.signal).then(setGlance, () => undefined);
    getBench(c.signal).then(
      (b) => setMedian(b.rows.find((r) => r.key === "reply_time")?.median ?? null),
      () => undefined,
    );
    return () => c.abort();
  }, [round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);

  // the list of the day, read back once (per-device convenience: never a fact)
  useEffect(() => {
    let rows: DoneRow[] = [];
    try {
      rows = readDone(window.localStorage.getItem(doneKey(new Date())));
    } catch {
      rows = [];
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device
    setDone(rows);
  }, []);
  const keep = useCallback((update: (rows: DoneRow[]) => DoneRow[]) => {
    setDone((rows) => {
      const next = update(rows);
      try {
        window.localStorage.setItem(doneKey(new Date()), JSON.stringify(next));
      } catch {
        // private window or blocked storage: the list lives on this page only
      }
      return next;
    });
  }, []);

  // leaving the page sends what still waits for its "Annuler" time
  useEffect(() => {
    const map = pending.current;
    return () => {
      for (const p of map.values()) {
        window.clearTimeout(p.timer);
        void p.work().catch(() => undefined);
      }
      map.clear();
    };
  }, []);

  /** A task's action: shown done at once, sent after the "Annuler" time. */
  const perform = useCallback(
    (task: Task, result: Result, work: () => Promise<unknown>) => {
      if (pending.current.has(task.key)) return;
      setNote(null);
      const row: DoneRow = {
        key: task.key,
        title: t(`kinds.${task.kind}.title`, valuesOf(task, locale)),
        result: t(`later.results.${result}`),
        at: new Date().toISOString(),
      };
      const timer = window.setTimeout(async () => {
        pending.current.delete(task.key);
        try {
          await work();
        } catch {
          setNote(td("failed"));
          keep((rows) => rows.filter((r) => r.key !== task.key));
        }
        setWaiting((w) => {
          const next = new Set(w);
          next.delete(task.key);
          return next;
        });
        reload();
      }, UNDO_MS);
      pending.current.set(task.key, { key: task.key, timer, work });
      setWaiting((w) => new Set(w).add(task.key));
      keep((rows) => [...rows.filter((r) => r.key !== task.key), row]);
    },
    [keep, locale, reload, t, td],
  );
  const undo = (key: string) => {
    const p = pending.current.get(key);
    if (!p) return;
    window.clearTimeout(p.timer);
    pending.current.delete(key);
    setWaiting((w) => {
      const next = new Set(w);
      next.delete(key);
      return next;
    });
    keep((rows) => rows.filter((r) => r.key !== key));
  };

  const snooze = (task: Task) => {
    setNote(null);
    void snoozeTask(task.key).then(reload, () => setNote(td("failed")));
  };
  const putBack = () => void restoreTasks().then(reload, () => setNote(td("failed")));

  const groups = useMemo(
    () =>
      (today?.groups ?? [])
        .map((g) => ({ ...g, tasks: g.tasks.filter((x) => !waiting.has(x.key)) }))
        .filter((g) => g.tasks.length),
    [today, waiting],
  );
  // the queue in its order on screen (the keys walk it)
  const flat = useMemo(
    () => GROUPS.flatMap((k) => groups.find((g) => g.key === k)?.tasks ?? []),
    [groups],
  );
  const count = flat.length;
  const current = cursor === null ? null : Math.min(cursor, Math.max(0, count - 1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || count === 0) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === QUEUE_KEYS.next || key === QUEUE_KEYS.prev) {
        e.preventDefault();
        const way = key === QUEUE_KEYS.next ? "next" : "prev";
        const at = moveCursor(current, count, way);
        setCursor(at);
        document.getElementById(`task-${flat[at]?.key}`)?.scrollIntoView({ block: "nearest" });
      } else if (key === QUEUE_KEYS.run && current !== null) {
        const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
        if (tag === "button" || tag === "a") return;
        // Enter takes the task's first button in hand (its focus ring shows what it does); a
        // second Enter presses it. A key never confirms an order by itself.
        const task = flat[current];
        const first = task
          ? document
              .getElementById(`task-${task.key}`)
              ?.querySelector<HTMLElement>("button, a[href]")
          : null;
        if (first) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [count, current, flat]);

  const first = glance?.most_urgent as Task | null | undefined;
  const dt = t("dt");
  const delta = (glance?.orders_today ?? 0) - (glance?.orders_yesterday ?? 0);
  const tiles: { k: (typeof TILES)[number]; v: string; sub: string }[] = glance
    ? [
        {
          k: "orders_today",
          v: String(glance.orders_today),
          sub:
            delta > 0
              ? t("tileSub.more", { n: delta })
              : delta < 0
                ? t("tileSub.less", { n: -delta })
                : t("tileSub.same"),
        },
        { k: "to_ship", v: String(glance.to_ship), sub: t("tileSub.toShip") },
        {
          k: "cash",
          v: `${formatDinars(glance.cash_waiting, locale)} ${dt}`,
          sub: t("tileSub.cash", { n: glance.cash_parcels }),
        },
        {
          k: "reply",
          v: glance.reply_hours != null ? t("hours", { h: Math.round(glance.reply_hours) }) : "—",
          sub:
            glance.reply_hours == null
              ? t("tileSub.replyNone")
              : median != null
                ? t("tileSub.replyMedian", { h: Math.max(1, Math.round(median / 60)) })
                : t("tileSub.reply"),
        },
      ]
    : [];
  const snoozed = today?.snoozed ?? 0;
  return (
    <DashboardFrame tab="today">
      <div className="flex flex-col gap-6" data-testid="today">
        {glance ? (
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="m-0 font-display text-[30px] font-bold" data-testid="today-hero">
                {count ? t("hero", { n: count }) : t("empty.title")}
              </h2>
              {first ? (
                <p className="m-0 mt-1 text-[14px] text-muted">
                  {t("first", {
                    what: t(`kinds.${first.kind}.title`, valuesOf(first, locale)),
                  })}
                </p>
              ) : null}
            </div>
            <p
              className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2 text-[12.5px] text-muted"
              data-testid="today-since"
            >
              <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">
                {t("since", {
                  at: format.dateTime(new Date(glance.since.at), {
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                })}
              </span>
              {(["orders", "questions", "reviews", "delivered"] as const).map((k) => (
                <span key={k}>
                  <strong className="font-display text-[15px] text-text">{glance.since[k]}</strong>{" "}
                  {t(`sinceWhat.${k}`, { n: glance.since[k] })}
                </span>
              ))}
            </p>
          </div>
        ) : null}

        <dl
          className="m-0 grid grid-cols-4 overflow-hidden rounded-xl border border-line2 bg-input max-[760px]:grid-cols-2"
          data-guide="today"
        >
          {tiles.map((x) => (
            <div key={x.k} className="border-e border-line2 px-4 py-3.5 last:border-e-0">
              <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t(`tiles.${x.k}`)}
              </dt>
              <dd
                className="m-0 mt-1 font-display text-[26px] font-bold"
                data-testid={`tile-${x.k}`}
              >
                {x.v}
              </dd>
              <dd className="m-0 mt-0.5 text-[12px] leading-snug text-muted">{x.sub}</dd>
            </div>
          ))}
        </dl>

        <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-[26px] max-[1100px]:grid-cols-1">
          <section aria-labelledby="queue-title">
            <div className="flex items-center gap-2.5">
              <span aria-hidden className="size-[7px] rounded-full bg-(--tint)" />
              <h2
                id="queue-title"
                className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase"
              >
                {t("queue", { n: count })}
              </h2>
              <span className="h-px flex-1 bg-line2" aria-hidden />
              <span className="font-mono text-[10.5px] text-faint" aria-hidden>
                {td("keys")}
              </span>
            </div>
            {today && count === 0 ? (
              <div className="mt-3.5 rounded-xl border border-line bg-panel px-5 py-10 text-center">
                <p className="m-0 font-display text-[22px] font-bold">{t("empty.title")}</p>
                <p className="m-0 mt-1 text-[13.5px] text-muted">{t("empty.text")}</p>
              </div>
            ) : null}
            {GROUPS.map((key) => {
              const g = groups.find((x) => x.key === key);
              if (!g) return null;
              return (
                <div
                  key={key}
                  className="mt-4 grid grid-cols-[130px_minmax(0,1fr)] gap-x-[18px] max-[700px]:grid-cols-1"
                  data-testid={`today-group-${key}`}
                >
                  <div
                    className="relative pe-3.5 pt-0.5 text-end max-[700px]:pe-0 max-[700px]:text-start"
                    style={{ "--rc": GROUP_COLOR[key] } as React.CSSProperties}
                  >
                    {/* the ruler: a dotted line, a dot at each group */}
                    <span
                      aria-hidden
                      className="absolute end-0 top-1 bottom-[-18px] border-e border-dashed border-line-hi max-[700px]:hidden"
                    />
                    <span
                      aria-hidden
                      className="absolute -end-[3.5px] top-1 size-[7px] rounded-full bg-(--rc) max-[700px]:hidden"
                    />
                    <p
                      className="m-0 font-mono text-[10.5px] font-bold tracking-[0.12em] uppercase"
                      style={{ color: GROUP_COLOR[key] }}
                    >
                      {t(`groups.${key}`)}
                    </p>
                    <p className="m-0 mt-0.5 font-mono text-[10.5px] text-faint">
                      {key === "tomorrow"
                        ? format.dateTime(new Date(Date.parse(today?.now ?? "") + 86_400_000), {
                            weekday: "short",
                            day: "2-digit",
                            month: "2-digit",
                          })
                        : t(`groupWhen.${key}`)}
                    </p>
                  </div>
                  <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
                    {g.tasks.map((task) => (
                      <TaskRow
                        key={task.key}
                        task={task}
                        current={current !== null && flat[current]?.key === task.key}
                        onAct={perform}
                        onSnooze={snooze}
                      />
                    ))}
                  </ul>
                </div>
              );
            })}
            {snoozed > 0 ? (
              <p
                className="m-0 ms-[148px] mt-3 flex flex-wrap items-center gap-2 text-[12.5px] text-muted max-[700px]:ms-0"
                data-testid="today-snoozed"
              >
                <Icon name="clock" size={13} />
                {td("snoozed", { n: snoozed })}
                <button
                  type="button"
                  onClick={putBack}
                  className="border-0 bg-transparent p-0 font-bold text-text underline-offset-[3px] hover:underline"
                  data-testid="today-restore"
                >
                  {td("restore")}
                </button>
              </p>
            ) : null}
            {note ? (
              <p role="alert" className="m-0 mt-3 text-[12.5px] text-red-text">
                {note}
              </p>
            ) : null}
            {done.length ? (
              <section className="mt-[22px]" data-testid="today-done">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden className="size-[7px] rounded-full bg-(--tint)" />
                  <h2 className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                    {td("doneK", { n: done.length })}
                  </h2>
                  <span className="h-px flex-1 bg-line2" aria-hidden />
                </div>
                <ul className="m-0 mt-1.5 list-none p-0">
                  {[...done].reverse().map((d) => (
                    <li
                      key={d.key}
                      className="flex items-center gap-2.5 border-b border-line2 px-1 py-2 text-[13px]"
                      data-testid="today-done-row"
                    >
                      <span className="inline-block -rotate-3 rounded-xs border-2 border-current px-1.5 font-mono text-[10px] font-bold tracking-[0.08em] text-green uppercase">
                        {td("stamp")}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-muted">{d.title}</span>
                      <strong className="whitespace-nowrap">{d.result}</strong>
                      {waiting.has(d.key) ? (
                        <button
                          type="button"
                          onClick={() => undo(d.key)}
                          className="border-0 bg-transparent p-0 text-[12.5px] font-bold text-text underline-offset-[3px] hover:underline"
                          data-testid="today-undo"
                        >
                          {td("undo")}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </section>
          <aside className="flex flex-col gap-5" data-testid="today-side">
            {glance ? <Week glance={glance} /> : null}
            <WatchMini />
            <PublicState />
          </aside>
        </div>
      </div>
    </DashboardFrame>
  );
}

/** "7 derniers jours": orders per day, today last, and the week against the one before. */
function Week({ glance }: { glance: Glance }) {
  const t = useTranslations("dashboard.today");
  const format = useFormatter();
  const most = Math.max(1, ...glance.week.map((d) => d.orders));
  const diff = glance.week_total - glance.week_before;
  return (
    <section data-testid="today-week">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="size-[7px] rounded-full bg-(--tint)" />
        <h3 className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
          {t("week.k")}
        </h3>
      </div>
      <ol
        className="m-0 mt-3 flex h-[70px] list-none items-end gap-1.5 p-0"
        aria-label={t("week.k")}
      >
        {glance.week.map((d, i) => (
          <li key={d.day} className="flex flex-1 flex-col items-center gap-1">
            <span
              className={
                i === glance.week.length - 1
                  ? "w-full rounded-sm bg-red"
                  : "w-full rounded-sm bg-line-hi"
              }
              style={{ height: `${Math.max(4, Math.round((d.orders / most) * 52))}px` }}
              title={String(d.orders)}
            />
            <span className="font-mono text-[10px] text-muted">
              {format.dateTime(new Date(`${d.day}T12:00:00`), { weekday: "narrow" })}
            </span>
          </li>
        ))}
      </ol>
      <p className="m-0 mt-2 text-[13px] leading-snug text-muted">
        {t("week.total", { n: glance.week_total })}{" "}
        {diff > 0
          ? t("week.more", { n: diff })
          : diff < 0
            ? t("week.less", { n: -diff })
            : t("week.same")}
      </p>
      <Link
        href={dashboardHref("analysis")}
        className="mt-0.5 inline-flex h-[30px] items-center text-[13px] font-semibold text-muted hover:text-text"
      >
        {t("side.analysis")} ›
      </Link>
    </section>
  );
}

/** "Chez les boutiques suivies" (drawn on the side): the watch's latest events, with Veille. */
function WatchMini() {
  const t = useTranslations("dashboard.today.side");
  const tm = useTranslations("dashboard.market");
  const format = useFormatter();
  const locale = useLocale();
  const [w, setW] = useState<Watch | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    const c = new AbortController();
    getWatch(c.signal).then(setW, () => undefined);
    return () => c.abort();
  }, []);
  if (!w) return null;
  const events = w.events.slice(0, WATCH_MINI);
  return (
    <section aria-labelledby="side-watch" data-testid="today-watch">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="size-[7px] rounded-full bg-(--tint)" />
        <h3
          id="side-watch"
          className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase"
        >
          {t("watchK")}
        </h3>
        <span className="h-px flex-1 bg-line2" aria-hidden />
      </div>
      {events.length === 0 ? (
        <p className="m-0 mt-2 text-[12.5px] text-muted">
          {w.stores.length ? tm("watchNone") : t("watchNoStore")}
        </p>
      ) : (
        <ul className="m-0 list-none p-0">
          {events.map((e, i) => (
            <li
              key={`${e.product.id}-${e.at}-${i}`}
              className="flex gap-2.5 border-b border-line2 py-[9px]"
            >
              <span
                aria-hidden
                className="grid size-[26px] shrink-0 place-items-center rounded-full bg-avatar font-mono text-[10px] font-bold text-avatar-text"
              >
                {e.store.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] leading-[1.4]">
                  <strong>
                    <bdi>{e.store.name}</bdi>
                  </strong>{" "}
                  {tm(`event.${e.kind}`, {
                    product: isolate(e.product.name, locale),
                    from: e.from != null ? formatDinars(e.from, locale) : "",
                    to: e.to != null ? formatDinars(e.to, locale) : "",
                  })}
                </span>
                <span className="font-mono text-[10.5px] text-faint">
                  {format.relativeTime(new Date(e.at), now)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={`${dashboardHref("market")}?sub=watch`}
        className="mt-1 inline-flex h-[30px] items-center text-[13px] font-semibold text-muted hover:text-text"
      >
        {t("watch")} ›
      </Link>
    </section>
  );
}

/** "Ce que le public voit" (drawn on the side): the evidence-state tier and the disputes, as on
 * the store's page (never a score), with Réputation. */
function PublicState() {
  const t = useTranslations("dashboard.today.side");
  const tiers = useTranslations("tiers");
  const [rep, setRep] = useState<Reputation | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getReputation(c.signal).then(setRep, () => undefined);
    return () => c.abort();
  }, []);
  if (!rep) return null;
  const raw = rep.public?.tier;
  const code = (typeof raw === "string" ? raw : (raw as { code?: string } | null)?.code) as
    Tier | undefined;
  const d = (
    (rep.public?.facts ?? {}) as {
      disputes?: { public: number; answered: number; resolved: number };
    }
  ).disputes ?? { public: 0, answered: 0, resolved: 0 };
  const open = Math.max(0, d.public - d.resolved);
  const toAnswer = rep.disputes.filter((x) => x.to_answer).length;
  return (
    <section
      className="rounded-lg border border-line2 bg-input px-3.5 py-3"
      aria-labelledby="side-public"
      data-testid="today-public"
    >
      <h3
        id="side-public"
        className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase"
      >
        {t("publicK")}
      </h3>
      {code ? (
        <p className="m-0 mt-[7px] flex items-center gap-2">
          <span
            aria-hidden
            className="size-2 rounded-full"
            style={{ background: `var(${tierLook(code).color})` }}
          />
          <strong className="text-[14px]">{tiers(`${code}.label` as "resolved.label")}</strong>
        </p>
      ) : null}
      <p className="m-0 mt-[5px] text-[12.5px] leading-[1.45] text-muted">
        {d.public ? t("publicSay", { n: d.public, resolved: d.resolved, open }) : t("publicNone")}
        {toAnswer ? ` ${t("publicAnswer", { n: toAnswer })}` : ""}
      </p>
      <Link
        href={dashboardHref("reputation")}
        className="mt-1 inline-flex h-[30px] items-center text-[13px] font-semibold text-muted hover:text-text"
      >
        {t("reputation")} ›
      </Link>
    </section>
  );
}

/** Where a task is done (its link). */
function hrefOf(task: Task): string {
  const o = task.order;
  return task.kind === "dispute_to_answer" && task.claim
    ? disputeHref(task.claim.id)
    : task.kind === "question" && task.question
      ? `${dashboardHref("products")}?product=${encodeURIComponent(task.question.product.id)}`
      : task.kind === "low_stock" && task.product
        ? `${dashboardHref("products")}?product=${encodeURIComponent(task.product.id)}`
        : task.kind === "review_to_answer"
          ? `${dashboardHref("reputation")}?sub=reviews`
          : o
            ? storeOrderHref(o.id)
            : dashboardHref("orders");
}

function TaskRow({
  task,
  current,
  onAct,
  onSnooze,
}: {
  task: Task;
  current: boolean;
  onAct: (task: Task, result: Result, work: () => Promise<unknown>) => void;
  onSnooze: (task: Task) => void;
}) {
  const t = useTranslations("dashboard.today");
  const td = useTranslations("dashboard.today.later");
  const locale = useLocale();
  const format = useFormatter();
  const look = TASK_LOOK[task.kind] ?? { icon: "clock" as const, color: "var(--muted)" };
  const o = task.order;
  const values = valuesOf(task, locale);
  const href = hrefOf(task);
  const due = task.deadline ? dueOf(task.deadline, format) : null;
  return (
    <li
      id={`task-${task.key}`}
      className={cn(
        "flex gap-3.5 px-4 py-3.5",
        current && "bg-panel2 shadow-[inset_3px_0_0_var(--red)]",
      )}
      data-testid="today-task"
      data-kind={task.kind}
      data-current={current ? "true" : undefined}
    >
      <span
        aria-hidden
        className="grid size-[38px] shrink-0 place-items-center rounded-full border-[2.5px] border-line2"
        style={{ color: look.color }}
      >
        <Icon name={look.icon} size={15} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className="font-mono text-[10.5px] font-bold tracking-[0.12em] uppercase"
            style={{ color: look.color }}
          >
            {t(`kinds.${task.kind}.k`)}
          </span>
          <span className="flex-1" />
          {due ? (
            <span className="font-mono text-[11px] font-semibold whitespace-nowrap text-muted">
              {due}
            </span>
          ) : null}
        </div>
        <p className="m-0 mt-0.5 text-[14.5px] leading-snug font-bold">
          {t(`kinds.${task.kind}.title`, values)}
        </p>
        <p className="m-0 mt-0.5 text-[13px] leading-normal text-muted">
          {task.kind === "low_stock" && task.product?.days_left == null
            ? t("kinds.low_stock.subNoSales", values)
            : t(`kinds.${task.kind}.sub`, values)}
        </p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {task.kind === "order_finished" && o ? (
            <Button size="sm" onClick={() => onAct(task, "wentWell", () => wentWell(o.id))}>
              {t("wentWell")}
            </Button>
          ) : null}
          {task.kind === "order_to_confirm" && o ? (
            <>
              <Button
                size="sm"
                onClick={() => onAct(task, "confirmed", () => confirmOrder(o.id))}
                data-testid="today-confirm"
              >
                {t("confirm")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onAct(task, "declined", () => declineOutOfStock(o.id))}
              >
                {t("declineStock")}
              </Button>
            </>
          ) : null}
          {task.kind === "order_to_ship" ? (
            <Button asChild size="sm">
              <Link href={href}>{t(`kinds.${task.kind}.go`)}</Link>
            </Button>
          ) : (
            <Button asChild size="sm" variant="secondary">
              <Link href={href}>
                {task.kind === "order_to_confirm" ? t("see") : t(`kinds.${task.kind}.go`)}
              </Link>
            </Button>
          )}
          {task.snoozable ? (
            <button
              type="button"
              onClick={() => onSnooze(task)}
              className="inline-flex h-8 items-center rounded-md border border-dashed border-line-hi bg-transparent px-3 text-[12.5px] font-semibold text-muted"
              data-testid="today-snooze"
            >
              {td("snooze")}
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** The words of a task (its kind's title and line), also used for "La plus pressée". Names,
 * references and quotes are isolated on the Arabic page (`isolate`): a Latin "ORD-…" or product
 * name never pulls the sentence's punctuation into its own direction. */
function valuesOf(task: Task, locale: string) {
  const o = task.order;
  const own = (text: string) => isolate(text, locale);
  return {
    reference: own(o?.reference ?? task.review?.order_reference ?? ""),
    product: own(o?.first_product?.name ?? task.product?.name ?? task.question?.product.name ?? ""),
    total: o ? formatDinars(o.total, locale) : "",
    governorate: nameOf(o?.governorate?.name, locale),
    case_number: own(task.claim?.case_number ?? ""),
    title: own(textOf(task.claim?.title)),
    author: own(task.question?.author_nickname ?? ""),
    text: own(task.question?.text ?? task.review?.text ?? ""),
    left: task.product?.stock_left ?? 0,
    days: task.product?.days_left ?? 0,
  };
}

/** "avant 18:00" today, else the day and the hour. */
function dueOf(iso: string, format: ReturnType<typeof useFormatter>): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? format.dateTime(d, { hour: "2-digit", minute: "2-digit" })
    : format.dateTime(d, {
        weekday: "short",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}

/** A masked public title ({text, masks}) or a plain string. */
function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  const o = (v ?? {}) as { text?: unknown };
  return typeof o.text === "string" ? o.text : "";
}
