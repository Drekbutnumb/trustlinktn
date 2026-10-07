"use client";

import { useTranslations } from "next-intl";

import { EmptyState, Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ReviewPhoto } from "../api";
import {
  ageLevel,
  groupByRating,
  needsCare,
  PHOTO_FILTERS,
  photoKey,
  ZONE_KINDS,
  type PhotoFilter,
} from "../data";
import type { Queue } from "../hooks";
import { Age, FilterChip, ListSearch, ListSkeleton, QueueError, Stars } from "./bits";
import { SessionLog, type LogEntry } from "./layout";
import { KeysStrip } from "./Shortcuts";

/**
 * The list column of the photos: a search inside the loaded queue, the filters with their counts,
 * the photos as a grid grouped by review (oldest review first), each tile with its age and the
 * zones the check found.
 */
export function PhotoQueue({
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
  queue: Queue<ReviewPhoto>;
  visible: ReviewPhoto[];
  counts: Record<PhotoFilter, number>;
  filter: PhotoFilter;
  onFilter: (f: PhotoFilter) => void;
  q: string;
  onQ: (q: string) => void;
  current: string | null;
  onOpen: (key: string) => void;
  log: LogEntry[];
}) {
  const t = useTranslations("modReviews");
  const groups = groupByRating(visible);
  return (
    <>
      <div className="flex flex-col gap-2.5 border-b border-line2 px-3.5 pt-3.5 pb-3">
        <ListSearch value={q} onChange={onQ} placeholder={t("photos.search")} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("filtersAria")}>
          {PHOTO_FILTERS.map((f) => (
            <FilterChip
              key={f.id}
              on={filter === f.id}
              onClick={() => onFilter(f.id)}
              label={t(`photos.filters.${f.id}` as "photos.filters.all")}
              count={counts[f.id] ?? 0}
              testId={`photo-filter-${f.id}`}
            />
          ))}
        </div>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto"
        data-lenis-prevent=""
        data-testid="photo-queue"
      >
        {queue.error && !queue.rows ? (
          <div className="p-3.5">
            <QueueError error={queue.error} onRetry={queue.reload} />
          </div>
        ) : !queue.rows ? (
          <ListSkeleton grid />
        ) : visible.length === 0 ? (
          <div className="p-3.5">
            <EmptyState
              size="sm"
              icon={<Icon name={queue.rows.length ? "search" : "check"} size={18} />}
              title={queue.rows.length ? t("photos.noMatch") : t("photos.empty")}
              text={queue.rows.length ? t("noMatchText") : t("photos.emptyText")}
              data-testid="photo-queue-empty"
            />
          </div>
        ) : (
          groups.map((g) => {
            const head = g.rows[0]!;
            return (
              <section key={g.ratingId} className="border-b border-line2 px-3.5 py-3">
                <p className="m-0 mb-2 flex items-center gap-2 text-[12px]">
                  <strong className="min-w-0 truncate text-text">{head.store.name || "—"}</strong>
                  <Stars n={head.stars} size={10} />
                  <span className="flex-1" />
                  <Age at={head.written_at} now={queue.at} />
                </p>
                <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0">
                  {g.rows.map((p) => (
                    <li key={photoKey(p)}>
                      <Tile p={p} on={photoKey(p) === current} onOpen={onOpen} now={queue.at} />
                    </li>
                  ))}
                </ul>
                {head.text ? (
                  <p className="m-0 mt-2 line-clamp-2 text-[12px] leading-snug text-muted">
                    « {head.text} »
                  </p>
                ) : null}
              </section>
            );
          })
        )}
      </div>
      <SessionLog entries={log} now={queue.at} />
      <KeysStrip part="photos" actions={["next", "prev", "open", "show", "hide", "help"]} />
    </>
  );
}

function Tile({
  p,
  on,
  onOpen,
  now,
}: {
  p: ReviewPhoto;
  on: boolean;
  onOpen: (key: string) => void;
  now: number;
}) {
  const t = useTranslations("modReviews");
  const key = photoKey(p);
  const care = needsCare(p.check);
  const late = ageLevel(p.written_at, now);
  return (
    <button
      type="button"
      onClick={() => onOpen(key)}
      aria-current={on ? "true" : undefined}
      aria-label={t("photos.tileAria", { store: p.store.name || "—" })}
      data-key={key}
      data-testid="photo-tile"
      className={cn(
        "group relative block aspect-square w-full overflow-hidden rounded-tile border bg-panel2 p-0",
        "motion-safe:transition-[box-shadow,border-color] motion-safe:duration-200",
        on
          ? "border-(--tint) shadow-[0_0_0_2px_var(--tint)]"
          : "border-line hover:border-line-hi focus-visible:border-line-hi",
        "focus-visible:shadow-[0_0_0_2px_var(--ring)] focus-visible:outline-none",
      )}
    >
      {p.thumb_url || p.url ? (
        // a short-lived storage link from the API (staff view)
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={p.thumb_url ?? p.url ?? undefined}
          alt=""
          loading="lazy"
          className="size-full object-cover group-hover:scale-[1.03] motion-safe:transition-transform motion-safe:duration-300"
        />
      ) : (
        <Icon name="image" size={20} className="absolute inset-0 m-auto text-muted" />
      )}
      {late !== "fresh" ? (
        <span
          aria-hidden
          className={cn(
            "absolute start-1.5 top-1.5 size-2 rounded-full",
            late === "late" ? "bg-red" : "bg-warn-text",
          )}
        />
      ) : null}
      {care ? (
        <span className="absolute inset-x-1 bottom-1 flex flex-wrap gap-1">
          {ZONE_KINDS.map((k) =>
            p.check?.[k.id]?.length ? (
              <span
                key={k.id}
                className="inline-flex items-center gap-0.5 rounded-xs bg-bg/85 px-1 py-px font-mono text-[10px] font-bold"
                style={{ color: k.color }}
              >
                <Icon name={k.icon} size={9} strokeWidth={2.6} />
                {p.check[k.id]!.length}
              </span>
            ) : null,
          )}
          {p.check?.state === "flag" && !p.check.phones?.length && !p.check.faces?.length ? (
            <span className="rounded-xs bg-bg/85 px-1 py-px text-warn-text">
              <Icon name="alert" size={9} strokeWidth={2.6} />
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}
