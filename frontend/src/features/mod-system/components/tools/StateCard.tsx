"use client";

import { useTranslations } from "next-intl";

import { Icon, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";

import { getStats } from "../../api";
import { ErrorLine, Panel } from "../common";
import { useLoad } from "../hooks";

/** The counters the platform's background work answers for (from `GET /admin/stats`). */
const QUEUES = [
  { stat: "jobs_failing", state: "failing", tone: "red" },
  { stat: "jobs_waiting", state: "waiting", tone: "warn" },
  { stat: "jobs_parked", state: "parked", tone: "muted" },
  { stat: "evidence_failed", state: null, tone: "red" },
] as const;

/** "État des files": what waits in the background, each number opening its list. */
export function StateCard({ onOpenJobs }: { onOpenJobs: (state: string) => void }) {
  const t = useTranslations("modSystem.tools.state");
  const stats = useLoad(getStats, "stats");
  const q = stats.data?.queues;
  return (
    <Panel
      label={t("k")}
      data-testid="tools-state"
      actions={
        <button
          type="button"
          onClick={stats.reload}
          aria-label={t("refresh")}
          className="grid size-7 place-items-center rounded-md border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
        >
          <Icon name="refresh" size={14} />
        </button>
      }
    >
      {stats.error && !stats.data ? <ErrorLine error={stats.error} /> : null}
      {!q && !stats.error ? <Skeleton className="h-20 rounded-md" /> : null}
      {q ? (
        <div className="grid grid-cols-2 gap-2">
          {QUEUES.map((x) => {
            const n = q[x.stat];
            const body = (
              <>
                <span className="block font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  {t(x.stat)}
                </span>
                <span
                  className={cn(
                    "block font-display text-[24px] font-bold",
                    n > 0 && x.tone === "red" && "text-red-text",
                    n > 0 && x.tone === "warn" && "text-warn-text",
                  )}
                >
                  {n}
                </span>
              </>
            );
            return x.state ? (
              <button
                key={x.stat}
                type="button"
                onClick={() => onOpenJobs(x.state)}
                className="rounded-lg border border-line bg-panel2/40 px-3 py-2 text-start text-text hover:border-line-hi"
              >
                {body}
              </button>
            ) : (
              <div key={x.stat} className="rounded-lg border border-line bg-panel2/40 px-3 py-2">
                {body}
              </div>
            );
          })}
        </div>
      ) : null}
      {stats.data ? (
        <p className="m-0 mt-2 text-[12px] text-muted">
          {t("sanctions", { n: stats.data.active_sanctions })}
        </p>
      ) : null}
    </Panel>
  );
}
