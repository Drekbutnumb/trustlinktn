"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { formatDinars } from "@/lib/money";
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

function AnalysisTab() {
  const t = useTranslations("dashboard.analysis");
  const { sub, setSub } = useSub("analysis");
  const [days, setDays] = useState<number>(30);
  return (
    <DashboardFrame tab="analysis" sub={sub} onSub={setSub}>
      <div className="flex flex-col gap-4" data-testid="analysis-tab">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] text-muted">{t("ownOnly")}</span>
          <span className="flex-1" />
          <div role="group" aria-label={t("periodAria")} className="inline-flex gap-1">
            {PERIODS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={d === days}
                onClick={() => setDays(d)}
                className={cn(
                  "h-8 rounded-full border px-3 text-[12.5px] font-bold",
                  d === days ? "border-line-hi bg-panel text-text" : "border-line text-muted",
                )}
              >
                {t("days", { n: d })}
              </button>
            ))}
          </div>
        </div>
        {sub === "reach" ? <Reach days={days} /> : <Answers days={days} />}
      </div>
    </DashboardFrame>
  );
}

const QUESTIONS = ["loss", "sells", "pictured", "carrier"] as const;

function Answers({ days }: { days: number }) {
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
  const most = Math.max(1, ...a.per_day.map((d) => Math.max(d.orders, d.previous)));
  const mostHour = Math.max(1, ...a.hours.map((h) => h.orders));
  const peak = a.hours.reduce((b, h) => (h.orders > b.orders ? h : b), { hour: 0, orders: 0 });
  const sold = a.sells.reduce((n, s) => n + s.orders, 0);
  const seen = a.sells.reduce((n, s) => n + (s.views ?? 0), 0);
  const avgDays = a.carriers.length
    ? a.carriers.reduce((n, c) => n + (c.days_median ?? 0), 0) / a.carriers.length
    : null;
  const tiles: Record<(typeof QUESTIONS)[number], { big: string; sub: string }> = {
    loss: { big: `${formatDinars(a.losses.fees_lost, locale)} ${t("dt")}`, sub: t("lossBig") },
    sells: { big: seen ? `${Math.round((sold / seen) * 1000) / 10} %` : "—", sub: t("sellsBig") },
    pictured: {
      big: picAll ? t("outOf", { n: pic.yes, all: picAll }) : "—",
      sub: t("picturedBig"),
    },
    carrier: {
      big: avgDays != null ? t("daysAvg", { n: Math.round(avgDays * 10) / 10 }) : "—",
      sub: t("carrierBig"),
    },
  };
  const diff = total - before;
  return (
    <div className="flex flex-col gap-4">
      <section
        className="rounded-xl border border-line bg-panel p-4"
        data-testid="analysis-per-day"
      >
        <div className="flex flex-wrap items-end gap-6">
          <div className="min-w-0 flex-1">
            <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("perDay")}
            </p>
            <p className="m-0 mt-1 font-display text-[20px] font-bold">
              {t("perDaySay", { n: total, days })}{" "}
              {diff > 0 ? t("more", { n: diff }) : diff < 0 ? t("less", { n: -diff }) : t("same")}
            </p>
          </div>
          {(
            [
              ["sent", a.losses.sent],
              ["returned", a.losses.returned],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t(`kpi.${k}`)}
              </p>
              <p className="m-0 font-display text-[22px] font-bold">{v}</p>
            </div>
          ))}
        </div>
        <ol className="m-0 mt-3 flex h-[90px] list-none items-end gap-[3px] p-0">
          {a.per_day.map((d, i) => (
            <li
              key={d.day}
              className="relative flex h-full flex-1 items-end"
              title={`${format.dateTime(new Date(`${d.day}T12:00:00`), { day: "2-digit", month: "2-digit" })} · ${d.orders}`}
            >
              <span
                className={cn(
                  "block w-full rounded-t-sm",
                  i === a.per_day.length - 1 ? "bg-step-blue" : "bg-line-hi",
                )}
                style={{ height: `${Math.max(3, (d.orders / most) * 100)}%` }}
              />
              <span
                aria-hidden
                className="absolute inset-x-0 border-t border-dashed border-muted"
                style={{ bottom: `${(d.previous / most) * 100}%` }}
              />
            </li>
          ))}
        </ol>
        <p className="m-0 mt-1 flex justify-between font-mono text-[10.5px] text-muted">
          <span>{t("ago", { n: days })}</span>
          <span>{t("previousLine")}</span>
          <span>{t("today")}</span>
        </p>
        <div className="mt-4 grid grid-cols-[180px_minmax(0,1fr)] items-center gap-4 max-[700px]:grid-cols-1">
          <div>
            <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("hoursK")}
            </p>
            {peak.orders ? (
              <p className="m-0 mt-1 text-[12.5px] text-muted">
                {t("peak", { from: peak.hour, to: (peak.hour + 2) % 24 })}
              </p>
            ) : null}
          </div>
          <ol className="m-0 flex list-none gap-[3px] p-0" aria-label={t("hoursK")}>
            {a.hours.map((h) => (
              <li
                key={h.hour}
                className="h-5 flex-1 rounded-sm bg-step-blue"
                style={{ opacity: 0.12 + (h.orders / mostHour) * 0.88 }}
                title={`${h.hour} h · ${h.orders}`}
              />
            ))}
          </ol>
        </div>
      </section>

      <div
        role="tablist"
        aria-label={t("questionsAria")}
        className="grid grid-cols-4 gap-3 max-[900px]:grid-cols-2"
      >
        {QUESTIONS.map((q, i) => (
          <button
            key={q}
            type="button"
            role="tab"
            aria-selected={open === q}
            onClick={() => setOpen(q)}
            className={cn(
              "flex flex-col items-start gap-1 rounded-xl border bg-panel p-3.5 text-start",
              open === q ? "border-step-blue" : "border-line hover:border-line-hi",
            )}
            data-testid={`question-${q}`}
          >
            <span className="font-mono text-[10.5px] text-muted">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className="text-[13.5px] font-bold">{t(`q.${q}`)}</span>
            <span className="mt-1 font-display text-[22px] font-bold">{tiles[q].big}</span>
            <span className="text-[12px] text-muted">{tiles[q].sub}</span>
          </button>
        ))}
      </div>

      <section
        role="tabpanel"
        className="rounded-xl border border-line bg-panel p-4"
        data-testid={`answer-${open}`}
      >
        <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-step-blue uppercase">
          {t("answerK", { n: QUESTIONS.indexOf(open) + 1 })}
        </p>
        {open === "loss" ? (
          <div className="mt-1 grid grid-cols-2 gap-6 max-[900px]:grid-cols-1">
            <div className="flex flex-col gap-2">
              <p className="m-0 font-display text-[20px] font-bold">
                {t("lossTitle", { returned: a.losses.returned, sent: a.losses.sent })}
              </p>
              <p className="m-0 text-[13px] text-muted">
                {t("lossSay2", { fees: formatDinars(a.losses.fees_lost, locale) })}
              </p>
              {a.losses.reasons.length ? (
                <p className="m-0 flex flex-wrap gap-1.5 text-[12px] text-muted">
                  {a.losses.reasons.map((r) => (
                    <span key={r.code} className="rounded-full border border-line px-2 py-0.5">
                      {t.has(`reasons.${r.code}` as never)
                        ? t(`reasons.${r.code}` as never)
                        : r.code}{" "}
                      · {r.n}
                    </span>
                  ))}
                </p>
              ) : null}
              <Link
                href={`${dashboardHref("settings")}?sub=rules`}
                className="text-[12.5px] font-bold text-text"
              >
                {a.losses.call_rule_on.length ? t("ruleOn") : t("ruleOff")} ›
              </Link>
            </div>
            <div>
              <p className="m-0 mb-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t("byGov")}
              </p>
              <Bars
                rows={a.losses.by_governorate.map((g) => ({
                  k: nameOf(g.name, locale),
                  v: g.returned,
                  all: g.sent,
                  note: t("outOf", { n: g.returned, all: g.sent }),
                }))}
              />
            </div>
          </div>
        ) : open === "sells" ? (
          <div className="mt-2 flex flex-col gap-2">
            <Bars
              rows={a.sells.slice(0, 8).map((s) => ({
                k: s.name,
                v: s.orders,
                all: Math.max(s.views ?? 0, 1),
                note: s.under_five
                  ? t("sellsFew", { orders: s.orders })
                  : t("sellsLine", { views: s.views ?? 0, orders: s.orders }),
              }))}
            />
            <Link
              href={`${dashboardHref("market")}?sub=price`}
              className="text-[12.5px] font-bold text-text"
            >
              {t("seePrices")} ›
            </Link>
          </div>
        ) : open === "pictured" ? (
          <div className="mt-2 flex flex-col gap-2">
            <p className="m-0 text-[13px] text-muted">{t("picturedNote")}</p>
            <ul className="m-0 list-none p-0 text-[13px]">
              {pic.products
                .filter((p) => p.no)
                .map((p) => (
                  <li
                    key={p.product_id}
                    className="flex justify-between gap-2 border-b border-line2 py-1.5"
                  >
                    <span>{p.name}</span>
                    <strong>{t("notPictured", { n: p.no })}</strong>
                  </li>
                ))}
            </ul>
          </div>
        ) : (
          <ul className="m-0 mt-2 list-none p-0 text-[13px]">
            {a.carriers.map((c) => (
              <li
                key={c.code}
                className="flex flex-wrap justify-between gap-2 border-b border-line2 py-1.5"
              >
                <strong>{c.name}</strong>
                <span className="text-muted">
                  {t("carrierLine", {
                    parcels: c.parcels,
                    returned: c.returned,
                    days: c.days_median ?? 0,
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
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
                {Math.abs(x.d)}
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

function Bars({ rows }: { rows: { k: string; v: number; all: number; note: string }[] }) {
  if (!rows.length) return null;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {rows.map((r) => (
        <li key={r.k} className="text-[12.5px]">
          <div className="flex justify-between gap-2">
            <span className="truncate">{r.k}</span>
            <span className="shrink-0 font-mono text-muted">{r.note}</span>
          </div>
          <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-line2">
            <span
              className="block h-1.5 rounded-full bg-(--tint)"
              style={{ width: `${Math.min(100, (r.v / Math.max(1, r.all)) * 100)}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

function nameOf(name: unknown, locale: string): string {
  if (typeof name === "string") return name;
  const n = (name ?? {}) as Record<string, string | undefined>;
  return n[locale] ?? n.fr ?? "";
}
