"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { Button, EmptyState, Icon, LoadMore, Skeleton, useCursorPagination } from "@/components/ui";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { useLookupWords } from "@/lib/lookups";
import { toSegments } from "@/lib/masked-text";
import { disputeHref, ROUTES } from "@/lib/routes";

import { listCompanyDisputes, lookupCompany, type CompanyLookup, type DisputeCard } from "../api";
import { claimCounts, countRows, stateOf, statusOf } from "../rules";
import { Eyebrow, Kpi, KpiStrip, Masked, Pill, Section, StatsGrid } from "./parts";

type State =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "limited" }
  | { status: "error" }
  | { status: "ready"; facts: CompanyLookup };

/** One document column, as the other public pages (the list alone stays full width). */
const COLUMN = "mx-auto flex w-full max-w-[920px] flex-col";

/**
 * One delivery company (`/delivery?company=<code>`), one document column: its name, the claims
 * against it as a delivery company (`POST /lookup/carrier`: reviewed by a moderator, under review,
 * under final review, then by type, state and outcome), its delivery stats from orders the buyers
 * confirmed (or "not enough data yet"), and its public disputes (masked copies only, the buyer is
 * "Acheteur"). "Signaler cette société" opens the claim window on a company. Never an agent:
 * individual delivery agents are not public.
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
      <div className={`${COLUMN} gap-4`} aria-busy="true">
        {back}
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-40 rounded-lg" />
      </div>
    );
  }
  if (state.status !== "ready") {
    return (
      <div className={`${COLUMN} gap-4`}>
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
    <div className={`${COLUMN} gap-8`} data-testid="delivery-company" data-company={code}>
      {back}
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-line bg-panel p-[22px] tl-glass">
        <div className="flex min-w-0 flex-col gap-2.5">
          <Eyebrow line={false}>{t("company.eyebrow")}</Eyebrow>
          <h1 className="m-0 font-display text-[28px] leading-[1.1] font-semibold tracking-[-0.02em]">
            {facts.display}
          </h1>
          <p className="m-0 max-w-[560px] text-[13.5px] leading-[1.5] text-muted">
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
            {facts.delivery_stats.enough_data ? (
              <p className="m-0 text-[13px] leading-[1.45] text-muted">{t("stats.source")}</p>
            ) : null}
          </>
        ) : (
          <p className="m-0 text-[13px] text-muted">{t("stats.fewShort")}</p>
        )}
      </Section>

      <CompanyDisputes code={code} />
    </div>
  );
}

/**
 * The claims against the company: three counts by where they stand (the same ones as its card in
 * the list), then by type, state and outcome, or one line when nothing is on record.
 */
function ClaimsFacts({ claims }: { claims: NonNullable<CompanyLookup["claims_as_delivery"]> }) {
  const t = useTranslations("delivery");
  const words = useLookupWords();
  const counts = claimCounts(claims);
  const types = countRows(claims.by_type);
  const states = countRows(claims.by_status);
  const outcomes = countRows(claims.by_outcome);
  const stateWord = (code: string) => {
    const status = statusOf(code);
    return status ? t(`disputes.status.${status}`) : code;
  };
  return (
    <Section id="delivery-claims" label={t("company.claimsLabel")}>
      {counts.total === 0 ? (
        <p className="m-0 text-[13px] text-muted">{t("claims.none")}</p>
      ) : (
        <>
          <KpiStrip cols={3} testId="delivery-claims-counts">
            <Kpi
              label={t("claims.reviewed")}
              value={counts.reviewed}
              sub={counts.reviewed > 0 ? t("claims.reviewedSub") : undefined}
            />
            <Kpi label={t("claims.review")} value={counts.review} sub={t("claims.reviewSub")} />
            <Kpi label={t("claims.final")} value={counts.final} sub={t("claims.finalSub")} />
          </KpiStrip>
          {types.length > 0 ? (
            <Rows label={t("claims.byType")} rows={types} word={(c) => words.type(c) ?? c} />
          ) : null}
          {states.length > 0 ? (
            <Rows label={t("claims.byStatus")} rows={states} word={stateWord} />
          ) : null}
          {outcomes.length > 0 ? (
            <Rows
              label={t("claims.byOutcome")}
              rows={outcomes}
              word={(c) => words.outcome(c) ?? c}
            />
          ) : null}
          <p className="m-0 text-[13px] leading-[1.45] text-muted">{t("claims.facts")}</p>
        </>
      )}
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
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="m-0 min-w-[84px] text-[13px] font-semibold text-text">{label}</p>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {rows.map(([code, n]) => (
          <li key={code} className="flex">
            <Pill>
              <span className="text-text">{word(code)}</span>
              <span aria-hidden> · </span>
              <span className="font-mono font-bold text-text">{n}</span>
            </Pill>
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
        <p className="m-0 text-[13px] text-muted">{t("disputes.empty")}</p>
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
      className="flex flex-col gap-2.5 rounded-lg border border-line bg-panel px-4 py-3.5 hover:border-line-hi hover:bg-panel2"
    >
      <span className="flex flex-wrap items-center gap-2">
        {state ? <Pill>{t(`state.${state}`)}</Pill> : null}
        {status ? (
          <Pill dot={status === "resolved_by_agreement" ? "var(--green)" : null}>
            {t(`status.${status}`)}
          </Pill>
        ) : null}
        <span className="font-mono text-[12px] text-muted">{dispute.case_number}</span>
      </span>
      <span className="text-[15px] leading-[1.4] font-semibold text-text">
        {title.length > 0 ? <Masked segments={title} /> : t("withheld")}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
        <span>{t(dispute.claimant.kind === "store" ? "by.store" : "by.buyer")}</span>
        {dispute.type ? <span>{words.type(dispute.type) ?? dispute.type}</span> : null}
        {dispute.outcome ? (
          <span>{words.outcome(dispute.outcome.code) ?? dispute.outcome.code}</span>
        ) : null}
        <span className="font-mono text-[12px]">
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
