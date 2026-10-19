"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Chip, Mono, Skeleton } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { getPrecision, type FindingKind, type FindingPrecision as Precision } from "../api";
import {
  CHECK_CODES,
  DEFAULT_DAYS,
  PRECISION_DAYS,
  isKnownState,
  kindGroup,
  sortKinds,
} from "../data";

type Loaded = { days: number; data: Precision | null; error: boolean; absent?: boolean };

export function FindingPrecision() {
  const t = useTranslations("modFindings.precision");
  const format = useFormatter();
  const [days, setDays] = useState<number>(DEFAULT_DAYS);
  const [round, setRound] = useState(0);
  const [state, setState] = useState<Loaded | null>(null);

  useEffect(() => {
    const c = new AbortController();
    getPrecision(days, c.signal).then(
      (data) => setState({ days, data, error: false }),
      (err: unknown) => {
        if (c.signal.aborted) return;
        const absent = err instanceof ApiError && err.status === 404;
        setState({ days, data: null, error: !absent, absent });
      },
    );
    return () => c.abort();
  }, [days, round]);

  const p = state?.days === days ? state.data : null;
  if (state?.absent) return null;
  const percent = (n: number | null | undefined) =>
    n == null ? "—" : format.number(n, { style: "percent", maximumFractionDigits: 0 });

  return (
    <section aria-labelledby="ai-findings-title" data-testid="ai-finding-precision">
      <div className="flex flex-wrap items-center gap-2.5">
        <h3
          id="ai-findings-title"
          className="m-0 font-mono text-[10.5px] font-bold tracking-[0.14em] text-muted uppercase"
        >
          {t("title")}
        </h3>
        <span className="h-px flex-1 bg-line2" aria-hidden />
        <span role="group" aria-label={t("daysLabel")} className="inline-flex gap-1">
          {PRECISION_DAYS.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={days === n}
              onClick={() => setDays(n)}
              className={cn(
                "h-6 rounded-full border px-2 font-mono text-[11px]",
                days === n
                  ? "border-line-hi bg-panel2 font-bold text-text"
                  : "border-line2 bg-transparent text-muted hover:text-text",
              )}
            >
              {t("days", { n })}
            </button>
          ))}
        </span>
      </div>
      <div className="mt-3 rounded-xl border border-line2 bg-panel p-4">
        <p className="m-0 text-[12.5px] text-muted">{t("sub")}</p>
        {state?.error && state.days === days ? (
          <p className="m-0 mt-3 flex flex-wrap items-center gap-2 text-[13px] text-red-text">
            {t("failed")}
            <Button size="sm" variant="outline" onClick={() => setRound((r) => r + 1)}>
              {t("retry")}
            </Button>
          </p>
        ) : !p ? (
          <Skeleton className="mt-3 h-24 w-full rounded-lg" />
        ) : p.right + p.wrong === 0 ? (
          <p className="m-0 mt-3 text-[13px] text-muted" data-testid="ai-finding-precision-empty">
            {t("empty")}
          </p>
        ) : (
          <>
            <dl className="m-0 mt-3 grid grid-cols-3 gap-2 text-[12.5px] max-[520px]:grid-cols-1">
              <div className="rounded-lg border border-line2 bg-input px-3 py-2">
                <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                  {t("total")}
                </dt>
                <dd
                  className="m-0 mt-0.5 font-display text-[22px] font-bold"
                  data-testid="ai-finding-precision-total"
                >
                  {percent(p.precision)}
                </dd>
              </div>
              <div className="rounded-lg border border-line2 bg-input px-3 py-2">
                <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                  {t("verdictsLabel")}
                </dt>
                <dd className="m-0 mt-0.5 font-display text-[16px] font-bold">
                  {t("verdicts", { right: p.right, wrong: p.wrong })}
                </dd>
              </div>
              <div className="rounded-lg border border-line2 bg-input px-3 py-2">
                <dt className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                  {t("claimsLabel")}
                </dt>
                <dd className="m-0 mt-0.5 font-display text-[16px] font-bold">
                  {t("claims", { n: p.claims })}
                </dd>
              </div>
            </dl>
            <ul className="m-0 mt-3 flex list-none flex-col p-0" data-testid="ai-finding-kinds">
              {sortKinds(p.kinds).map((k) => (
                <KindRow key={`${k.kind}:${k.state ?? ""}`} k={k} percent={percent(k.precision)} />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function KindRow({ k, percent }: { k: FindingKind; percent: string }) {
  const t = useTranslations("modFindings.precision");
  const codes = useTranslations("modClaims.codes");
  const group = kindGroup(k);
  const known = k.source === "check" && (CHECK_CODES as readonly string[]).includes(k.code ?? "");
  const share = k.precision ?? 0;
  return (
    <li
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-line2 py-2 last:border-b-0"
      data-testid="ai-finding-kind"
      data-kind={k.kind}
    >
      <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px]">
        <Chip variant="neutral">{t(`groups.${group}` as "groups.checks")}</Chip>
        {known ? (
          <strong>{codes(`checks.${k.code}` as "checks.target_in_evidence")}</strong>
        ) : (
          <Mono className="text-[12px]">{k.code ?? t("freeText")}</Mono>
        )}
        {isKnownState(k.state) ? (
          <span className="text-[12px] text-muted">{t(`states.${k.state}`)}</span>
        ) : null}
      </span>
      <span className="font-mono text-[12px] tabular-nums">
        <strong>{percent}</strong>{" "}
        <span className="text-muted">{t("row", { right: k.right, total: k.right + k.wrong })}</span>
      </span>
      <span
        className="col-span-2 h-1 overflow-hidden rounded-full bg-line2"
        role="presentation"
        aria-hidden
      >
        <span className="block h-full rounded-full bg-green" style={{ width: `${share * 100}%` }} />
      </span>
    </li>
  );
}
