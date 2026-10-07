"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  EmptyState,
  Icon,
  LoadMore,
  SegmentedSwitch,
  toast,
  useCursorPagination,
} from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { cn } from "@/lib/utils";

import { decideReport, getReportCase, listReports, removeProduct, type MarketReport } from "../api";
import {
  REPORT_STATUSES,
  TARGET_FILTERS,
  caseKey,
  decisionForKey,
  decisionsFor,
  matches,
  moveCursor,
  nextAfter,
  shownStatus,
  targetOf,
  type CaseFacts,
  type DecisionDef,
  type ReportStatus,
  type TargetFilter,
} from "../data";
import { DecisionBar } from "./DecisionBar";
import { DecisionDialog } from "./DecisionDialog";
import {
  CaseSkeleton,
  Denied,
  ErrorLine,
  RowsSkeleton,
  isForbidden,
  useErrorText,
  useNow,
  useStatusWord,
} from "./parts";
import { FilterChip, QueuePanel } from "./Queue";
import { kindOf, ReportCase } from "./ReportCase";
import { ReportRow } from "./Rows";
import { useQueueKeys } from "./useQueueKeys";

/** Open reports by type, for the chips (from the summary the screen keeps). */
export interface OpenCounts {
  all: number;
  product: number;
  pcomment: number;
  more: boolean;
}

type Loaded = { key: string; item: MarketReport | null; error: unknown };

/**
 * "Signalements": the queue of reported products and comments (oldest report first; the history
 * newest decision first), the opened case with every report, the decisions with a written reason.
 * After a decision: a toast with what changed, the queues asked again, the next case opened.
 */
