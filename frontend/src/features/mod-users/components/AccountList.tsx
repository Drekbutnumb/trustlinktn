"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { Avatar, Icon, Kbd, Mono, Skeleton } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import {
  ageTone,
  appealRows,
  initialsOf,
  keyOf,
  LIST_FILTERS,
  matchRow,
  SANCTION_KINDS,
  shortId,
  stepIndex,
  THRESHOLDS,
  type ListFilter,
  type RecentAccount,
  type StaffAppeal,
} from "../data";
import { useShortcuts } from "../hooks";
import { EmptyCase, RoleChip, StatusChip } from "./parts";

type Row =
  | { from: "recent"; id: string; name: string | null; r: RecentAccount }
  | { from: "appeals"; id: string; name: null; kind: string | null; at: string };

/**
 * The list of the page: the accounts this moderator opened lately (this browser only) and the
 * accounts with a sanction appeal waiting (oldest first, with its age), a search inside the list,
 * J / K to move, Enter to open. Full width until an account is opened (`wide`), then the start
 * column beside it; empty, the page's empty state with the oldest appeal to open.
 */
export function AccountList({
  wide = false,
  recent,
  appeals,
  appealsFailed,
  currentId,
  hrefOf,
  onOpen,
  onForget,
  className,
}: {
  wide?: boolean;
  recent: readonly RecentAccount[];
  appeals: StaffAppeal[] | null;
  appealsFailed: boolean;
  currentId: string | null;
  hrefOf: (id: string) => string;
  onOpen: (id: string) => void;
  onForget: () => void;
  className?: string;
}) {
  const t = useTranslations("modUsers.list");
  const keys = useTranslations("modUsers.shortcuts");
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  const [chosen, setChosen] = useState<ListFilter | null>(null);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const waiting = appeals ? appealRows(appeals) : null;
  const filter: ListFilter =
    chosen ?? (recent.length === 0 && (waiting?.length ?? 0) > 0 ? "appeals" : "recent");
  const rows: Row[] =
    filter === "recent"
      ? recent.map((r) => ({ from: "recent", id: r.id, name: r.name, r }))
      : (waiting ?? []).map((a) => ({
          from: "appeals",
          id: a.id,
          name: null,
          kind: a.kind,
          at: a.at,
        }));
  const shown = rows.filter((r) => matchRow(r, q));
  const counts: Record<ListFilter, number> = {
    recent: recent.length,
    appeals: waiting?.length ?? 0,
  };
  const active = Math.min(cursor, shown.length - 1);

  useShortcuts({
    next: () => setCursor((c) => stepIndex(Math.min(c, shown.length - 1), 1, shown.length)),
    prev: () => setCursor((c) => stepIndex(Math.min(c, shown.length - 1), -1, shown.length)),
    open: () => {
      const row = shown[active];
      if (row) onOpen(row.id);
    },
    search: () => input.current?.focus(),
  });
  useEffect(() => {
    if (active >= 0)
      document.getElementById(`account-row-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <section
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-xl border border-line-hi bg-panel shadow-md",
        !wide && "lg:sticky lg:top-24 lg:max-h-[calc(100dvh-120px)]",
        className,
      )}
      aria-label={t("aria")}
      data-testid="account-list"
    >
      <div className="border-b border-line2 px-3.5 pt-3.5 pb-3">
        <label className="relative block">
          <Icon
            name="search"
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            ref={input}
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursor(-1);
            }}
            placeholder={t("search")}
            aria-label={t("search")}
            className="h-10 w-full rounded-tile border border-line-hi bg-input ps-9 pe-10 text-[13.5px] text-text outline-none focus:border-text"
            data-testid="account-list-search"
          />
          <Kbd className="absolute end-2.5 top-1/2 -translate-y-1/2 max-sm:hidden">
            {keyOf("search")}
          </Kbd>
        </label>
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label={t("filtersAria")}>
          {LIST_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => {
                setChosen(f);
                setCursor(-1);
              }}
              className={cn(
                "inline-flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
                filter === f
                  ? "border-text bg-text text-bg"
                  : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
              )}
              data-testid={`list-filter-${f}`}
            >
              {t(`filters.${f}` as "filters.recent")}
              <span className="font-mono text-[10.5px] opacity-70">{counts[f]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {filter === "appeals" && waiting === null ? (
          <div className="flex flex-col gap-2 p-3.5">
            <Skeleton className="h-12 rounded-tile" />
            <Skeleton className="h-12 rounded-tile" />
          </div>
        ) : shown.length === 0 && q ? (
          <p className="m-0 px-[18px] py-6 text-[13px] leading-normal text-muted">{t("noMatch")}</p>
        ) : shown.length === 0 ? (
          <EmptyCase
            className={wide ? "min-h-[360px]" : "min-h-[280px]"}
            icon={filter === "recent" ? "users" : "scale"}
            title={filter === "recent" ? t("emptyRecent") : t("emptyAppeals")}
            text={
              filter === "recent"
                ? t("noRecent")
                : appealsFailed
                  ? t("appealsFailed")
                  : t("noAppeals")
            }
            action={
              filter === "recent" && waiting?.[0]
                ? {
                    label: t("openOldestAppeal"),
                    onClick: () => onOpen(waiting[0]!.id),
                    testId: "list-open-oldest",
                  }
                : null
            }
            keys={[
              { keys: ["J", "K"], label: t("move") },
              { keys: ["↵"], label: t("open") },
              { keys: ["/"], label: keys("search") },
            ]}
            testId="account-list-empty"
          />
        ) : (
          <ul className="m-0 list-none p-0" data-testid="account-rows">
            {shown.map((row, i) => (
              <li key={`${row.from}-${row.id}`}>
                <Link
                  id={`account-row-${i}`}
                  href={hrefOf(row.id)}
                  aria-current={row.id === currentId ? "page" : undefined}
                  className={cn(
                    "relative grid grid-cols-[30px_minmax(0,1fr)_auto] items-center gap-2.5 border-b border-line2 px-3.5 py-2.5 text-text no-underline hover:bg-panel2",
                    wide && "px-5 py-3",
                    row.id === currentId && "bg-panel2",
                    i === active && "outline-2 -outline-offset-2 outline-line-hi outline-solid",
                  )}
                  data-testid="account-row"
                >
                  {row.id === currentId ? (
                    <span aria-hidden className="absolute inset-y-0 start-0 w-[3px] bg-red" />
                  ) : null}
                  <Avatar size="sm" tone={row.from === "recent" ? "dark" : "plain"}>
                    {row.from === "recent" ? (
                      initialsOf(row.name, row.id)
                    ) : (
                      <Icon name="scale" size={14} />
                    )}
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-bold">
                      {row.name ?? (row.from === "appeals" ? t("appellant") : t("noName"))}
                    </span>
                    <span className="flex flex-wrap items-center gap-1 text-[11.5px] text-muted">
                      <Mono>{shortId(row.id)}</Mono>
                      {row.from === "recent" ? (
                        <>
                          <RoleChip role={row.r.role} />
                          {row.r.status !== "active" ? <StatusChip status={row.r.status} /> : null}
                        </>
                      ) : row.kind && SANCTION_KINDS.some((k) => k.id === row.kind) ? (
                        <span className="truncate">
                          {t(`appealKind.${row.kind}` as "appealKind.filing_suspended")}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[11px]",
                      row.from === "appeals" && ageTone(row.at, now) === "red"
                        ? "font-bold text-red-text"
                        : "text-muted",
                    )}
                  >
                    {/* an account opened after this list was drawn reads "now", not "in 1 s" */}
                    {format.relativeTime(
                      new Date(
                        Math.min(row.from === "recent" ? row.r.at : Date.parse(row.at), now),
                      ),
                      now,
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line2 px-3.5 py-2.5 text-[11.5px] text-muted">
        <span className="inline-flex items-center gap-1">
          <Kbd>{keyOf("next").toUpperCase()}</Kbd>
          <Kbd>{keyOf("prev").toUpperCase()}</Kbd>
          {t("move")}
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd>↵</Kbd>
          {t("open")}
        </span>
        <span className="flex-1" />
        {filter === "recent" && recent.length ? (
          <button
            type="button"
            onClick={onForget}
            className="border-0 bg-transparent p-0 text-[11.5px] font-bold text-muted hover:text-text"
            data-testid="list-forget"
          >
            {t("forget")}
          </button>
        ) : null}
      </div>
      <p className="m-0 border-t border-line2 px-3.5 py-2 text-[11px] text-faint">
        {filter === "recent"
          ? t("recentNote")
          : t("appealsNote", { red: THRESHOLDS.appealRedHours })}
      </p>
    </section>
  );
}
