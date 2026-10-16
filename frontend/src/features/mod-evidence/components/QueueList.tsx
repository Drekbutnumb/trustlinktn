"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { Button, Chip, EmptyState, Icon, Mono, Skeleton } from "@/components/ui";
import { useLookupWords } from "@/lib/lookups";
import { cn } from "@/lib/utils";

import type { QueueItem } from "../api";
import {
  FAMILY_ICON,
  familyOf,
  PROCESSING_DOT,
  QUEUE_LIMITS,
  shortId,
  type FilterId,
} from "../data";
import { KeyHint, Since, StatusChip } from "./bits";

/**
 * The queue (left column): what waits, oldest first as the API sends it, the filters with their
 * counts, a search in the loaded list, one row per file. J / K move the cursor, Enter opens.
 */
export function QueueList({
  items,
  shown,
  error,
  errorText,
  filters,
  counts,
  filter,
  onFilter,
  q,
  onQ,
  current,
  cursor,
  onOpen,
  limit,
  onMore,
  onRetry,
  className,
}: {
  items: QueueItem[] | null;
  shown: QueueItem[];
  error: unknown;
  errorText: (e: unknown) => string;
  filters: FilterId[];
  counts: Record<string, number>;
  filter: FilterId;
  onFilter: (f: FilterId) => void;
  q: string;
  onQ: (q: string) => void;
  current: string | null;
  cursor: string | null;
  onOpen: (id: string) => void;
  limit: number;
  onMore: () => void;
  onRetry: () => void;
  className?: string;
}) {
  const t = useTranslations("modEvidence.queue");
  const listRef = useRef<HTMLUListElement>(null);
  // the cursor's row stays in view inside the list (never scrolls the page itself)
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[data-cursor="true"]');
    if (!list || !row) return;
    const box = list.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    if (at.top < box.top) list.scrollTop -= box.top - at.top;
    else if (at.bottom > box.bottom) list.scrollTop += at.bottom - box.bottom;
  }, [cursor]);
  const oldest = items?.[0]?.evidence.uploaded_at ?? null;
  const full = items !== null && items.length >= limit && limit < QUEUE_LIMITS.at(-1)!;
  return (
    <section
      aria-label={t("aria")}
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-xl border border-line bg-panel min-[901px]:sticky min-[901px]:top-4 min-[901px]:max-h-[calc(100dvh-120px)]",
        className,
      )}
      data-testid="evidence-queue"
    >
      <div className="flex flex-col gap-2.5 border-b border-line2 px-3.5 pt-3.5 pb-3">
        <div className="flex items-baseline gap-2">
          <h2 className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            {t("title")}
          </h2>
          <span className="font-mono text-[11px] font-bold text-text" data-testid="queue-total">
            {items ? items.length : "…"}
          </span>
          <span className="flex-1" />
          {oldest ? (
            <span className="flex items-center gap-1 text-[11.5px] text-muted">
              {t("oldest")} <Since at={oldest} aged />
            </span>
          ) : null}
        </div>
        <label className="relative block">
          <Icon
            name="search"
            size={14}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={q}
            onChange={(e) => onQ(e.target.value)}
            placeholder={t("searchPh")}
            aria-label={t("searchAria")}
            className="h-9 w-full rounded-md border border-line bg-input ps-8 pe-3 text-[13px] text-text outline-none placeholder:text-muted focus:border-line-hi"
            data-testid="queue-search"
          />
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("filtersAria")}>
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => onFilter(f)}
              className={cn(
                "inline-flex h-[28px] items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-bold",
                filter === f
                  ? "border-text bg-text text-bg"
                  : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
              )}
              data-testid={`queue-filter-${f}`}
            >
              {t(`filters.${f}` as "filters.all")}
              <span className="font-mono text-[10.5px] opacity-70">{counts[f] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>
      <ul ref={listRef} className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
        {items === null && !error
          ? Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="flex gap-3 border-b border-line2 px-3.5 py-3">
                <Skeleton className="size-9 rounded-tile" />
                <span className="flex flex-1 flex-col gap-1.5">
                  <Skeleton className="h-3.5 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </span>
              </li>
            ))
          : null}
        {error && items === null ? (
          <li className="p-3.5">
            <EmptyState
              size="sm"
              icon={<Icon name="alert" />}
              title={t("error")}
              text={errorText(error)}
              action={
                <Button size="sm" variant="outline" onClick={onRetry}>
                  {t("retry")}
                </Button>
              }
            />
          </li>
        ) : null}
        {items && items.length === 0 ? (
          <li className="p-3.5">
            <EmptyState
              size="sm"
              icon={<Icon name="check" />}
              title={t("empty.title")}
              text={t("empty.text")}
            />
          </li>
        ) : null}
        {items && items.length > 0 && shown.length === 0 ? (
          <li className="px-4 py-6 text-center text-[13px] text-muted">{t("noMatch")}</li>
        ) : null}
        {shown.map((item) => (
          <Row
            key={item.evidence.id}
            item={item}
            current={item.evidence.id === current}
            cursor={item.evidence.id === cursor}
            onOpen={() => onOpen(item.evidence.id)}
          />
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2 border-t border-line2 px-3.5 py-2.5 text-[11.5px] text-faint">
        <span className="inline-flex items-center gap-1">
          <KeyHint action="down" /> <KeyHint action="up" /> {t("move")}
        </span>
        <span className="inline-flex items-center gap-1">
          <KeyHint action="open" /> {t("open")}
        </span>
        <span className="flex-1" />
        {full ? (
          <button
            type="button"
            onClick={onMore}
            className="border-0 bg-transparent p-0 text-[12px] font-bold text-text underline-offset-2 hover:underline"
            data-testid="queue-more"
          >
            {t("more", { n: QUEUE_LIMITS.at(-1)! })}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function Row({
  item,
  current,
  cursor,
  onOpen,
}: {
  item: QueueItem;
  current: boolean;
  cursor: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("modEvidence");
  const lookups = useLookupWords();
  const ev = item.evidence;
  const family = familyOf(ev.mime);
  const kind = lookups.kind(ev.kind) ?? ev.kind;
  return (
    <li>
      <button
        type="button"
        aria-current={current ? "true" : undefined}
        data-cursor={cursor ? "true" : undefined}
        onClick={onOpen}
        className={cn(
          "relative grid w-full grid-cols-[36px_minmax(0,1fr)_auto] items-start gap-x-3 border-0 border-b border-line2 px-3.5 py-3 text-start text-text",
          current ? "bg-panel2" : "bg-transparent hover:bg-panel2/60",
        )}
        data-testid="evidence-row"
        data-id={ev.id}
      >
        {cursor || current ? (
          <span
            aria-hidden
            className={cn(
              "absolute inset-y-2 start-0 w-[3px] rounded-bar",
              current ? "bg-red" : "bg-line-hi",
            )}
          />
        ) : null}
        <span className="row-span-3 grid size-9 place-items-center rounded-tile border border-line bg-panel2 text-muted">
          <Icon name={FAMILY_ICON[family]} size={16} />
        </span>
        <strong className="min-w-0 truncate text-[13.5px] leading-snug">{kind}</strong>
        <Since at={ev.uploaded_at} aged />
        <span className="col-span-2 mt-0.5 block min-w-0 truncate text-[12px] text-muted">
          {t(`roles.${item.entry_role}` as "roles.claimant")} ·{" "}
          {t(`entryTypes.${item.entry_type}` as "entryTypes.opening")} ·{" "}
          {t(`claimStatus.${item.claim_status}` as "claimStatus.submitted")}
        </span>
        <span className="mt-1.5 flex min-w-0 flex-wrap gap-1">
          {item.suggested_boxes > 0 ? (
            <StatusChip tone="todo">{t("queue.toDecide", { n: item.suggested_boxes })}</StatusChip>
          ) : null}
          {ev.processing_status !== "done" ? (
            <StatusChip tone={PROCESSING_DOT[ev.processing_status] ?? "idle"}>
              {t(`processing.${ev.processing_status}` as "processing.pending")}
            </StatusChip>
          ) : null}
          {ev.reused_elsewhere ? (
            <Chip variant="neutral" className="bg-transparent">
              <Icon name="copy" size={10} className="text-warn-text" />
              {t("queue.reused")}
            </Chip>
          ) : null}
          {ev.video?.duration_label ? (
            <Chip variant="neutral">{ev.video.duration_label}</Chip>
          ) : null}
        </span>
        <span className="mt-1.5 self-end text-[10.5px] whitespace-nowrap text-faint">
          {t("common.ref")} <Mono>{shortId(ev.id)}</Mono>
        </span>
      </button>
    </li>
  );
}
