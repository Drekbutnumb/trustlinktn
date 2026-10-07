"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
import { dashboardHref, disputeHref, orderHref } from "@/lib/routes";

import {
  confirmOrder,
  declineOutOfStock,
  getGlance,
  getToday,
  wentWell,
  type Glance,
  type Task,
  type Today,
  getBench,
} from "../api";
import { GROUP_COLOR, GROUPS, TASK_LOOK, TILES } from "../data";
import { StoreGate } from "./StoreGate";

/**
 * "Ma boutique › Aujourd'hui" (drawing dashboard-desktop, tab today; build map DSH-1): the four
 * tiles, then the queue of the day on a time ruler (before tonight, before tomorrow night, when you
 * can), each task with what it is about and where it is done.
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
  const locale = useLocale();
  const format = useFormatter();
  const [today, setToday] = useState<Today | null>(null);
  const [glance, setGlance] = useState<Glance | null>(null);
  // the reply tile also says the category's median ("médiane du Marché", drawn), when known
  const [median, setMedian] = useState<number | null>(null);
  const [round, setRound] = useState(0);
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
  const reload = () => setRound((n) => n + 1);
  const groups = (today?.groups ?? []).filter((g) => g.tasks.length);
  const count = groups.reduce((n, g) => n + g.tasks.length, 0);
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

        <dl className="m-0 grid grid-cols-4 overflow-hidden rounded-xl border border-line2 bg-input max-[760px]:grid-cols-2">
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
                      <TaskRow key={task.key} task={task} onDone={reload} />
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
          <aside className="flex flex-col gap-5" data-testid="today-side">
            {glance ? <Week glance={glance} /> : null}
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
    </section>
  );
}

function TaskRow({ task, onDone }: { task: Task; onDone: () => void }) {
  const t = useTranslations("dashboard.today");
  const locale = useLocale();
  const format = useFormatter();
  const look = TASK_LOOK[task.kind] ?? { icon: "clock" as const, color: "var(--muted)" };
  const [busy, setBusy] = useState(false);
  const o = task.order;
  const values = valuesOf(task, locale);
  const act = async (work: Promise<unknown>) => {
    setBusy(true);
    await work.then(onDone, () => setBusy(false));
  };
  const href =
    task.kind === "dispute_to_answer" && task.claim
      ? disputeHref(task.claim.id)
      : task.kind === "question" && task.question
        ? `${dashboardHref("products")}?product=${encodeURIComponent(task.question.product.id)}`
        : task.kind === "low_stock" && task.product
          ? `${dashboardHref("products")}?product=${encodeURIComponent(task.product.id)}`
          : task.kind === "review_to_answer"
            ? `${dashboardHref("reputation")}?sub=reviews`
            : o
              ? orderHref(o.id)
              : dashboardHref("orders");
  const due = task.deadline ? dueOf(task.deadline, format) : null;
  return (
    <li className="flex gap-3.5 px-4 py-3.5" data-testid="today-task" data-kind={task.kind}>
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
            <Button size="sm" disabled={busy} onClick={() => void act(wentWell(o.id))}>
              {t("wentWell")}
            </Button>
          ) : null}
          {task.kind === "order_to_confirm" && o ? (
            <>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void act(confirmOrder(o.id))}
                data-testid="today-confirm"
              >
                {t("confirm")}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void act(declineOutOfStock(o.id))}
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
        </div>
      </div>
    </li>
  );
}

/** The words of a task (its kind's title and line), also used for "La plus pressée". */
function valuesOf(task: Task, locale: string) {
  const o = task.order;
  return {
    reference: o?.reference ?? task.review?.order_reference ?? "",
    product: o?.first_product?.name ?? task.product?.name ?? task.question?.product.name ?? "",
    total: o ? formatDinars(o.total, locale) : "",
    governorate: nameOf(o?.governorate?.name, locale),
    case_number: task.claim?.case_number ?? "",
    title: textOf(task.claim?.title),
    author: task.question?.author_nickname ?? "",
    text: task.question?.text ?? task.review?.text ?? "",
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
