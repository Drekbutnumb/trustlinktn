"use client";

import { useTranslations } from "next-intl";

import { Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";

import type { AiOverview } from "../../api";
import { SOURCE_LOOK, type AiPart, type Source } from "../../data";
import { Kicker, Meter, Panel } from "../bits";
import { TaskName } from "../names";

type Go = (part: AiPart, extra?: Record<string, string | null>) => void;

/** What the AI answered in the last 24 h, per task and source: a row opens those answers. */
export function Predictions24h({ rows, go }: { rows: AiOverview["predictions_24h"]; go: Go }) {
  const t = useTranslations("modAi.overview.predictions");
  const sources = useTranslations("modAi.sources");
  const format = useFormatter();
  const total = rows.reduce((n, r) => n + r.count, 0);
  return (
    <section aria-labelledby="ai-p24-title" data-testid="ai-predictions-24h">
      <Kicker id="ai-p24-title">{t("title", { n: total })}</Kicker>
      <Panel className="mt-3 overflow-x-auto p-0">
        {rows.length === 0 ? (
          <p className="m-0 px-4 py-8 text-center text-[13px] text-muted">{t("empty")}</p>
        ) : (
          <table className="w-full min-w-[560px] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-line2 text-start font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
                <th className="px-4 py-2.5 text-start font-medium">{t("task")}</th>
                <th className="px-2 py-2.5 text-start font-medium">{t("source")}</th>
                <th className="px-2 py-2.5 text-end font-medium">{t("count")}</th>
                <th className="px-2 py-2.5 text-start font-medium">{t("confidence")}</th>
                <th className="px-4 py-2.5 text-end font-medium">{t("latency")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={`${r.task}:${r.source}`}
                  className="border-b border-line2 last:border-b-0 hover:bg-panel2/60"
                >
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => go("predictions", { task: r.task, source: r.source })}
                      className="border-0 bg-transparent p-0 text-start font-bold text-text hover:underline"
                    >
                      <TaskName task={r.task} />
                    </button>
                  </td>
                  <td className="px-2 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-muted">
                      <span
                        aria-hidden
                        className="size-2 rounded-full"
                        style={{
                          background: SOURCE_LOOK[r.source as Source]?.color ?? "var(--faint)",
                        }}
                      />
                      {sources.has(r.source as "rules") ? sources(r.source as "rules") : r.source}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-end">
                    <Mono className="font-semibold">{r.count}</Mono>
                  </td>
                  <td className="px-2 py-2.5">
                    <Meter value={r.avg_confidence} />
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    <Mono className="text-muted">
                      {r.avg_latency_ms != null
                        ? t("ms", {
                            n: format.number(r.avg_latency_ms, { maximumFractionDigits: 0 }),
                          })
                        : "—"}
                    </Mono>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </section>
  );
}