export function ReportsPart({
  status,
  filter,
  openKey,
  wide,
  counts,
  onOpenKey,
  onQuery,
  onChanged,
  onHelp,
  round,
}: {
  status: ReportStatus;
  filter: TargetFilter;
  openKey: string | null;
  wide: boolean;
  counts: OpenCounts | null;
  onOpenKey: (key: string | null) => void;
  onQuery: (patch: Record<string, string | null>) => void;
  onChanged: () => void;
  onHelp: () => void;
  /** Bumped by the screen's "Actualiser". */
  round: number;
}) {
  const t = useTranslations("modMarket");
  const errorText = useErrorText();
  const word = useStatusWord();
  const now = useNow();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DecisionDef | null>(null);
  const [caseRound, setCaseRound] = useState(0);

  const list = useCursorPagination<MarketReport>(
    (next, signal) =>
      listReports({ status, target: filter === "all" ? null : filter, cursor: next }, signal),
    { key: `${status}:${filter}:${round}`, getKey: (r) => caseKey(r.target_type, r.target_id) },
  );
  const rows = useMemo(
    () =>
      list.items.filter((r) =>
        matches(q, [
          r.product_name,
          r.store_name,
          r.body,
          r.author?.display_name,
          ...r.reasons.map((x) => x.label),
        ]),
      ),
    [list.items, q],
  );
  const keys = useMemo(() => rows.map((r) => caseKey(r.target_type, r.target_id)), [rows]);
  const current = openKey ?? (wide ? (keys[0] ?? null) : null);
  const cursorKey = cursor && keys.includes(cursor) ? cursor : current;

  // the opened case, asked on its own (every report, any state); the row shows meanwhile
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!current) return;
    const [target, id] = current.split(":");
    const tt = targetOf(target);
    if (!tt || !id) return;
    const c = new AbortController();
    getReportCase(tt, id, c.signal).then(
      (item) => setLoaded({ key: current, item, error: null }),
      (error: unknown) => {
        if (!c.signal.aborted) setLoaded({ key: current, item: null, error });
      },
    );
    return () => c.abort();
  }, [current, caseRound]);
  const fetched = loaded?.key === current ? loaded : null;
  const rowItem = list.items.find((r) => caseKey(r.target_type, r.target_id) === current) ?? null;
  const item = fetched?.item ?? (fetched?.error ? null : rowItem);
  const facts: CaseFacts | null = item
    ? {
        kind: item.target_type,
        status: item.status,
        openReports: item.reports.filter((r) => r.status === "open").length,
        canDecide: item.can_decide,
        removedBy: item.removed_by ?? null,
        authorDeleted: item.author_deleted ?? false,
      }
    : null;
  const defs = decisionsFor(facts);

  // the keyboard's cursor stays in view
  useEffect(() => {
    document
      .querySelector('[data-testid="report-row"][data-cursor="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [cursorKey]);

  useQueueKeys({
    enabled: dialog === null,
    onNav: (action) => {
      if (action === "next" || action === "prev") {
        const i = moveCursor(
          keys.length,
          keys.indexOf(cursorKey ?? ""),
          action === "next" ? 1 : -1,
        );
        setCursor(keys[i] ?? null);
      } else if (action === "open") {
        if (cursorKey) onOpenKey(cursorKey);
      } else if (action === "back") {
        onOpenKey(null);
      } else if (action === "filter") {
        input.current?.focus();
      } else if (action === "refresh") {
        list.reload();
        setCaseRound((n) => n + 1);
      } else if (action === "help") {
        onHelp();
      }
    },
    onKey: (key) => {
      const def = decisionForKey(facts, key);
      if (!def) return false;
      setDialog(def);
      return true;
    },
  });

  const submit = async (def: DecisionDef, reason: string) => {
    if (!item) return;
    let fact: string;
    if (def.id === "takeDown") {
      const out = await removeProduct(item.target_id, reason);
      fact = t("done.product", {
        name: item.product_name,
        from: word(item.status),
        to: word(out.status),
      });
    } else {
      const out = await decideReport(item.target_type, item.target_id, {
        action: def.id as "remove" | "hide" | "restore" | "dismiss",
        reason: reason || null,
      });
      fact = t("done.report", {
        what: t(`kind.${kindOf(item)}`),
        // an author's own delete reads as such, not as a moderator's removal
        from: word(out.previous_status === item.status ? shownStatus(item) : out.previous_status),
        to: word(out.status),
        n: out.reports_closed,
      });
    }
    toast.success(t(`decisions.${def.id}.done`), { description: fact });
    const next = nextAfter(keys, current);
    setDialog(null);
    refreshModCounts();
    onChanged();
    void list.reload();
    setCaseRound((n) => n + 1);
    onOpenKey(next && next !== current ? next : null);
  };

  const error = list.error;
  const history = status !== "open";
  const count = (f: TargetFilter): string | null => {
    if (status === "open" && counts) {
      const n = f === "all" ? counts.all : counts[f];
      return counts.more ? `${n}+` : String(n);
    }
    if (f !== filter || list.status !== "ready") return null;
    return list.hasMore ? `${list.items.length}+` : String(list.items.length);
  };

  return (
    <div
      className="grid items-start gap-4 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]"
      data-testid="mod-market-reports"
    >
      <QueuePanel
        label={t("list.aria")}
        q={q}
        onQ={setQ}
        inputRef={input}
        className={cn(openKey && "max-lg:hidden")}
        testId="report-queue"
        toolbar={
          <>
            <SegmentedSwitch
              size="sm"
              aria-label={t("list.statusAria")}
              options={REPORT_STATUSES.map((s) => ({ value: s, label: t(`list.status.${s}`) }))}
              value={status}
              onValueChange={(v) => onQuery({ status: v === "open" ? null : v, id: null, t: null })}
              className="self-start"
              data-testid="report-status"
            />
            <div role="group" aria-label={t("list.typeAria")} className="flex flex-wrap gap-1.5">
              {TARGET_FILTERS.map((f) => (
                <FilterChip
                  key={f}
                  on={filter === f}
                  onClick={() => onQuery({ type: f === "all" ? null : f, id: null, t: null })}
                  count={count(f)}
                  testId={`report-type-${f}`}
                >
                  {t(`list.type.${f}`)}
                </FilterChip>
              ))}
            </div>
          </>
        }
        note={
          <span className="inline-flex items-center gap-1.5">
            <Icon name="clock" size={12} />
            {history ? t("list.latestFirst") : t("list.oldestFirst")}
          </span>
        }
        footer={
          list.status === "ready" && (list.hasMore || list.loadingMore) ? (
            <div className="border-t border-line2 p-2.5">
              <LoadMore
                pagination={list}
                label={t("list.more")}
                loadingLabel={t("loading")}
                errorLabel={t("list.loadError")}
                retryLabel={t("retry")}
              />
            </div>
          ) : null
        }
      >
        {error && list.items.length === 0 ? (
          <div className="p-3.5">
            {isForbidden(error) ? (
              <Denied />
            ) : (
              <ErrorLine text={errorText(error)} onRetry={() => list.reload()} />
            )}
          </div>
        ) : list.status !== "ready" && list.items.length === 0 ? (
          <RowsSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            size="sm"
            align="start"
            className="m-3.5"
            title={q ? t("list.empty.filtered.title") : t(`list.empty.${status}.title`)}
            text={q ? t("list.empty.filtered.text") : t(`list.empty.${status}.text`)}
            data-testid="report-empty"
          />
        ) : (
          <ul className="m-0 list-none p-0" data-testid="report-rows">
            {rows.map((r) => {
              const key = caseKey(r.target_type, r.target_id);
              return (
                <ReportRow
                  key={key}
                  item={r}
                  active={key === current}
                  cursor={key === cursorKey && key !== current}
                  history={history}
                  now={now}
                  onOpen={() => {
                    setCursor(key);
                    onOpenKey(key);
                  }}
                />
              );
            })}
          </ul>
        )}
      </QueuePanel>

      <div className={cn("min-w-0", !openKey && "max-lg:hidden")}>
        {openKey ? (
          <button
            type="button"
            onClick={() => onOpenKey(null)}
            className="mb-3 inline-flex h-9 items-center gap-1.5 rounded-md border border-line bg-panel px-3 text-[13px] font-bold text-text lg:hidden"
            data-testid="case-back"
          >
            <Icon name="arrowLeft" size={14} className="rtl:-scale-x-100" />
            {t("back")}
          </button>
        ) : null}
        {!current && wide && list.status !== "ready" && list.items.length === 0 && !error ? (
          <CaseSkeleton />
        ) : !current ? (
          list.status === "ready" && rows.length === 0 ? (
            <EmptyState
              size="md"
              icon={<Icon name="shieldCheck" size={20} />}
              title={t("case.clear.title")}
              text={t("case.clear.text")}
            />
          ) : (
            <EmptyState size="md" title={t("case.pick.title")} text={t("case.pick.text")} />
          )
        ) : fetched?.error && !item ? (
          isForbidden(fetched.error) ? (
            <Denied />
          ) : (
            <ErrorLine text={errorText(fetched.error)} onRetry={() => setCaseRound((n) => n + 1)} />
          )
        ) : item ? (
          <ReportCase
            key={current}
            item={item}
            bar={<DecisionBar facts={facts} defs={defs} onPick={setDialog} />}
          />
        ) : (
          <CaseSkeleton />
        )}
      </div>

      <DecisionDialog
        def={dialog}
        subject={
          item
            ? item.target_type === "pcomment"
              ? t("quote", { text: item.body ?? "" })
              : item.product_name
            : ""
        }
        onClose={() => setDialog(null)}
        onSubmit={submit}
        errorText={errorText}
      />
    </div>
  );
}
