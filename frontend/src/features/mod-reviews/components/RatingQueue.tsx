"use client";

import { useTranslations } from "next-intl";

import { Chip, EmptyState, Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { RatingToCheck } from "../api";
import { knownPlatform, RATING_FILTERS, storeLine, type RatingFilter } from "../data";
import type { Queue } from "../hooks";
import { Age, FilterChip, ListSearch, ListSkeleton, QueueError, Stars } from "./bits";
import { SessionLog, type LogEntry } from "./layout";
import { KeysStrip } from "./Shortcuts";

/** The list column of the ratings with a receipt photo: oldest first, filters, a search. */
export function RatingQueue({
  queue,
  visible,
  counts,
  filter,
  onFilter,
  q,
  onQ,
  current,
  onOpen,
  log,
}: {
  queue: Queue<RatingToCheck>;
  visible: RatingToCheck[];
  counts: Record<RatingFilter, number>;
  filter: RatingFilter;
  onFilter: (f: RatingFilter) => void;
  q: string;
  onQ: (q: string) => void;
  current: string | null;
  onOpen: (id: string) => void;
  log: LogEntry[];
}) {
  const t = useTranslations("modReviews");
  return (
    <>
      <div className="flex flex-col gap-2.5 border-b border-line2 px-3.5 pt-3.5 pb-3">
        <ListSearch value={q} onChange={onQ} placeholder={t("ratings.search")} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("filtersAria")}>
          {RATING_FILTERS.map((f) => (
            <FilterChip
              key={f.id}
              on={filter === f.id}
              onClick={() => onFilter(f.id)}
              label={t(`ratings.filters.${f.id}` as "ratings.filters.all")}
              count={counts[f.id] ?? 0}
              testId={`rating-filter-${f.id}`}
            />
          ))}
        </div>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto"
        data-lenis-prevent=""
        data-testid="rating-queue"
      >
        {queue.error && !queue.rows ? (
          <div className="p-3.5">
            <QueueError error={queue.error} onRetry={queue.reload} />
          </div>
        ) : !queue.rows ? (
          <ListSkeleton />
        ) : visible.length === 0 ? (
          <div className="p-3.5">
            <EmptyState
              size="sm"
              icon={<Icon name={queue.rows.length ? "search" : "check"} size={18} />}
              title={queue.rows.length ? t("ratings.noMatch") : t("ratings.empty")}
              text={queue.rows.length ? t("noMatchText") : t("ratings.emptyText")}
              data-testid="rating-queue-empty"
            />
          </div>
        ) : (
          <ul className="m-0 list-none p-0">
            {visible.map((r) => (
              <li key={r.id}>
                <Row r={r} on={r.id === current} onOpen={onOpen} now={queue.at} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <SessionLog entries={log} now={queue.at} />
      <KeysStrip part="ratings" actions={["next", "prev", "open", "publish", "reject", "help"]} />
    </>
  );
}

function Row({
  r,
  on,
  onOpen,
  now,
}: {
  r: RatingToCheck;
  on: boolean;
  onOpen: (id: string) => void;
  now: number;
}) {
  const t = useTranslations("modReviews");
  return (
    <button
      type="button"
      onClick={() => onOpen(r.id)}
      aria-current={on ? "true" : undefined}
      data-key={r.id}
      data-testid="rating-row"
      className={cn(
        "relative flex w-full items-start gap-3 border-0 border-b border-line2 bg-transparent px-4 py-3 text-start text-text",
        "motion-safe:transition-colors motion-safe:duration-150",
        "before:absolute before:inset-y-3 before:start-0 before:w-[3px] before:rounded-e-bar before:bg-(--tint) before:opacity-0",
        on ? "bg-panel2 before:inset-y-0 before:opacity-100" : "hover:bg-panel2/60",
        "focus-visible:bg-panel2 focus-visible:outline-none focus-visible:before:opacity-60",
      )}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-tile border border-line bg-panel2">
        <Icon name="storefront" size={16} className="text-muted" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <strong className="min-w-0 truncate font-mono text-[13px]">{storeLine(r.store)}</strong>
          <span className="flex-1" />
          <Age at={r.created_at} now={now} />
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[10px] tracking-[0.08em] text-faint uppercase">
            {knownPlatform(r.store.platform)
              ? t(`platforms.${r.store.platform}` as "platforms.web")
              : r.store.platform}
          </span>
          <Stars n={r.stars} size={10} />
          <Chip variant="neutral">{t(`shapes.${r.shape}` as "shapes.review")}</Chip>
        </span>
        {r.comment ? (
          <span className="mt-1 line-clamp-2 block text-[12.5px] leading-snug text-muted">
            {r.comment}
          </span>
        ) : null}
      </span>
    </button>
  );
}
