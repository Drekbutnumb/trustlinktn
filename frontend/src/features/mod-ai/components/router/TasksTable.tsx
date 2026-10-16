"use client";

import { useTranslations } from "next-intl";

import { Chip, Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";

import type { AiRouterTask } from "../../api";
import { engineShares, RISK_CHIP } from "../../data";

/** One row per AI task: risk, calls, who answered (stacked bar + numbers), external calls, agreement. */
export function TasksTable({ tasks }: { tasks: AiRouterTask[] }) {
  const t = useTranslations("modAi.router");
  const format = useFormatter();
  const pct = (v: number | null | undefined) =>
    v == null ? "—" : format.number(v, { style: "percent", maximumFractionDigits: 0 });
  return (
    <table
      className="w-full min-w-[760px] border-collapse text-[12.5px]"
      data-testid="ai-router-tasks"
    >
      <thead>
        <tr className="border-b border-line2 font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
          <th className="px-4 py-2.5 text-start font-medium">{t("col.task")}</th>
          <th className="px-2 py-2.5 text-start font-medium">{t("col.risk")}</th>
          <th className="px-2 py-2.5 text-end font-medium">{t("col.calls")}</th>
          <th className="px-2 py-2.5 text-start font-medium">{t("col.engines")}</th>
          <th className="px-2 py-2.5 text-end font-medium">{t("col.teacher")}</th>
          <th className="px-2 py-2.5 text-end font-medium">{t("col.saved")}</th>
          <th className="px-2 py-2.5 text-end font-medium">{t("col.agreement")}</th>
          <th className="px-4 py-2.5 text-start font-medium">{t("col.trusted")}</th>
        </tr>
      </thead>
      <tbody>
        {tasks.map((task) => {
          const shares = engineShares(task.engines);
          return (
            <tr
              key={task.task}
              className="border-b border-line2 last:border-b-0"
              data-testid="ai-router-task"
            >
              <td className="px-4 py-2.5">
                <Mono className="font-semibold text-text">{task.task}</Mono>
                {t.has(`taskNames.${task.task}` as "taskNames.help_answer") ? (
                  <span className="block text-[11.5px] text-muted">
                    {t(`taskNames.${task.task}` as "taskNames.help_answer")}
                  </span>
                ) : null}
              </td>
              <td className="px-2 py-2.5">
                {task.risk ? (
                  <Chip variant={RISK_CHIP[task.risk]}>{t(`risk.${task.risk}`)}</Chip>
                ) : (
                  "—"
                )}
              </td>
              <td className="px-2 py-2.5 text-end">
                <Mono className="font-semibold">{task.calls}</Mono>
              </td>
              <td className="px-2 py-2.5">
                {task.calls ? (
                  <span className="flex flex-col gap-1">
                    <span
                      aria-hidden
                      className="flex h-2 w-40 gap-[2px] overflow-hidden rounded-bar bg-line2"
                    >
                      {shares
                        .filter((s) => s.n > 0)
                        .map((s) => (
                          <span
                            key={s.id}
                            className="h-full"
                            style={{ width: `${s.share * 100}%`, background: s.color }}
                          />
                        ))}
                    </span>
                    <span className="font-mono text-[11px] text-muted">
                      {shares.map((s) => [t(`enginesShort.${s.id}`), s.n].join(" ")).join(" · ")}
                    </span>
                  </span>
                ) : (
                  <span className="text-faint">{t("noCalls")}</span>
                )}
              </td>
              <td className="px-2 py-2.5 text-end">
                <Mono>{task.teacher_calls}</Mono>
              </td>
              <td className="px-2 py-2.5 text-end">
                <Mono>{task.saved_calls}</Mono>
              </td>
              <td className="px-2 py-2.5 text-end">
                <Mono>{pct(task.agreement)}</Mono>
                {task.compared ? (
                  <span className="block font-mono text-[10.5px] text-faint">
                    {task.agreed}/{task.compared}
                  </span>
                ) : null}
              </td>
              <td className="px-4 py-2.5">
                {task.risk === "medium" ? (
                  <Chip variant={task.local_trusted ? "green" : "neutral"} dot>
                    {task.local_trusted ? t("trustedYes") : t("trustedNo")}
                  </Chip>
                ) : (
                  <span className="text-faint">—</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
