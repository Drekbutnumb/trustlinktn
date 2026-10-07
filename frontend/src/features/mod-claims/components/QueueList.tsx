"use client";

import { useTranslations } from "next-intl";

import { EmptyState, Icon, Kbd, Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { QueueItem, QueueStage } from "../api";
import {
  ageLevel,
  AGE_THRESHOLDS_H,
  AGE_TONE,
  countLabel,
  FILTERS,
  SORTS,
  waitingSince,
  type SortId,
} from "../data";
import { useErrorText, useNow } from "../hooks";
import { ErrorLine, When } from "./bits";
import { QueueRow } from "./QueueRow";

/**
 * The left column: search in the loaded queue, the chips with their counts, the order, the rows
 * (oldest waiting first by default), and a footer with how long the oldest one waits.
 */
export function QueueList({
  className,
  stage,
  items,
  total,
  counts,
  loading,
  error,
  onRetry,
  query,
  onQuery,
  filter,
  onFilter,
  sort,
  onSort,
  cursor,
  openId,
  hrefOf,
  onPick,
  searchRef,
  elsewhere,
  onStage,
}: {
  className?: string;
  stage: QueueStage;
  items: QueueItem[];
  total: number;
  counts: Record<string, number>;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  query: string;
  onQuery: (q: string) => void;
  filter: string;
  onFilter: (f: string) => void;
  sort: SortId;
  onSort: (s: SortId) => void;
  cursor: string | null;
  openId: string | null;
  hrefOf: (id: string) => string;
  onPick: (id: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  elsewhere: QueueStage | null;
  onStage: (s: string) => void;
}) {
  const t = useTranslations("modClaims");
  const errorText = useErrorText();
  const now = useNow();
  const oldest = items.length
    ? items.reduce((a, b) =>
        Date.parse(waitingSince(a, stage)) <= Date.parse(waitingSince(b, stage)) ? a : b,
      )
    : null;
  const oldestAt = oldest ? waitingSince(oldest, stage) : null;
  return (
    <section
      aria-label={t("list.aria")}
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)]",
        className,
      )}
      data-testid="mod-claims-list"
    >
      <div className="flex flex-col gap-2.5 border-b border-line2 p-3">
        <p className="m-0 text-[12.5px] leading-snug text-muted">
          <strong className="text-text">
            {t(`stages.${stage}.label` as "stages.submitted.label")}.
          </strong>{" "}
          {t(`stages.${stage}.text` as "stages.submitted.text")}
        </p>
        <label className="flex h-9 items-center gap-2 rounded-md border border-line bg-input px-2.5 focus-within:border-line-hi">
          <Icon name="search" size={14} className="shrink-0 text-muted" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={t("list.searchPh")}
            aria-label={t("list.searchAria")}
            className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-text outline-none placeholder:text-muted"
            data-testid="mod-claims-search"
          />
          <Kbd className="max-md:hidden">/</Kbd>
        </label>
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={t("list.filtersAria")}
        >
          {FILTERS.filter((f) => f.id === "all" || f.id === filter || (counts[f.id] ?? 0) > 0).map(
            (f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => onFilter(f.id)}
                className={cn(
                  "h-7 rounded-full border px-2.5 text-[12px] font-bold",
                  filter === f.id
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-text hover:bg-panel2",
                )}
                data-testid={`mod-claims-filter-${f.id}`}
              >
                {t(`filters.${f.id}` as "filters.all")}{" "}
                <span className="font-mono text-[10.5px] font-medium opacity-75">
                  {counts[f.id] ?? 0}
                </span>
              </button>
            ),
          )}
          <span className="flex-1" />
          <select
            value={sort}
            onChange={(e) => onSort(e.target.value as SortId)}
            aria-label={t("list.sortAria")}
            className="h-7 rounded-md border border-line bg-input px-1.5 text-[12px] text-text"
            data-testid="mod-claims-sort"
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`sorts.${s}` as "sorts.oldest")}
              </option>
            ))}
          </select>
        </div>
        {elsewhere ? (
          <button
            type="button"
            onClick={() => onStage(elsewhere)}
            className="flex items-center gap-1.5 rounded-md border border-dashed border-line-hi bg-transparent px-2.5 py-1.5 text-start text-[12px] text-muted hover:text-text"
            data-testid="mod-claims-elsewhere"
          >
            <Icon name="info" size={13} />
            {t("list.elsewhere", {
              stage: t(`stages.${elsewhere}.label` as "stages.submitted.label"),
            })}
          </button>
        ) : null}
      </div>

      <ul
        className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0"
        data-testid="mod-claims-rows"
      >
        {loading
          ? [0, 1, 2, 3].map((i) => (
              <li key={i} className="flex flex-col gap-2 border-b border-line2 px-3.5 py-3.5">
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-3 w-1/2" />
              </li>
            ))
          : null}
        {!loading && error ? (
          <li className="p-4">
            <ErrorLine text={errorText(error)} onRetry={onRetry} />
          </li>
        ) : null}
        {!loading && !error && items.length === 0 ? (
          <li className="p-3">
            <EmptyState
              size="sm"
              icon={<Icon name="check" size={18} />}
              title={
                total ? t("list.noMatch") : t(`stages.${stage}.empty` as "stages.submitted.empty")
              }
              text={total ? t("list.noMatchText") : t("list.emptyText")}
              data-testid="mod-claims-empty"
            />
          </li>
        ) : null}
        {!loading
          ? items.map((item) => (
              <QueueRow
                key={item.claim.id}
                item={item}
                stage={stage}
                href={hrefOf(item.claim.id)}
                open={item.claim.id === openId}
                cursor={item.claim.id === cursor}
                onPick={onPick}
              />
            ))
          : null}
      </ul>

      <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line2 px-3.5 py-2.5 text-[11.5px] text-muted">
        <span data-testid="mod-claims-count">
          {t("list.count", { n: items.length, total: countLabel(total) ?? "0" })}
        </span>
        {oldestAt ? (
          <span className={cn("inline-flex items-center gap-1", AGE_TONE[ageLevel(oldestAt, now)])}>
            {t("list.oldest")} <When at={oldestAt} className={AGE_TONE[ageLevel(oldestAt, now)]} />
          </span>
        ) : null}
        <span className="flex-1" />
        <span className="inline-flex items-center gap-1 max-md:hidden">
          <Kbd>J</Kbd>
          <Kbd>K</Kbd>
          <Kbd>↵</Kbd>
        </span>
        <span className="basis-full text-[10.5px] text-faint">
          {t("list.ageRule", { warn: AGE_THRESHOLDS_H.warn, late: AGE_THRESHOLDS_H.late })}
        </span>
      </footer>
    </section>
  );
}
