"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import {
  Button,
  Chip,
  EmptyState,
  Icon,
  LoadMore,
  Skeleton,
  useCursorPagination,
} from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { toSegments } from "@/lib/masked-text";
import { disputeHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { listCompanyDisputes, lookupCompany, type CompanyLookup, type DisputeCard } from "../api";
import { claimCounts, countRows, stateOf, statusOf } from "../rules";
import { Masked, Section, StatsGrid, TierChip } from "./parts";

type State =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "limited" }
  | { status: "error" }
  | { status: "ready"; facts: CompanyLookup };

/**
 * One delivery company (`/delivery?company=<code>`): its name and website, the evidence state of
 * the claims against it as a delivery company and their counts (`POST /lookup/carrier`), its
 * delivery stats from orders the buyers confirmed (or "not enough data yet"), and its public
 * disputes (masked copies only, the buyer is "Acheteur"). "Signaler cette société" opens the claim
 * window on a company. Never an agent: individual delivery agents are not public.
 */
export function CompanyView({ code }: { code: string }) {
  const t = useTranslations("delivery");
  const [state, setState] = useState<State>({ status: "loading" });
  const [round, setRound] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    lookupCompany(code, controller.signal).then(
      (facts) => setState({ status: "ready", facts }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const status = error instanceof ApiError ? error.status : 0;
        setState({
          status: status === 404 ? "missing" : status === 429 ? "limited" : "error",
        });
      },
    );
    return () => controller.abort();
  }, [code, round]);

  const back = (
    <Link
      href={ROUTES.delivery}
      className="inline-flex items-center gap-1.5 self-start text-[13.5px] font-semibold text-muted hover:text-text"
    >
      <Icon name="arrowLeft" size={14} strokeWidth={2.4} className="rtl:rotate-180" />
      {t("company.back")}
    </Link>
  );

  if (state.status === "loading") {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        {back}
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-40 rounded-lg" />
      </div>
    );
  }
  if (state.status !== "ready") {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <EmptyState
          align="start"
          title={t(`company.${state.status}`)}
          action={
            state.status === "missing" ? undefined : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setState({ status: "loading" });
                  setRound((n) => n + 1);
                }}
              >
                {t("retry")}
              </Button>
            )
          }
        />
      </div>
    );
  }

  const facts = state.facts;
  const claims = facts.claims_as_delivery;
  return (
    <div className="flex flex-col gap-7" data-testid="delivery-company" data-company={code}>
      {back}
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-line bg-panel p-[22px] tl-glass">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="m-0 text-[12px] font-bold tracking-[0.12em] text-red-text uppercase">
            {t("company.eyebrow")}
          </p>
          <h1 className="m-0 font-display text-[28px] leading-[1.1] font-semibold tracking-[-0.02em]">
            {facts.display}
          </h1>
          <p className="m-0 max-w-[620px] text-[13.5px] leading-[1.5] text-muted">
            {t("company.note")}
          </p>
        </div>
        <Button asChild size="lg">
          <Link href={{ pathname: ROUTES.newClaim, query: { about: "company" } }}>
            <Icon name="flag" size={16} strokeWidth={2.2} />
            {t("company.report")}
          </Link>
        </Button>
      </header>

      {claims ? <ClaimsFacts claims={claims} /> : null}

      <Section id="delivery-stats" label={t("company.statsLabel")}>
        {facts.delivery_stats ? (
          <>
            <StatsGrid stats={facts.delivery_stats} />
            <p className="m-0 text-[12.5px] text-faint">{t("stats.source")}</p>
          </>
        ) : (
          <p className="m-0 text-[13px] text-muted">{t("stats.fewShort")}</p>
        )}
      </Section>

      <CompanyDisputes code={code} />
    </div>
  );
}

