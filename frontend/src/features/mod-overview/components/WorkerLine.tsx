"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";

import type { WorkerState } from "../api";
import { SYSTEM_HEALTH_HREF, WORKER_COMMAND } from "../data";
import type { Slot } from "../hooks";

export function WorkerLine({ worker }: { worker: Slot<WorkerState | null> }) {
  const t = useTranslations("modOverview.worker");
  if (worker.state !== "ready" || !worker.data || !worker.data.silent) return null;
  const w = worker.data;
  return (
    <p
      role="alert"
      className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-red-line bg-red-bg px-4 py-2.5 text-[13px] text-red-text"
      data-testid="overview-worker-silent"
    >
      <Icon name="alert" size={15} />
      <span className="font-semibold">
        {w.last_seen_at ? t("silent", { s: w.seconds_ago ?? 0 }) : t("never")}
      </span>
      <span className="text-text">
        {t("how")} <Mono className="text-[12px]">{WORKER_COMMAND}</Mono>
      </span>
      <span className="flex-1" />
      <Link
        href={SYSTEM_HEALTH_HREF}
        className="text-[12px] font-bold text-text no-underline hover:underline"
        data-testid="overview-worker-open"
      >
        {t("open")} ›
      </Link>
    </p>
  );
}
