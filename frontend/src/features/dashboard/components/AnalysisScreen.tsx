"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";

import { buttonVariants } from "@/components/ui";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { formatDinars, formatNumber } from "@/lib/money";
import { dashboardHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getAnalysis, getAudience, type Analysis, type Audience } from "../api";
import { PERIODS } from "../data";
import { useSub } from "../useSub";
import { StoreGate } from "./StoreGate";

/**
 * "Ma boutique › Analyse" (drawing dashboard-desktop, tab analysis; build map DSH-4, DSH-5): the
 * store's own figures as four answers (where money is lost, what sells, as pictured, the carriers),
 * orders per day against the period before and by hour; Audience: people, places, governorates
 * (under 5 people: "moins de 5"), hours, what people do. Numbers only, never who.
 */
export function AnalysisScreen() {
  return (
    <StoreGate>
      <AnalysisTab />
    </StoreGate>
  );
}

const KICKER = "m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase";
const HERO = "font-display font-bold leading-[1.12] tracking-[-0.025em]";

function AnalysisTab() {
  const t = useTranslations("dashboard.analysis");
  const { sub, setSub } = useSub("analysis");
  const [days, setDays] = useState<number>(30);
  // the drawn switch: the period before shows as a line over each day, only when asked
  const [compare, setCompare] = useState(false);
  return (
    <DashboardFrame tab="analysis" sub={sub} onSub={setSub}>
      <div className="flex flex-col gap-3.5" data-testid="analysis-tab" data-guide="analysis">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t("periodAria")} className="inline-flex gap-2">
            {PERIODS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === days}
                onClick={() => setDays(d)}
                className={cn(
                  "inline-flex h-8 items-center rounded-full border px-3 text-[12.5px] font-bold whitespace-nowrap",
                  d === days
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-muted hover:text-text",
                )}
              >
                {t("days", { n: d })}
              </button>
            ))}
          </div>
          {sub === "reach" ? null : (
            <>
              <span aria-hidden className="mx-1 h-[18px] w-px shrink-0 bg-line" />
              <span className="text-[12.5px] text-muted">{t("compare")}</span>
              <button
                type="button"
                role="switch"
                aria-checked={compare}
                aria-label={t("compareAria")}
                onClick={() => setCompare((v) => !v)}
                className={cn(
                  "relative h-[22px] w-[38px] shrink-0 rounded-full border",
                  compare ? "border-text bg-text" : "border-line-hi bg-input",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute top-[2px] size-4 rounded-full transition-[inset-inline-start] duration-normal",
                    compare ? "start-[18px] bg-bg" : "start-[2px] bg-muted",
                  )}
                />
              </button>
              <span className="flex-1" />
              <span className="text-[12.5px] text-faint">{t("ownOnly")}</span>
            </>
          )}
        </div>
        {sub === "reach" ? <Reach days={days} /> : <Answers days={days} compare={compare} />}
      </div>
    </DashboardFrame>
  );
}

const QUESTIONS = ["loss", "sells", "pictured", "carrier"] as const;

type Row = { k: string; v: string; bar: number; note?: string };

