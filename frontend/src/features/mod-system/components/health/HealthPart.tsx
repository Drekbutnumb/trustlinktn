"use client";

import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";

import { Chip, Icon, Mono, Skeleton } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { CLIENT_ERROR_CONTEXTS, type ClientErrorContext } from "@/lib/api";
import { cn } from "@/lib/utils";

import { getHealthMetrics, type HealthPanel } from "../../api";
import {
  aiLine,
  bars,
  HEALTH_REFRESH_MS,
  lastMinute,
  latencyOf,
  minutesText,
  ratePerMinute,
  shortRoute,
  WORKER_COMMAND,
  workerTone,
  type HealthTile,
  type Latency,
} from "../../health-data";
import { Ago, CopyId, ErrorLine, Panel } from "../common";
import { useLoad } from "../hooks";

export function HealthPart() {
  const t = useTranslations("modSystem.health");
  const load = useLoad(getHealthMetrics, "health");
  const { reload } = load;
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, HEALTH_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [reload]);
  const data = load.data;

  return (
    <div className="flex flex-col gap-4" data-testid="system-health">
      <Panel
        label={t("k")}
        actions={
          <button
            type="button"
            onClick={reload}
            aria-label={t("refresh")}
            className="grid size-7 place-items-center rounded-md border-0 bg-transparent text-muted hover:bg-panel2 hover:text-text"
            data-testid="health-refresh"
          >
            <Icon name="refresh" size={14} />
          </button>
        }
      >
        <p className="m-0 text-[13px] text-muted">{t("lead")}</p>
        {load.error && !data ? <ErrorLine error={load.error} className="mt-3" /> : null}
        {!data && !load.error ? <Skeleton className="mt-3 h-28 rounded-md" /> : null}
        {data ? <Tiles data={data} /> : null}
      </Panel>
      {data ? (
        <>
          <Chart data={data} />
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-4 max-[1100px]:grid-cols-1">
            <Routes data={data} />
            <ClientErrors data={data} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function Tile({
  id,
  label,
  value,
  sub,
  tone,
}: {
  id: HealthTile;
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "red" | "green";
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border bg-panel2 px-3 py-2.5",
        tone === "red" ? "border-red-line" : "border-line",
      )}
      data-testid={`health-tile-${id}`}
      data-tone={tone ?? "neutral"}
    >
      <span className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
        {tone ? (
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", tone === "red" ? "bg-red" : "bg-green")}
          />
        ) : null}
        {label}
      </span>
      <span
        className={cn(
          "mt-0.5 block truncate font-display text-[22px] leading-tight font-bold",
          tone === "red" ? "text-red-text" : "text-text",
        )}
      >
        {value}
      </span>
      {sub ? <span className="block truncate text-[12px] text-muted">{sub}</span> : null}
    </div>
  );
}

function useLatency() {
  const t = useTranslations("modSystem.health.latency");
  return (l: Latency) => (l.kind === "none" ? t("none") : t(l.kind, { ms: l.ms }));
}

function Tiles({ data }: { data: HealthPanel }) {
  const t = useTranslations("modSystem.health");
  const latency = useLatency();
  const { traffic, worker, outbox, ai } = data;
  const tone = workerTone(worker);
  const line = aiLine(ai);
  const oldest = minutesText(outbox.oldest_waiting_seconds);
  return (
    <div
      className="mt-3 grid grid-cols-4 gap-2 max-[1100px]:grid-cols-2"
      data-testid="health-tiles"
    >
      <Tile
        id="rate"
        label={t("tiles.rate")}
        value={ratePerMinute(traffic.total, traffic.window_minutes)}
        sub={t("tiles.rateSub", {
          last: lastMinute(traffic.per_minute),
          n: traffic.window_minutes,
        })}
      />
      <Tile
        id="errors"
        label={t("tiles.errors")}
        value={traffic.errors_5xx}
        sub={t("tiles.errorsSub", { total: traffic.total })}
        tone={traffic.errors_5xx ? "red" : undefined}
      />
      <Tile
        id="p95"
        label={t("tiles.p95")}
        value={latency(latencyOf(traffic.p95_ms, traffic.buckets_ms, traffic.total))}
        sub={t("tiles.p50", {
          p50: latency(latencyOf(traffic.p50_ms, traffic.buckets_ms, traffic.total)),
        })}
      />
      <Tile
        id="client"
        label={t("tiles.client")}
        value={data.client_errors.last_24h}
        sub={t("tiles.clientSub")}
        tone={data.client_errors.last_24h ? "red" : undefined}
      />
      <Tile
        id="worker"
        label={t("tiles.worker")}
        value={
          tone === "never"
            ? t("tiles.workerNever")
            : t(tone === "ok" ? "tiles.workerOk" : "tiles.workerSilent", {
                s: worker.seconds_ago ?? 0,
              })
        }
        sub={
          tone === "ok" ? (
            t("tiles.workerSub", { n: worker.silent_after_seconds })
          ) : (
            <Mono className="text-[11px]">{WORKER_COMMAND}</Mono>
          )
        }
        tone={tone === "ok" ? "green" : "red"}
      />
      <Tile
        id="outbox"
        label={t("tiles.outbox")}
        value={outbox.waiting}
        sub={
          oldest === null
            ? t("tiles.outboxFailing", { failing: outbox.failing })
            : t("tiles.outboxOldest", { failing: outbox.failing, minutes: oldest })
        }
        tone={outbox.failing ? "red" : undefined}
      />
      <Tile
        id="ai"
        label={t("tiles.ai")}
        value={
          line === "external"
            ? t("tiles.aiExternal", { provider: ai.provider ?? "" })
            : t(line === "off" ? "tiles.aiOff" : "tiles.aiInternal")
        }
        sub={t("tiles.aiSub", { n: ai.configured.length })}
      />
    </div>
  );
}

function Chart({ data }: { data: HealthPanel }) {
  const t = useTranslations("modSystem.health.chart");
  const format = useFormatter();
  const rows = bars(data.traffic.per_minute);
  return (
    <Panel label={t("k", { n: data.traffic.window_minutes })} data-testid="health-chart">
      <div
        role="img"
        aria-label={t("aria", { total: data.traffic.total, errors: data.traffic.errors_5xx })}
        className="flex h-24 items-end gap-[2px] border-b border-line2"
      >
        {rows.map((b) => (
          <span
            key={b.at}
            title={t("bar", {
              time: format.dateTime(new Date(b.at), { timeStyle: "short" }),
              count: b.count,
              errors: b.errors,
            })}
            className="relative flex min-w-0 flex-1 flex-col justify-end"
            style={{ height: "100%" }}
          >
            <span
              className="block w-full rounded-t-[2px] bg-line-hi"
              style={{ height: `${b.height}%` }}
            >
              {b.errorHeight ? (
                <span
                  className="block w-full rounded-t-[2px] bg-red"
                  style={{
                    height: `${Math.round((b.errorHeight / Math.max(b.height, 1)) * 100)}%`,
                  }}
                />
              ) : null}
            </span>
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] text-faint">
        <span>{t("start", { n: data.traffic.window_minutes })}</span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-[2px] bg-red" />
          {t("errors")}
        </span>
        <span>{t("now")}</span>
      </div>
    </Panel>
  );
}

function Routes({ data }: { data: HealthPanel }) {
  const t = useTranslations("modSystem.health.routes");
  const latency = useLatency();
  const { routes, buckets_ms } = data.traffic;
  return (
    <Panel label={t("k")} data-testid="health-routes">
      {routes.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full table-fixed border-collapse text-[12.5px]">
            <thead>
              <tr className="text-start font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                <th className="py-1.5 pe-2 text-start font-normal">{t("route")}</th>
                <th className="w-[76px] px-2 py-1.5 text-end font-normal">{t("count")}</th>
                <th className="w-[48px] px-2 py-1.5 text-end font-normal">{t("errors")}</th>
                <th className="w-[84px] px-2 py-1.5 text-end font-normal">{t("p50")}</th>
                <th className="w-[92px] py-1.5 ps-2 text-end font-normal">{t("p95")}</th>
              </tr>
            </thead>
            <tbody>
              {routes.map((r) => (
                <tr key={r.route} className="border-t border-line2" data-testid="health-route">
                  <td className="py-1.5 pe-2">
                    <span className="flex min-w-0 items-baseline gap-1.5" dir="ltr" title={r.route}>
                      <Mono className="shrink-0 text-[10.5px] text-muted">
                        {shortRoute(r.route).method}
                      </Mono>
                      <Mono className="truncate text-[12px]">{shortRoute(r.route).path}</Mono>
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-end font-mono">{r.count}</td>
                  <td
                    className={cn(
                      "px-2 py-1.5 text-end font-mono",
                      r.errors_5xx ? "text-red-text" : "text-faint",
                    )}
                  >
                    {r.errors_5xx}
                  </td>
                  <td className="px-2 py-1.5 text-end font-mono whitespace-nowrap">
                    {latency(latencyOf(r.p50_ms, buckets_ms, r.count))}
                  </td>
                  <td className="py-1.5 ps-2 text-end font-mono whitespace-nowrap">
                    {latency(latencyOf(r.p95_ms, buckets_ms, r.count))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function ClientErrors({ data }: { data: HealthPanel }) {
  const t = useTranslations("modSystem.health.clientErrors");
  const rows = data.client_errors.recent;
  return (
    <Panel label={t("k")} data-testid="health-client-errors">
      {rows.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">{t("empty")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {rows.map((e) => (
            <li key={e.id} className="border-t border-line2 pt-2.5 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <Chip variant="neutral" size="sm">
                  {t(e.source === "app" ? "app" : "web")}
                </Chip>
                <Mono className="text-[11px] text-muted">
                  {t(`contexts.${contextOf(e.context)}`)}
                </Mono>
                <span className="flex-1" />
                <Ago at={e.at} />
              </div>
              <p className="m-0 mt-1 font-mono text-[12px] break-words text-text" dir="ltr">
                {e.message}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
                {e.route ? (
                  <Mono className="text-[11.5px]" dir="ltr">
                    {e.route}
                  </Mono>
                ) : null}
                {e.request_id ? (
                  <span className="inline-flex items-center gap-1">
                    {t("request")}
                    <CopyId id={e.request_id} />
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function contextOf(value: string): ClientErrorContext | "other" {
  return (CLIENT_ERROR_CONTEXTS as readonly string[]).includes(value)
    ? (value as ClientErrorContext)
    : "other";
}
