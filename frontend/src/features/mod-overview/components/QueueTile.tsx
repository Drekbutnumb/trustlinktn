"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono, Skeleton } from "@/components/ui";
import { MOD_TINT_VAR } from "@/features/shell";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import { countText, type Queue, type QueueSummary, sectionHref } from "../data";
import type { Slot } from "../hooks";
import { AgeChip, CopyId, ErrorLine, ItemLinks, LineText, useItemTitle } from "./parts";

/**
 * One queue: how many wait, the oldest item as a plain row with its age (red once late), the small
 * counts the API gives as one muted line (a late or urgent count in red), the way to the section.
 * Its group colour is the small dot only. J / K moves between tiles, Enter opens the section, O
 * the oldest item.
 */
export function QueueTile({
  queue,
  slot,
  now,
  active,
  onPick,
  ref,
}: {
  queue: Queue;
  slot: Slot<QueueSummary> | undefined;
  now: number;
  active: boolean;
  onPick: () => void;
  ref?: React.Ref<HTMLElement>;
}) {
  const t = useTranslations("modOverview");
  const sections = useTranslations("shell.moderation.sections");
  const titleOf = useItemTitle();
  const s = slot?.state === "ready" ? slot.data : null;
  const oldest = s?.head[0] ?? null;
  const member = queue.waitsOn === "member";
  return (
    <article
      ref={ref}
      tabIndex={-1}
      onFocus={onPick}
      onMouseDown={onPick}
      aria-labelledby={`queue-title-${queue.id}`}
      className={cn(
        "relative flex min-w-0 flex-col gap-3 rounded-xl border bg-panel p-5 outline-none",
        "motion-safe:transition-[border-color,box-shadow] motion-safe:duration-fast",
        active ? "border-text shadow-[0_0_0_1px_var(--text)]" : "border-line hover:border-line-hi",
      )}
      style={{ "--tc": MOD_TINT_VAR[queue.group] } as React.CSSProperties}
      data-testid={`queue-${queue.id}`}
      data-active={active || undefined}
    >
      <header className="flex items-start gap-2.5">
        <span
          aria-hidden
          className="grid size-[30px] shrink-0 place-items-center rounded-md bg-panel2 text-muted"
        >
          <Icon name={queue.icon} size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-[0.12em] text-muted uppercase">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-(--tc)" />
            {sections(queue.section)}
          </p>
          <h3
            id={`queue-title-${queue.id}`}
            className="m-0 mt-0.5 text-[14px] leading-snug font-bold"
          >
            {t(`queues.${queue.id}.title`)}
          </h3>
        </div>
        {s ? (
          <span
            className={cn(
              "font-display text-[28px] leading-none font-bold",
              s.count === 0 && "text-faint",
            )}
            data-testid={`queue-count-${queue.id}`}
          >
            {countText(s.count, s.more)}
          </span>
        ) : slot?.state === "error" ? null : (
          <Skeleton className="h-7 w-9" />
        )}
      </header>
      <p className="m-0 text-[12.5px] leading-snug text-muted">{t(`queues.${queue.id}.text`)}</p>

      {slot?.state === "error" ? <ErrorLine error={slot.error} /> : null}
      {!slot || slot.state === "loading" ? (
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ) : null}

      {oldest ? (
        <div className="border-t border-line2 pt-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] tracking-[0.12em] text-faint uppercase">
              {member ? t("tile.oldestMember") : t("tile.oldest")}
            </span>
            <span className="flex-1" />
            <AgeChip
              at={oldest.at}
              now={now}
              warnH={queue.warnH}
              lateH={queue.lateH}
              neutral={member}
            />
          </div>
          <Link
            href={oldest.href}
            className="mt-1 line-clamp-2 block text-[13.5px] leading-snug font-bold text-text no-underline hover:underline"
            data-testid={`queue-oldest-${queue.id}`}
          >
            {titleOf(oldest)}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
            {oldest.sub ? (
              <span className="min-w-0 truncate">
                <LineText line={oldest.sub} />
              </span>
            ) : null}
            {oldest.ref ? <Mono className="text-[11px] text-text">{oldest.ref}</Mono> : null}
            <CopyId id={oldest.id} />
          </div>
          {oldest.links?.length ? (
            <div className="mt-1.5">
              <ItemLinks item={oldest} />
            </div>
          ) : null}
        </div>
      ) : s && s.count === 0 ? (
        <p className="m-0 flex items-center gap-1.5 border-t border-line2 pt-3 text-[12.5px] font-semibold text-muted">
          <Icon name="check" size={13} />
          {t("tile.none")}
        </p>
      ) : null}

      {s?.facts.length ? (
        <p
          className="m-0 text-[12px] leading-snug text-muted"
          data-testid={`queue-facts-${queue.id}`}
        >
          {s.facts.map((f, i) => (
            <span key={f.key}>
              {i > 0 ? <span aria-hidden> · </span> : null}
              <span className={cn(f.tone === "red" && "font-semibold text-red-text")}>
                {t(`facts.${f.key}`, { n: f.n })}
              </span>
            </span>
          ))}
        </p>
      ) : null}

      <footer className="mt-auto flex items-center gap-2 pt-0.5">
        {s && s.count > 1 ? (
          <span className="text-[12px] text-muted">
            {t("tile.others", { n: countText(s.count - 1, s.more) })}
          </span>
        ) : null}
        <span className="flex-1" />
        <Link
          href={sectionHref(queue.section, "part" in queue ? queue.part : undefined)}
          className="text-[12.5px] font-bold text-text no-underline hover:underline"
          data-testid={`queue-open-${queue.id}`}
        >
          {t("tile.open")} ›
        </Link>
      </footer>
    </article>
  );
}
