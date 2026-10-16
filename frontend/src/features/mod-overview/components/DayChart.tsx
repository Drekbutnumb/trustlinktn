"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { Timeseries } from "../api";
import {
  axisTicks,
  CHART_BOX,
  CHART_SERIES,
  dayX,
  labelEvery,
  linePath,
  niceMax,
  type SeriesKey,
  sumOf,
  valueY,
} from "../data";

type Day = Timeseries["series"][number];

const valueOf = (d: Day, key: SeriesKey): number =>
  key === "filed"
    ? d.claims_filed
    : key === "approved"
      ? d.claims_approved
      : sumOf(d.claims_closed);

/** Noon of a Tunisian day (YYYY-MM-DD), so the day never shifts with the time zone. */
const dayDate = (d: string) => new Date(`${d}T12:00:00`);

/**
 * Claims per day (filed as bars, approved and closed as lines) and the lookups under it, drawn in
 * SVG with the tokens' colours. A day is read by pointing at it or with the arrow keys.
 */
export function DayChart({ series }: { series: Day[] }) {
  const t = useTranslations("modOverview.chart");
  const format = useFormatter();
  const [hover, setHover] = useState<number | null>(null);
  const n = series.length;
  const max = niceMax(
    Math.max(0, ...series.flatMap((d) => CHART_SERIES.map((s) => valueOf(d, s.key)))),
  );
  const box = CHART_BOX;
  const base = valueY(0, max, box);
  const step = labelEvery(n);
  const picked = hover != null ? series[hover] : null;
  const totals = Object.fromEntries(
    CHART_SERIES.map((s) => [s.key, series.reduce((m, d) => m + valueOf(d, s.key), 0)]),
  ) as Record<SeriesKey, number>;

  const onKey = (e: React.KeyboardEvent) => {
    if (!n) return;
    // the time axis reads left to right in every language (the chart is dir="ltr")
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setHover((h) => (h == null ? 0 : Math.min(n - 1, h + 1)));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setHover((h) => (h == null ? n - 1 : Math.max(0, h - 1)));
    } else if (e.key === "Escape") setHover(null);
  };

  return (
    <figure className="m-0" data-testid="day-chart">
      <figcaption className="flex min-h-[40px] flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-mono text-[11px] font-bold text-text">
          {picked
            ? format.dateTime(dayDate(picked.date), {
                weekday: "short",
                day: "2-digit",
                month: "2-digit",
              })
            : t("period", { n })}
        </span>
        {CHART_SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-[12.5px] text-muted">
            <span
              aria-hidden
              className={cn(
                "inline-block",
                s.shape === "bar" ? "h-2.5 w-2 rounded-xs" : "h-0.5 w-3 rounded-full",
              )}
              style={{ background: s.color }}
            />
            {t(s.key)}
            <strong className="font-display text-[14px] text-text">
              {picked ? valueOf(picked, s.key) : totals[s.key]}
            </strong>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted">
          <span aria-hidden className="inline-block h-2.5 w-3 rounded-xs bg-step-blue/40" />
          {t("lookups")}
          <strong className="font-display text-[14px] text-text">
            {picked ? picked.lookups : series.reduce((m, d) => m + d.lookups, 0)}
          </strong>
        </span>
      </figcaption>

      <div dir="ltr" className="mt-2">
        <svg
          viewBox={`0 0 ${box.width} ${box.height}`}
          className="block h-auto w-full touch-none rounded-lg outline-none focus-visible:shadow-[0_0_0_2px_var(--ring)]"
          role="img"
          aria-label={t("aria", {
            n,
            filed: totals.filed,
            approved: totals.approved,
            closed: totals.closed,
          })}
          tabIndex={0}
          onKeyDown={onKey}
          onPointerLeave={() => setHover(null)}
          data-testid="day-chart-svg"
        >
          {axisTicks(max).map((v) => (
            <g key={v}>
              <line
                x1={box.padStart}
                x2={box.width}
                y1={valueY(v, max, box)}
                y2={valueY(v, max, box)}
                stroke="var(--line2)"
                strokeDasharray={v ? "3 4" : undefined}
              />
              <text
                x={box.padStart - 6}
                y={valueY(v, max, box) + 3.5}
                textAnchor="end"
                fontSize={10}
                fill="var(--muted)"
                className="font-mono"
              >
                {v}
              </text>
            </g>
          ))}
          {hover != null ? (
            <rect
              x={dayX(hover, n, box).x - dayX(hover, n, box).slot / 2}
              y={box.padTop}
              width={dayX(hover, n, box).slot}
              height={base - box.padTop}
              fill="var(--panel2)"
            />
          ) : null}
          {series.map((d, i) => {
            const { x, slot } = dayX(i, n, box);
            const y = valueY(d.claims_filed, max, box);
            return (
              <rect
                key={d.date}
                x={x - slot * 0.3}
                width={Math.max(1, slot * 0.6)}
                y={y}
                height={Math.max(0, base - y)}
                rx={Math.min(2, slot * 0.2)}
                fill={i === hover ? "var(--muted)" : "var(--line-hi)"}
              />
            );
          })}
          {CHART_SERIES.filter((s) => s.shape === "line").map((s) => (
            <path
              key={s.key}
              d={linePath(
                series.map((d, i) => [dayX(i, n, box).x, valueY(valueOf(d, s.key), max, box)]),
              )}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {hover != null && picked
            ? CHART_SERIES.filter((s) => s.shape === "line").map((s) => (
                <circle
                  key={s.key}
                  cx={dayX(hover, n, box).x}
                  cy={valueY(valueOf(picked, s.key), max, box)}
                  r={3.5}
                  fill="var(--panel)"
                  stroke={s.color}
                  strokeWidth={2}
                />
              ))
            : null}
          {series.map((d, i) =>
            i % step === 0 || i === n - 1 ? (
              <text
                key={d.date}
                x={dayX(i, n, box).x}
                y={box.height - 6}
                textAnchor="middle"
                fontSize={10}
                fill={i === hover ? "var(--text)" : "var(--muted)"}
                className="font-mono"
              >
                {format.dateTime(dayDate(d.date), { day: "2-digit", month: "2-digit" })}
              </text>
            ) : null,
          )}
          {series.map((d, i) => {
            const { x, slot } = dayX(i, n, box);
            return (
              <rect
                key={d.date}
                x={x - slot / 2}
                y={0}
                width={slot}
                height={box.height}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerDown={() => setHover(i)}
              />
            );
          })}
        </svg>
        <Lookups series={series} hover={hover} />
      </div>
    </figure>
  );
}

/** The lookups per day, a thin area under the claims (same days, same x). */
function Lookups({ series, hover }: { series: Day[]; hover: number | null }) {
  const n = series.length;
  const box = { ...CHART_BOX, height: 56, padTop: 6, padBottom: 4 };
  const max = niceMax(Math.max(0, ...series.map((d) => d.lookups)));
  const pts = series.map((d, i) => [dayX(i, n, box).x, valueY(d.lookups, max, box)] as const);
  const base = valueY(0, max, box);
  const first = pts[0];
  const last = pts[pts.length - 1];
  const area = first && last ? `${linePath(pts)} L${last[0]} ${base} L${first[0]} ${base} Z` : "";
  return (
    <svg
      viewBox={`0 0 ${box.width} ${box.height}`}
      className="mt-1 block h-auto w-full"
      aria-hidden
    >
      <line x1={box.padStart} x2={box.width} y1={base} y2={base} stroke="var(--line2)" />
      {area ? (
        <path d={area} fill="color-mix(in srgb, var(--step-blue) 22%, transparent)" stroke="none" />
      ) : null}
      <path d={linePath(pts)} fill="none" stroke="var(--step-blue)" strokeWidth={1.5} />
      {hover != null && pts[hover] ? (
        <circle cx={pts[hover][0]} cy={pts[hover][1]} r={3} fill="var(--step-blue)" />
      ) : null}
      <text
        x={box.padStart - 6}
        y={box.padTop + 8}
        textAnchor="end"
        fontSize={10}
        fill="var(--muted)"
        className="font-mono"
      >
        {max}
      </text>
    </svg>
  );
}
