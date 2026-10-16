"use client";

import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Chip, Kbd, Mono, Skeleton } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { MyWork } from "../api";
import { MY_STAGES, type MyStage, QUEUES, stepIndex, type WaitingItem } from "../data";
import { type Slot, useShortcuts } from "../hooks";
import {
  AgeChip,
  CopyId,
  EmptyCase,
  ErrorLine,
  ItemLinks,
  LineText,
  SectionHead,
  useItemTitle,
} from "./parts";

/** The thresholds of a claim stage's queue (ages are coloured the same everywhere). */
function limitsOf(stage: MyStage | "ticket") {
  const id = stage === "ticket" ? "tickets" : `claims_${stage}`;
  return QUEUES.find((q) => q.id === id) ?? { warnH: 24, lateH: 48, waitsOn: "staff" as const };
}

type Row = { stage: MyStage | "ticket"; item: WaitingItem };

function rowsOf(work: MyWork): Row[] {
  return [
    ...work.claims.map((c) => ({ stage: c.stage, item: c.item })),
    ...work.tickets.map((item) => ({ stage: "ticket" as const, item })),
  ];
}

/** "Mon travail" on the side of "Aujourd'hui": the five oldest things held by me. */
export function MyWorkCard({
  mine,
  now,
  allHref,
}: {
  mine: Slot<MyWork>;
  now: number;
  allHref: string;
}) {
  const t = useTranslations("modOverview");
  const rows = mine.state === "ready" ? rowsOf(mine.data) : [];
  return (
    <section aria-labelledby="mine-card" data-testid="mine-card">
      <SectionHead
        id="mine-card"
        label={t("mine.k")}
        count={mine.state === "ready" ? rows.length : undefined}
      >
        <Link
          href={allHref}
          className="text-[12px] font-bold text-text no-underline hover:underline"
        >
          {t("mine.all")} ›
        </Link>
      </SectionHead>
      <div className="mt-3 overflow-hidden rounded-xl border border-line bg-panel">
        {mine.state === "loading" ? <RowsSkeleton n={3} /> : null}
        {mine.state === "error" ? <ErrorLine error={mine.error} className="px-4 py-3.5" /> : null}
        {mine.state === "ready" && rows.length === 0 ? (
          <p className="m-0 px-4 py-4 text-[13px] leading-snug text-muted" data-testid="mine-empty">
            {t("mine.emptyShort")}
          </p>
        ) : null}
        <ul className="m-0 list-none divide-y divide-line2 p-0">
          {rows.slice(0, 5).map((r) => (
            <WorkRow key={r.stage + r.item.id} row={r} now={now} compact />
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * "Mon travail" in full: the claims a moderator holds (opening a claim to review reserves it), by
 * stage, and the open tickets assigned to them; then the oldest claims nobody decided yet. J / K
 * moves, Enter opens.
 */
export function MinePart({
  mine,
  next,
  now,
}: {
  mine: Slot<MyWork>;
  /** The oldest claims waiting for a first review (the queue's head). */
  next: WaitingItem[];
  now: number;
}) {
  const t = useTranslations("modOverview");
  const router = useRouter();
  const rows: Row[] = mine.state === "ready" ? rowsOf(mine.data) : [];
  const nextRows: Row[] = next
    .filter((n) => !rows.some((r) => r.item.id === n.id))
    .map((item) => ({ stage: "submitted" as const, item }));
  const all = [...rows, ...nextRows];
  const [active, setActive] = useState(-1);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  useShortcuts((action, e) => {
    if (action === "next" || action === "prev") {
      e.preventDefault();
      const i = stepIndex(active, action === "next" ? 1 : -1, all.length);
      setActive(i);
      refs.current[i]?.scrollIntoView({ block: "nearest" });
    } else if (action === "open" || action === "oldest") {
      const row = action === "open" ? all[active] : all[0];
      if (row) {
        e.preventDefault();
        router.push(row.item.href);
      }
    }
  });

  const groups: { key: MyStage | "ticket"; rows: Row[] }[] = [
    ...MY_STAGES.map((s) => ({ key: s, rows: rows.filter((r) => r.stage === s) })),
    { key: "ticket" as const, rows: rows.filter((r) => r.stage === "ticket") },
  ].filter((g) => g.rows.length);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-[26px] max-[1100px]:grid-cols-1">
      <section aria-labelledby="mine-title" data-testid="mine-part">
        <SectionHead
          id="mine-title"
          label={t("mine.k")}
          count={mine.state === "ready" ? rows.length : undefined}
        />
        {mine.state === "loading" ? (
          <div className="mt-3 rounded-xl border border-line bg-panel">
            <RowsSkeleton n={4} />
          </div>
        ) : null}
        {mine.state === "error" ? <ErrorLine error={mine.error} className="mt-3" /> : null}
        {mine.state === "ready" && rows.length === 0 ? (
          <EmptyCase
            className="mt-3"
            icon="userCheck"
            title={t("mine.emptyTitle")}
            text={t("mine.emptyText")}
            action={
              nextRows[0]
                ? {
                    label: t("mine.openOldest"),
                    onClick: () => router.push(nextRows[0]!.item.href),
                    testId: "mine-open-oldest",
                  }
                : null
            }
            keys={[
              { keys: ["J", "K"], label: t("shortcuts.next") + " / " + t("shortcuts.prev") },
              { keys: [t("shortcuts.enterKey")], label: t("shortcuts.open") },
              { keys: ["O"], label: t("shortcuts.oldest") },
            ]}
            testId="mine-empty"
          />
        ) : null}
        {groups.map((g) => (
          <div key={g.key} className="mt-4">
            <p className="m-0 mb-2 font-mono text-[10.5px] font-bold tracking-[0.12em] text-muted uppercase">
              {t(`stages.${g.key}`)} · {g.rows.length}
            </p>
            <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
              {g.rows.map((r) => {
                const i = all.indexOf(r);
                return (
                  <WorkRow
                    key={r.stage + r.item.id}
                    row={r}
                    now={now}
                    active={i === active}
                    onPick={() => setActive(i)}
                    liRef={(el) => {
                      refs.current[i] = el;
                    }}
                  />
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      <aside className="flex flex-col gap-3" data-testid="mine-next">
        <SectionHead label={t("mine.next")} count={nextRows.length || undefined} />
        <p className="m-0 text-[12.5px] leading-snug text-muted">{t("mine.nextText")}</p>
        {nextRows.length ? (
          <ul className="m-0 list-none divide-y divide-line2 overflow-hidden rounded-xl border border-line bg-panel p-0">
            {nextRows.map((r) => {
              const i = all.indexOf(r);
              return (
                <WorkRow
                  key={"next" + r.item.id}
                  row={r}
                  now={now}
                  compact
                  active={i === active}
                  onPick={() => setActive(i)}
                  liRef={(el) => {
                    refs.current[i] = el;
                  }}
                />
              );
            })}
          </ul>
        ) : (
          <p className="m-0 text-[12.5px] text-faint">{t("mine.nextNone")}</p>
        )}
        <p className="m-0 flex flex-wrap items-center gap-1.5 text-[12px] text-faint max-sm:hidden">
          <Kbd>J</Kbd>
          <Kbd>K</Kbd> {t("mine.keys")} <Kbd>{t("shortcuts.enterKey")}</Kbd> {t("mine.keysOpen")}
        </p>
      </aside>
    </div>
  );
}

/** One thing held by me: its stage, its title and reference, its age, its links. */
function WorkRow({
  row,
  now,
  compact = false,
  active = false,
  onPick,
  liRef,
}: {
  row: Row;
  now: number;
  compact?: boolean;
  active?: boolean;
  onPick?: () => void;
  liRef?: (el: HTMLLIElement | null) => void;
}) {
  const t = useTranslations("modOverview");
  const titleOf = useItemTitle();
  const limits = limitsOf(row.stage);
  return (
    <li
      ref={liRef}
      onMouseEnter={onPick}
      className={cn(
        "flex items-start gap-3 px-5 py-3 motion-safe:transition-colors motion-safe:duration-fast",
        active ? "bg-panel2 shadow-[inset_3px_0_0_var(--red)]" : undefined,
      )}
      data-testid="work-row"
      data-active={active || undefined}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip variant={row.stage === "ticket" ? "strong" : "neutral"}>
            {t(`stages.${row.stage}`)}
          </Chip>
          {row.item.ref ? <Mono className="text-[11px] text-text">{row.item.ref}</Mono> : null}
          {!compact ? <CopyId id={row.item.id} /> : null}
        </div>
        <Link
          href={row.item.href}
          className={cn(
            "mt-1 block font-bold text-text no-underline hover:underline",
            compact ? "truncate text-[13px]" : "text-[14px] leading-snug",
          )}
        >
          {titleOf(row.item)}
        </Link>
        {!compact && row.item.sub ? (
          <p className="m-0 mt-0.5 text-[12.5px] text-muted">
            <LineText line={row.item.sub} />
          </p>
        ) : null}
        {!compact && row.item.links?.length ? (
          <div className="mt-1">
            <ItemLinks item={row.item} />
          </div>
        ) : null}
      </div>
      <AgeChip at={row.item.at} now={now} warnH={limits.warnH} lateH={limits.lateH} />
    </li>
  );
}

function RowsSkeleton({ n }: { n: number }) {
  return (
    <div className="flex flex-col divide-y divide-line2">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex flex-col gap-1.5 px-4 py-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3.5 w-3/4" />
        </div>
      ))}
    </div>
  );
}
