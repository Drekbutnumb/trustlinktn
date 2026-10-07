"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, EmptyState, Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  filterSanctions,
  keyOf,
  SANCTION_FILTERS,
  SANCTION_KINDS,
  sanctionCounts,
  sanctionPermission,
  sanctionState,
  SOURCES,
  type Account,
  type Sanction,
  type SanctionFilter,
  type SanctionState,
} from "../data";
import { AdminOnlyLine, CopyId, KeyHint, SectionLabel } from "./parts";

const STATE_CHIP: Record<SanctionState, "warn" | "neutral" | "faint" | "strong"> = {
  active: "warn",
  scheduled: "strong",
  ended: "faint",
  lifted: "neutral",
};

/**
 * "Sanctions": the history the API gives (newest first), filtered by state with counts; each
 * active one can be lifted by whoever may give that kind; a new one from the button.
 */
export function SanctionsPart({
  account,
  viewer,
  appealIds,
  onNew,
  onLift,
  now,
}: {
  account: Account;
  viewer: { id: string; role: string };
  appealIds: Record<string, string>;
  onNew: (() => void) | null;
  onLift: (s: Sanction) => void;
  /** The moment the states are read at (the account view moves it on after every decision). */
  now: number;
}) {
  const t = useTranslations("modUsers.sanctions");
  const [filter, setFilter] = useState<SanctionFilter>("all");
  const counts = sanctionCounts(account.sanctions, now);
  const shown = filterSanctions(account.sanctions, filter, now);
  return (
    <section
      className="rounded-xl border border-line bg-panel p-4"
      aria-labelledby="sanctions-k"
      data-testid="part-sanctions"
    >
      <SectionLabel id="sanctions-k" icon="scale" count={account.sanctions.length}>
        {t("title")}
      </SectionLabel>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("filtersAria")}>
          {SANCTION_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
                filter === f.id
                  ? "border-text bg-text text-bg"
                  : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
              )}
              data-testid={`sanction-filter-${f.id}`}
            >
              {t(`filters.${f.id}` as "filters.all")}
              <span className="font-mono text-[10.5px] opacity-70">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <span className="flex-1" />
        {onNew ? (
          <Button size="sm" onClick={onNew} data-testid="sanction-new">
            <Icon name="plus" size={14} />
            {t("new")}
            <KeyHint k={keyOf("sanction")} />
          </Button>
        ) : null}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          size="sm"
          align="start"
          className="mt-3"
          title={account.sanctions.length ? t("noneHere") : t("none")}
          text={account.sanctions.length ? undefined : t("noneText")}
        />
      ) : (
        <ol className="m-0 mt-3 flex list-none flex-col gap-2 p-0" data-testid="sanctions-list">
          {shown.map((s) => (
            <SanctionRow
              key={s.id}
              s={s}
              now={now}
              appealId={appealIds[s.id] ?? null}
              canLift={sanctionPermission(viewer, account, s.kind) === "ok"}
              onLift={() => onLift(s)}
            />
          ))}
        </ol>
      )}
    </section>
  );
}

function SanctionRow({
  s,
  now,
  appealId,
  canLift,
  onLift,
}: {
  s: Sanction;
  now: number;
  appealId: string | null;
  canLift: boolean;
  onLift: () => void;
}) {
  const t = useTranslations("modUsers.sanctions");
  const kinds = useTranslations("modUsers.sanction.kinds");
  const format = useFormatter();
  const state = sanctionState(s, now);
  const kind = SANCTION_KINDS.find((k) => k.id === s.kind);
  const date = (at: string) =>
    format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short" });
  const live = state === "active" || state === "scheduled";
  return (
    <li
      className={cn(
        "rounded-tile border bg-panel2 px-3.5 py-3",
        live ? "border-line-hi" : "border-line",
      )}
      data-testid="sanction-row"
      data-state={state}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Icon name={kind?.icon ?? "scale"} size={15} className="text-muted" />
        <strong className="text-[14px]">
          {kind ? kinds(`${kind.id}.title` as "filing_suspended.title") : s.kind}
        </strong>
        <Chip variant={STATE_CHIP[state]} dot>
          {t(`states.${state}` as "states.active")}
        </Chip>
        <Chip variant="neutral">
          {(SOURCES as readonly string[]).includes(s.source)
            ? t(`sources.${s.source}` as "sources.staff")
            : s.source}
        </Chip>
        <span className="flex-1" />
        <CopyId id={s.id} />
      </div>
      <q className="mt-2 block text-[13px] text-text">{s.reason}</q>
      <dl className="m-0 mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
        <div className="flex gap-1.5">
          <dt>{t("from")}</dt>
          <dd className="m-0 text-text">{date(s.starts_at)}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>{t("to")}</dt>
          <dd className="m-0 text-text">
            {s.ends_at ? date(s.ends_at) : t("untilLifted")}
            {s.ends_at && live ? (
              <span className="text-muted"> · {format.relativeTime(new Date(s.ends_at), now)}</span>
            ) : null}
          </dd>
        </div>
        {s.lifted_at ? (
          <div className="flex gap-1.5">
            <dt>{t("liftedAt")}</dt>
            <dd className="m-0 text-text">{date(s.lifted_at)}</dd>
          </div>
        ) : null}
      </dl>
      {s.lift_reason ? (
        <p className="m-0 mt-1.5 text-[12.5px] text-muted">
          {t("liftReason")} <q className="text-text">{s.lift_reason}</q>
        </p>
      ) : null}
      {appealId || live ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-line2 pt-2.5">
          {appealId ? (
            <Link
              href={moderationHref("appeals", appealId)}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-warn-text"
              data-testid="sanction-appeal"
            >
              <Icon name="scale" size={13} />
              {t("appealWaiting")} ›
            </Link>
          ) : null}
          <span className="flex-1" />
          {live ? (
            canLift ? (
              <Button size="sm" variant="outline" onClick={onLift} data-testid="sanction-lift">
                {t("lift")}
                <KeyHint k={keyOf("lift")} />
              </Button>
            ) : (
              <AdminOnlyLine />
            )
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
