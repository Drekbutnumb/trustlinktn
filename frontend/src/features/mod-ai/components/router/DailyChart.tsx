"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { AiRouter } from "../../api";
import { ENGINES } from "../../data";

const HEIGHT = 120;

/**
 * Calls per day, stacked by who answered (local model, external AI, rules), oldest day first. The
 * day under the pointer (or the focused one) is read out under the chart; the same numbers exist as
 * a table.
 */
export function DailyChart({ days }: { days: AiRouter["daily"] }) {
  const t = useTranslations("modAi.router");
  const format = useFormatter();
  const [at, setAt] = useState<number | null>(null);
  const most = Math.max(1, ...days.map((d) => d.calls));
  const peak = days.reduce((b, d, i) => (d.calls > (days[b]?.calls ?? -1) ? i : b), 0);
  const shown = days[at ?? peak] ?? null;
  const day = (iso: string) =>
    format.dateTime(new Date(`${iso}T12:00:00`), { day: "2-digit", month: "2-digit" });
  const pct = (v: number | null) =>
    v == null ? "—" : format.number(v, { style: "percent", maximumFractionDigits: 0 });
  if (!days.length) return <p className="m-0 text-[13px] text-muted">{t("noDays")}</p>;
  return (
    <div className="flex flex-col gap-3" data-testid="ai-daily">
      <ol
        className="m-0 flex list-none items-end gap-[3px] border-b border-line2 p-0"
        style={{ height: `${HEIGHT + 4}px` }}
        aria-label={t("daily")}
        onMouseLeave={() => setAt(null)}
      >
        {days.map((d, i) => (
          <li
            key={d.day}
            tabIndex={0}
            onMouseEnter={() => setAt(i)}
            onFocus={() => setAt(i)}
            onBlur={() => setAt(null)}
            aria-label={t("dayAria", {
              day: day(d.day),
              n: d.calls,
              local: d.local,
              teacher: d.teacher,
              rules: d.rules,
            })}
            className={cn(
              "flex h-full min-w-0 flex-1 flex-col-reverse gap-[2px] rounded-bar outline-none focus-visible:bg-panel2",
              (at ?? peak) === i && "bg-panel2/70",
            )}
          >
            {ENGINES.map((e) => {
              const n = d[e.id];
              if (!n) return null;
              return (
                <span
                  key={e.id}
                  className="block w-full shrink-0 last:rounded-t-bar"
                  style={{
                    height: `${Math.max(2, Math.round((n / most) * HEIGHT))}px`,
                    background: e.color,
                  }}
                />
              );
            })}
          </li>
        ))}
      </ol>
      <div className="flex justify-between font-mono text-[10.5px] text-faint">
        <span>{day(days[0]!.day)}</span>
        {days.length > 2 ? <span>{day(days[Math.floor(days.length / 2)]!.day)}</span> : null}
        <span>{day(days[days.length - 1]!.day)}</span>
      </div>
      {shown ? (
        <p
          className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-input px-3 py-2 text-[12.5px] text-muted"
          aria-live="polite"
          data-testid="ai-daily-readout"
        >
          <Mono className="font-bold text-text">{day(shown.day)}</Mono>
          <span>{t("calls", { n: shown.calls })}</span>
          {ENGINES.map((e) => (
            <span key={e.id} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-xs" style={{ background: e.color }} />
              {t(`engines.${e.id}`)} <Mono className="text-text">{shown[e.id]}</Mono>
            </span>
          ))}
          <span>{t("agreementDay", { v: pct(shown.agreement), n: shown.compared })}</span>
        </p>
      ) : null}
      <details className="text-[12px] text-muted">
        <summary className="cursor-pointer font-bold">{t("asTable")}</summary>
        <div className="mt-2 max-h-72 overflow-auto rounded-md border border-line2">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-line2 text-muted">
                <th className="px-2.5 py-1.5 text-start font-medium">{t("day")}</th>
                <th className="px-2 py-1.5 text-end font-medium">{t("callsCol")}</th>
                {ENGINES.map((e) => (
                  <th key={e.id} className="px-2 py-1.5 text-end font-medium">
                    {t(`engines.${e.id}`)}
                  </th>
                ))}
                <th className="px-2.5 py-1.5 text-end font-medium">{t("agreementCol")}</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day} className="border-b border-line2 last:border-b-0">
                  <td className="px-2.5 py-1">
                    <Mono>{day(d.day)}</Mono>
                  </td>
                  <td className="px-2 py-1 text-end">
                    <Mono>{d.calls}</Mono>
                  </td>
                  {ENGINES.map((e) => (
                    <td key={e.id} className="px-2 py-1 text-end">
                      <Mono>{d[e.id]}</Mono>
                    </td>
                  ))}
                  <td className="px-2.5 py-1 text-end">
                    <Mono>{pct(d.agreement)}</Mono>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