function Answers({ days, compare }: { days: number; compare: boolean }) {
  const t = useTranslations("dashboard.analysis");
  const locale = useLocale();
  const format = useFormatter();
  const [a, setA] = useState<Analysis | null>(null);
  const [open, setOpen] = useState<(typeof QUESTIONS)[number]>("loss");
  useEffect(() => {
    const c = new AbortController();
    getAnalysis(days, c.signal).then(setA, () => undefined);
    return () => c.abort();
  }, [days]);
  if (!a) return null;
  const pic = a.pictured;
  const picAll = pic.yes + pic.no;
  const total = a.per_day.reduce((n, d) => n + d.orders, 0);
  const before = a.per_day.reduce((n, d) => n + d.previous, 0);
  const most = Math.max(
    1,
    ...a.per_day.map((d) => (compare ? Math.max(d.orders, d.previous) : d.orders)),
  );
  const mostHour = Math.max(1, ...a.hours.map((h) => h.orders));
  const peak = a.hours.reduce((b, h) => (h.orders > b.orders ? h : b), { hour: 0, orders: 0 });
  const sold = a.sells.reduce((n, s) => n + s.orders, 0);
  const seen = a.sells.reduce((n, s) => n + (s.views ?? 0), 0);
  const parcels = a.carriers.reduce((n, c) => n + c.parcels, 0);
  const timed = a.carriers.filter((c) => c.days_median != null);
  const avgDays = timed.length
    ? Math.round((timed.reduce((n, c) => n + (c.days_median ?? 0), 0) / timed.length) * 10) / 10
    : null;
  const tiles: Record<(typeof QUESTIONS)[number], { big: string; sub: string }> = {
    loss: { big: `${formatDinars(a.losses.fees_lost, locale)} ${t("dt")}`, sub: t("lossBig") },
    sells: {
      big: seen ? `${formatNumber((sold / seen) * 100, locale)} %` : "—",
      sub: t("sellsBig"),
    },
    pictured: {
      big: picAll ? t("outOf", { n: pic.yes, all: picAll }) : "—",
      sub: t("picturedBig"),
    },
    carrier: {
      big: avgDays != null ? t("daysAvg", { n: formatNumber(avgDays, locale) }) : "—",
      sub: t("carrierBig"),
    },
  };
  const diff = total - before;

  // the loss answer: the governorates where parcels come back, worst first in the bars' scale
  const govs = a.losses.by_governorate.filter((g) => g.sent > 0);
  const worstRate = Math.max(0.0001, ...govs.map((g) => g.returned / g.sent));
  const worst = govs
    .filter((g) => g.returned > 0 && g.returned / g.sent > 0.25)
    .sort((x, y) => y.returned / y.sent - x.returned / x.sent)[0];
  const oneIn = (g: { sent: number; returned: number }) => Math.round(g.sent / g.returned);
  const mostReason = Math.max(1, ...a.losses.reasons.map((r) => r.n));
  const ruleOn = (a.losses.call_rule_on ?? []).length > 0;
  // one dot per parcel sent (at most 120), the ones that came back last, in colour
  const dotsN = Math.min(120, a.losses.sent);

  const best = [...a.sells].sort((x, y) => y.orders - x.orders)[0];
  const rate = (s: Analysis["sells"][number]) => (s.views ? s.orders / s.views : 0);
  const bestRate = Math.max(0.0001, ...a.sells.map(rate));
  const mostSaves = Math.max(1, ...a.sells.map((s) => s.saves));

  const answer: {
    big: string;
    say: string;
    todo: string;
    acts: { href: string; label: string; primary: boolean }[];
    groups: { label: string; rows: Row[] }[];
    extra?: ReactNode;
  } =
    open === "loss"
      ? {
          big: t("lossTitle", { returned: a.losses.returned, sent: a.losses.sent }),
          say: t("lossSay2", { fees: formatDinars(a.losses.fees_lost, locale) }),
          todo: ruleOn
            ? t("lossTodoOn")
            : worst
              ? t("lossTodo", { gov: nameOf(worst.name, locale), n: oneIn(worst) })
              : t("lossTodoNone"),
          acts: [
            {
              href: `${dashboardHref("settings")}?sub=rules`,
              label: ruleOn ? t("ruleOn") : t("ruleOff"),
              primary: !ruleOn,
            },
          ],
          groups: [
            {
              label: t("byGov"),
              rows: govs.map((g) => ({
                k: nameOf(g.name, locale),
                v: t("outOf", { n: g.returned, all: g.sent }),
                bar: (g.returned / g.sent / worstRate) * 100,
                note:
                  g.returned > 0 && g.returned / g.sent > 0.25
                    ? t("oneIn", { n: oneIn(g) })
                    : undefined,
              })),
            },
            {
              label: t("whyK"),
              rows: a.losses.reasons.map((r) => ({
                k: t.has(`reasons.${r.code}` as never) ? t(`reasons.${r.code}` as never) : r.code,
                v: String(r.n),
                bar: (r.n / mostReason) * 100,
              })),
            },
          ],
          extra: a.losses.sent ? (
            <>
              <div
                role="img"
                aria-label={t("lossTitle", { returned: a.losses.returned, sent: a.losses.sent })}
                className="mt-4 flex flex-wrap gap-[5px]"
              >
                {Array.from({ length: dotsN }, (_, i) => (
                  <span
                    key={i}
                    className={cn(
                      "size-[9px] rounded-full",
                      i >= dotsN - Math.min(dotsN, a.losses.returned)
                        ? "bg-warn-text"
                        : "bg-line-hi",
                    )}
                  />
                ))}
              </div>
              <p className="m-0 mt-[7px] text-[12px] text-muted">
                {t.rich("dotsNote", {
                  warn: (c) => <span className="font-bold text-warn-text">{c}</span>,
                })}
              </p>
            </>
          ) : null,
        }
      : open === "sells"
        ? {
            big: best && best.orders ? t("sellsTitle", { name: best.name }) : t("sellsNone"),
            say: t("sellsSay"),
            todo: t("sellsTodo"),
            acts: [
              {
                href: `${dashboardHref("market")}?sub=price`,
                label: t("seePrices"),
                primary: true,
              },
            ],
            groups: [
              {
                label: t("viewsK"),
                rows: [...a.sells]
                  .sort((x, y) => rate(y) - rate(x))
                  .slice(0, 8)
                  .map((s) => ({
                    k: s.name,
                    v: s.under_five
                      ? t("sellsFew", { orders: s.orders })
                      : t("sellsLine", { views: s.views ?? 0, orders: s.orders }),
                    bar: (rate(s) / bestRate) * 100,
                    note: (s.views ?? 0) > 300 && rate(s) < 0.02 ? t("manyViews") : undefined,
                  })),
              },
              {
                label: t("savesK"),
                rows: a.sells.slice(0, 8).map((s) => ({
                  k: s.name,
                  v: t("savesLine", { n: s.saves }),
                  bar: (s.saves / mostSaves) * 100,
                })),
              },
            ],
          }
        : open === "pictured"
          ? {
              big: picAll ? t("picturedTitle", { yes: pic.yes, all: picAll }) : t("picturedNone"),
              say: t("picturedNote"),
              todo: t("picturedTodo"),
              acts: [{ href: dashboardHref("products"), label: t("seeProducts"), primary: true }],
              groups: [
                {
                  label: t("picturedK"),
                  rows: pic.products
                    .filter((p) => p.yes + p.no > 0)
                    .map((p) => ({
                      k: p.name,
                      v: t("outOf", { n: p.yes, all: p.yes + p.no }),
                      bar: (p.yes / (p.yes + p.no)) * 100,
                      note: p.no ? t("notPictured", { n: p.no }) : undefined,
                    })),
                },
              ],
            }
          : {
              big: avgDays != null ? t("carrierTitle", { n: avgDays }) : t("carrierNone"),
              say: t("carrierSay", { n: parcels }),
              todo: t("carrierTodo"),
              acts: [
                {
                  href: `${dashboardHref("delivery")}?sub=cash`,
                  label: t("seeCash"),
                  primary: true,
                },
                {
                  href: `${dashboardHref("delivery")}?sub=carriers`,
                  label: t("compareCarriers"),
                  primary: false,
                },
              ],
              groups: a.carriers.map((c) => ({
                label: t("carrierGroup", { name: c.name }),
                rows: [
                  { k: t("parcelsK"), v: String(c.parcels), bar: 100 },
                  {
                    k: t("returnedK"),
                    v: c.parcels ? `${Math.round((c.returned / c.parcels) * 100)} %` : "—",
                    bar: c.parcels ? (c.returned / c.parcels) * 100 : 0,
                  },
                  {
                    k: t("delayK"),
                    v:
                      c.days_median != null
                        ? t("daysAvg", { n: formatNumber(c.days_median, locale) })
                        : "—",
                    bar: c.days_median != null ? Math.min(100, (c.days_median / 5) * 100) : 0,
                  },
                ],
              })),
            };

  return (
    <div className="flex flex-col">
      <section
        className="relative rounded-xl border border-line bg-panel px-[18px] py-4"
        data-testid="analysis-per-day"
      >
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1">
            <p className={KICKER}>{t("perDay")}</p>
            <p className={cn("m-0 mt-1.5 text-[24px]", HERO)}>
              {t("perDaySay", { n: total, days })}{" "}
              {diff > 0 ? t("more", { n: diff }) : diff < 0 ? t("less", { n: -diff }) : t("same")}
            </p>
          </div>
          <div className="flex gap-[22px]">
            {(
              [
                ["sent", a.losses.sent],
                ["returned", a.losses.returned],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <p className={KICKER}>{t(`kpi.${k}`)}</p>
                <p className={cn("m-0 mt-1 text-[21px]", HERO)}>{v}</p>
              </div>
            ))}
          </div>
        </div>
        <ol className="m-0 mt-3.5 flex h-[92px] list-none items-end gap-[3px] p-0">
          {a.per_day.map((d, i) => (
            <li
              key={d.day}
              className="relative flex h-full flex-1 items-end"
              title={`${format.dateTime(new Date(`${d.day}T12:00:00`), { day: "2-digit", month: "2-digit" })} · ${d.orders}`}
            >
              <span
                className={cn(
                  "block w-full rounded-t-bar",
                  i === a.per_day.length - 1 ? "bg-(--tint)" : "bg-line-hi",
                )}
                style={{ height: `${Math.max(3, (d.orders / most) * 100)}%` }}
              />
              {compare ? (
                <span
                  aria-hidden
                  className="absolute inset-x-0 h-[2px] bg-text opacity-55"
                  style={{ bottom: `${(d.previous / most) * 100}%` }}
                />
              ) : null}
            </li>
          ))}
        </ol>
        <p className="m-0 mt-[5px] flex justify-between font-mono text-[10px] text-faint">
          <span>{t("ago", { n: days })}</span>
          {compare ? <span>{t("previousLine")}</span> : null}
          <span>{t("today")}</span>
        </p>
        <div className="mt-3.5 flex items-center gap-3 border-t border-line2 pt-3 max-[700px]:flex-col max-[700px]:items-stretch">
          <div className="w-[176px] shrink-0 max-[700px]:w-auto">
            <p className={KICKER}>{t("hoursK")}</p>
            {peak.orders ? (
              <p className="m-0 mt-[3px] text-[12.5px] text-muted">
                {t("peak", { from: peak.hour, to: (peak.hour + 2) % 24 })}
              </p>
            ) : null}
          </div>
          <ol
            className="m-0 grid flex-1 list-none grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px] p-0"
            aria-label={t("hoursK")}
          >
            {a.hours.map((h, i) => (
              <li
                key={h.hour}
                className="flex flex-col items-center gap-[3px]"
                title={`${h.hour} h · ${h.orders}`}
              >
                <span
                  className="block h-[22px] w-full rounded-bar"
                  style={{
                    background: h.orders
                      ? `color-mix(in srgb, var(--tint) ${Math.round((h.orders / mostHour) * 100)}%, var(--line2))`
                      : "var(--line2)",
                  }}
                />
                <span aria-hidden className="h-3 font-mono text-[8.5px] text-faint">
                  {i % 3 === 0 ? h.hour : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div
        role="tablist"
        aria-label={t("questionsAria")}
        className="mt-4 grid grid-cols-4 gap-2.5 max-[900px]:grid-cols-2"
      >
        {QUESTIONS.map((q, i) => (
          <button
            key={q}
            type="button"
            role="tab"
            aria-selected={open === q}
            onClick={() => setOpen(q)}
            className={cn(
              "block min-w-0 rounded-lg border px-3.5 py-3 text-start transition-[border-color,background-color,transform] duration-normal motion-safe:hover:-translate-y-0.5",
              open === q
                ? "border-(--tint) bg-panel2 shadow-[inset_0_-3px_0_var(--tint)]"
                : "border-line bg-panel hover:border-line-hi",
            )}
            data-testid={`question-${q}`}
          >
            <span className="block font-mono text-[11px] font-bold text-(--tint)">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className="mt-1 block text-[13.5px] leading-[1.3] font-bold">{t(`q.${q}`)}</span>
            <span className={cn("mt-2 block text-[22px]", HERO)}>{tiles[q].big}</span>
            <span className="block text-[11.5px] text-muted">{tiles[q].sub}</span>
          </button>
        ))}
      </div>

      <section
        role="tabpanel"
        className="mt-3 rounded-xl border border-line bg-panel px-[22px] py-5"
        data-testid={`answer-${open}`}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-start gap-7 max-[900px]:grid-cols-1">
          <div className="min-w-0">
            <p className={cn(KICKER, "text-(--tint)")}>
              {t("answerK", { n: QUESTIONS.indexOf(open) + 1 })}
            </p>
            <p className={cn("m-0 mt-[7px] text-[26px]", HERO)}>{answer.big}</p>
            <p className="m-0 mt-2 text-[13.5px] leading-[1.55] text-muted">{answer.say}</p>
            {answer.extra}
            <div className="mt-[18px] rounded-tile border border-line2 bg-input px-3.5 py-3">
              <p className={KICKER}>{t("todoK")}</p>
              <p className="m-0 mt-1.5 mb-[9px] text-[13px] leading-normal">{answer.todo}</p>
              <div className="flex flex-wrap gap-2">
                {answer.acts.map((x) => (
                  <Link
                    key={x.href}
                    href={x.href}
                    className={buttonVariants({
                      variant: x.primary ? "primary" : "secondary",
                      size: "sm",
                    })}
                  >
                    {x.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
          <div className="min-w-0">
            {answer.groups.map((g) => (
              <div key={g.label} className="mb-3.5">
                <p className={cn(KICKER, "mb-1")}>{g.label}</p>
                {g.rows.length ? (
                  <ul className="m-0 list-none p-0">
                    {g.rows.map((r, i) => (
                      <li key={`${r.k}-${i}`}>
                        <div className="grid grid-cols-[150px_minmax(0,1fr)_96px] items-center gap-2.5 py-[7px]">
                          <span className="truncate text-[13px]">{r.k}</span>
                          <span
                            aria-hidden
                            className="block h-2 overflow-hidden rounded-full bg-line2"
                          >
                            <span
                              className="block h-full rounded-full bg-(--tint)"
                              style={{ width: `${Math.max(3, Math.min(100, r.bar))}%` }}
                            />
                          </span>
                          <span className="text-end font-mono text-[11.5px] text-muted">{r.v}</span>
                        </div>
                        {r.note ? (
                          <p className="m-0 -mt-[3px] mb-[5px] text-[12px] text-warn-text">
                            {r.note}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="m-0 py-[7px] text-[13px] text-muted">—</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function Reach({ days }: { days: number }) {
  const t = useTranslations("dashboard.analysis.reach");
  const locale = useLocale();
  const [a, setA] = useState<Audience | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getAudience(days, c.signal).then(setA, () => undefined);
    return () => c.abort();
  }, [days]);
  if (!a) return null;
  const kpis = [
    { k: "people", v: a.people, d: a.deltas.people, pct: true },
    { k: "views", v: a.views, d: a.deltas.views, pct: true },
    { k: "interactions", v: a.interactions, d: a.deltas.interactions, pct: true },
    { k: "followers", v: a.followers, d: a.deltas.followers, pct: false },
  ] as const;
  const mostHour = Math.max(1, ...a.hours.map((h) => h.views));
  return (
    <div className="flex flex-col gap-4" data-testid="analysis-reach">
      <p className="m-0 text-[13px] text-muted">{t("never")}</p>
      <dl className="m-0 grid grid-cols-4 overflow-hidden rounded-xl border border-line2 bg-input max-[760px]:grid-cols-2">
        {kpis.map((x) => (
          <div key={x.k} className="border-e border-line2 px-4 py-3.5 last:border-e-0">
            <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t(`kpi.${x.k}`)}
            </dt>
            <dd className="m-0 mt-1 font-display text-[24px] font-bold">{x.v}</dd>
            {x.d != null ? (
              <dd
                className={cn(
                  "m-0 text-[12px] font-bold",
                  x.d >= 0 ? "text-green" : "text-warn-text",
                )}
              >
                {x.d >= 0 ? "+ " : "− "}
                {formatNumber(Math.abs(x.d), locale)}
                {x.pct ? " %" : ""}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-[minmax(0,1fr)_320px] gap-4 max-[900px]:grid-cols-1">
        <section className="rounded-xl border border-line bg-panel p-4">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("placesK")}
          </p>
          <p className="m-0 mt-1 text-[12px] text-muted">{t("placesNote")}</p>
          <table className="mt-2 w-full border-collapse text-[13px]">
            <thead>
              <tr className="text-start font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                <th className="py-1.5 text-start font-normal">{t("col.place")}</th>
                <th className="py-1.5 text-end font-normal">{t("col.views")}</th>
                <th className="py-1.5 text-end font-normal">{t("col.opens")}</th>
                <th className="py-1.5 text-end font-normal">{t("col.people")}</th>
              </tr>
            </thead>
            <tbody>
              {a.places.map((p) => (
                <tr key={p.place} className="border-t border-line2">
                  <td className="py-1.5">
                    {t.has(`places.${p.place}` as never)
                      ? t(`places.${p.place}` as never)
                      : p.place}
                  </td>
                  <td className="py-1.5 text-end font-mono">{p.under_five ? "—" : p.views}</td>
                  <td className="py-1.5 text-end font-mono">{p.under_five ? "—" : p.opens}</td>
                  <td className="py-1.5 text-end font-mono">
                    {p.under_five ? t("underFive") : p.people}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="rounded-xl border border-line bg-panel p-4">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("govK")}
          </p>
          <ul className="m-0 mt-2 list-none p-0 text-[13px]">
            {a.governorates.map((g) => (
              <li key={g.code} className="flex justify-between border-b border-line2 py-1.5">
                <span>{nameOf(g.name, locale)}</span>
                <strong className="font-mono">{g.under_five ? t("underFive") : g.people}</strong>
              </li>
            ))}
          </ul>
          <p className="m-0 mt-2 text-[12px] text-muted">{t("govNote")}</p>
        </section>
      </div>
      <div className="grid grid-cols-2 gap-4 max-[900px]:grid-cols-1">
        <section className="rounded-xl border border-line bg-panel p-4">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("hoursK")}
          </p>
          <ol className="m-0 mt-3 flex h-[90px] list-none items-end gap-[2px] p-0">
            {a.hours.map((h) => (
              <li
                key={h.hour}
                className="flex h-full flex-1 items-end"
                title={`${h.hour} h · ${h.views}`}
              >
                <span
                  className="block w-full rounded-t-sm bg-(--tint)"
                  style={{ height: `${(h.views / mostHour) * 100}%` }}
                />
              </li>
            ))}
          </ol>
        </section>
        <section className="rounded-xl border border-line bg-panel p-4">
          <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("actionsK")}
          </p>
          <ul className="m-0 mt-2 list-none p-0 text-[13px]">
            {a.actions.map((x) => (
              <li key={x.kind} className="flex justify-between border-b border-line2 py-1.5">
                <span>
                  {t.has(`actions.${x.kind}` as never) ? t(`actions.${x.kind}` as never) : x.kind}
                </span>
                <strong className="font-mono">{x.n}</strong>
              </li>
            ))}
          </ul>
          <p className="m-0 mt-3 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("postsK", { n: a.posts.length })}
          </p>
          <ul className="m-0 mt-1 list-none p-0 text-[13px]">
            {a.posts.map((p) => (
              <li
                key={p.post_id}
                className="flex justify-between gap-2 border-b border-line2 py-1.5"
              >
                <span className="truncate">{p.title}</span>
                <span className="shrink-0 text-muted">
                  {t("postLine", { views: p.views, reactions: p.reactions, comments: p.comments })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}