function ClaimsFacts({ claims }: { claims: NonNullable<CompanyLookup["claims_as_delivery"]> }) {
  const t = useTranslations("delivery");
  const words = useLookupWords();
  const counts = claimCounts(claims);
  const types = countRows(claims.by_type);
  const outcomes = countRows(claims.by_outcome);
  return (
    <Section
      id="delivery-claims"
      label={t("company.claimsLabel")}
      extra={<TierChip claims={claims} />}
    >
      <dl className="m-0 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line2 bg-line2">
        {(
          [
            ["reviewed", counts.reviewed],
            ["review", counts.review],
            ["final", counts.final],
          ] as const
        ).map(([key, n]) => (
          <div key={key} className="min-w-0 bg-bg px-3 py-2.5">
            <dt className="text-[12px] text-muted">{t(`claims.${key}`)}</dt>
            <dd className="m-0 mt-0.5 font-mono text-[15px] font-bold">{n}</dd>
          </div>
        ))}
      </dl>
      {types.length > 0 ? (
        <Rows label={t("claims.byType")} rows={types} word={(c) => words.type(c) ?? c} />
      ) : null}
      {outcomes.length > 0 ? (
        <Rows label={t("claims.byOutcome")} rows={outcomes} word={(c) => words.outcome(c) ?? c} />
      ) : null}
      <p className="m-0 text-[12.5px] text-faint">{t("claims.facts")}</p>
    </Section>
  );
}

function Rows({
  label,
  rows,
  word,
}: {
  label: string;
  rows: [string, number][];
  word: (code: string) => string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-[12.5px] font-semibold text-muted">{label}</p>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {rows.map(([code, n]) => (
          <li
            key={code}
            className="rounded-xs border border-line px-2 py-0.5 text-[12.5px] text-text"
          >
            {word(code)} · <span className="font-mono font-bold">{n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CompanyDisputes({ code }: { code: string }) {
  const t = useTranslations("delivery");
  const fetchPage = useCallback(
    (cursor: string | null, signal: AbortSignal) => listCompanyDisputes(code, cursor, signal),
    [code],
  );
  const list = useCursorPagination<DisputeCard>(fetchPage, {
    key: code,
    getKey: (d) => d.case_number,
  });

  return (
    <Section id="delivery-disputes" label={t("disputes.label")}>
      {list.status === "idle" || list.status === "loading" ? (
        <Skeleton className="h-24 rounded-lg" />
      ) : list.status === "error" ? (
        <EmptyState
          align="start"
          size="sm"
          title={t("disputes.error")}
          action={
            <Button variant="outline" size="sm" onClick={() => void list.reload()}>
              {t("retry")}
            </Button>
          }
        />
      ) : list.items.length === 0 ? (
        <EmptyState align="start" size="sm" title={t("disputes.empty")} />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0" data-testid="delivery-disputes">
          {list.items.map((d) => (
            <li key={d.case_number}>
              <DisputeRow dispute={d} />
            </li>
          ))}
        </ul>
      )}
      <LoadMore
        pagination={list}
        label={t("disputes.more")}
        loadingLabel={t("disputes.loading")}
        errorLabel={t("disputes.error")}
        retryLabel={t("retry")}
      />
    </Section>
  );
}

function DisputeRow({ dispute }: { dispute: DisputeCard }) {
  const t = useTranslations("delivery.disputes");
  const format = useFormatter();
  const words = useLookupWords();
  const state = stateOf(dispute.public_state);
  const status = statusOf(dispute.status);
  const title = toSegments(dispute.title);
  return (
    <Link
      href={disputeHref(dispute.case_number)}
      className="flex flex-col gap-2 rounded-lg border border-line bg-panel px-4 py-3.5 hover:border-line-hi hover:bg-panel2"
    >
      <span className="flex flex-wrap items-center gap-2">
        {state ? (
          <Chip variant={state === "verified" ? "strong" : "neutral"}>{t(`state.${state}`)}</Chip>
        ) : null}
        {status ? <Chip variant="neutral">{t(`status.${status}`)}</Chip> : null}
        <span className="font-mono text-[11.5px] text-faint">{dispute.case_number}</span>
      </span>
      <span className={cn("text-[14.5px] leading-[1.4] font-semibold text-text")}>
        {title.length > 0 ? <Masked segments={title} /> : t("withheld")}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted">
        <span>{t(dispute.claimant.kind === "store" ? "by.store" : "by.buyer")}</span>
        {dispute.type ? <span>{words.type(dispute.type) ?? dispute.type}</span> : null}
        {dispute.outcome ? (
          <span>{words.outcome(dispute.outcome.code) ?? dispute.outcome.code}</span>
        ) : null}
        <span className="font-mono text-[11.5px] text-faint">
          {t("moved", {
            date: format.dateTime(new Date(dispute.activity_at), {
              day: "numeric",
              month: "short",
              year: "numeric",
            }),
          })}
        </span>
      </span>
    </Link>
  );
}
