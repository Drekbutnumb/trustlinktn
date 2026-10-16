"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, type RefObject } from "react";

import { EmptyState, Icon, Kbd, LoadMore, Skeleton, type CursorPagination } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { TicketCounts, TicketReference, TicketRow as Row } from "../api";
import { countFor, nameIn, STATUS_EDGES, targetLook } from "../data";
import { EmptyCase, useErrorText, useFadeMask, useNow } from "./parts";
import { TicketRow } from "./TicketRow";

/**
 * The queue card: a search in the loaded rows, the status chips (two rows at most) with the late
 * answers, the subjects as one scrolling row (its hidden ends fade), the rows, more.
 */
export function TicketQueue({
  className,
  list,
  items,
  counts,
  reference,
  status,
  onStatus,
  subject,
  onSubject,
  q,
  onQ,
  searchRef,
  openId,
  cursorId,
  onOpen,
  isOpen,
  meId,
}: {
  className?: string;
  list: CursorPagination<Row>;
  items: readonly Row[];
  counts: TicketCounts | null;
  reference: TicketReference | null;
  status: string;
  onStatus: (s: string) => void;
  subject: string | null;
  onSubject: (s: string | null) => void;
  q: string;
  onQ: (q: string) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  openId: string | null;
  cursorId: string | null;
  onOpen: (id: string) => void;
  isOpen: (r: Row) => boolean;
  meId: string | null;
}) {
  const t = useTranslations("modTickets.list");
  const locale = useLocale();
  const subjectsRow = useRef<HTMLDivElement>(null);
  const subjectsMask = useFadeMask(subjectsRow);
  const now = useNow();
  const errorText = useErrorText();

  // J / K keep the highlighted row in view.
  useEffect(() => {
    if (!cursorId) return;
    document
      .querySelector(`[data-ticket-id="${CSS.escape(cursorId)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [cursorId]);

  const codes = (reference?.statuses ?? []).map((s) => s.code);
  const chips: { code: string; label: string }[] = [
    { code: STATUS_EDGES.first, label: t("open") },
    ...(reference?.statuses ?? []).map((s) => ({ code: s.code, label: nameIn(s.name, locale) })),
    { code: STATUS_EDGES.last, label: t("all") },
  ];
  const countsMap = counts as unknown as Partial<Record<string, number>> | null;

  return (
    <section
      aria-label={t("aria")}
      className={cn(
        "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-line-hi bg-panel shadow-md",
        className,
      )}
      data-testid="ticket-queue"
    >
      <div className="flex flex-col gap-2.5 border-b border-line2 px-3.5 pt-3.5 pb-3">
        <label className="relative block">
          <Icon
            name="search"
            size={15}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            ref={searchRef}
            type="search"
            value={q}
            onChange={(e) => onQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                onQ("");
                e.currentTarget.blur();
              }
            }}
            placeholder={t("search")}
            aria-label={t("searchAria")}
            className="h-10 w-full rounded-tile border border-line-hi bg-input ps-9 pe-9 text-[13.5px] text-text outline-none placeholder:text-muted focus:border-text"
            data-testid="tickets-search"
          />
          <Kbd className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2">/</Kbd>
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("statusAria")}>
          {chips.map((c) => {
            const n = countFor(countsMap, c.code, codes);
            return (
              <button
                key={c.code}
                type="button"
                aria-pressed={status === c.code}
                onClick={() => onStatus(c.code)}
                className={cn(
                  "inline-flex h-[28px] items-center gap-1 rounded-full border px-2.5 text-[12px] font-bold whitespace-nowrap",
                  status === c.code
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
                )}
                data-testid={`tickets-status-${c.code}`}
              >
                {c.label}
                {n !== undefined ? (
                  <span className="font-mono text-[10.5px] opacity-70">{n}</span>
                ) : null}
              </button>
            );
          })}
          {counts?.overdue ? (
            <span
              className="inline-flex h-[28px] items-center gap-1 rounded-full border border-line px-2.5 text-[12px] font-semibold whitespace-nowrap text-muted"
              data-testid="tickets-overdue"
            >
              <span className="font-mono font-bold text-red-text">{counts.overdue}</span>
              {t("overdue", { n: counts.overdue })}
            </span>
          ) : null}
        </div>
        {reference?.subjects.length ? (
          <div
            ref={subjectsRow}
            className="-mx-3.5 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-3.5 [&::-webkit-scrollbar]:hidden"
            style={
              subjectsMask ? { maskImage: subjectsMask, WebkitMaskImage: subjectsMask } : undefined
            }
            role="group"
            aria-label={t("subjectAria")}
          >
            {[null, ...reference.subjects.map((s) => s.code)].map((code) => {
              const s = reference.subjects.find((x) => x.code === code);
              return (
                <button
                  key={code ?? "any"}
                  type="button"
                  aria-pressed={subject === code}
                  onClick={() => onSubject(code)}
                  className={cn(
                    "inline-flex h-[26px] shrink-0 items-center rounded-sm border px-2.5 text-[12px] font-semibold whitespace-nowrap",
                    subject === code
                      ? "border-line-hi bg-panel2 text-text"
                      : "border-transparent bg-transparent text-muted hover:text-text",
                  )}
                  data-testid={`tickets-subject-${code ?? "any"}`}
                >
                  {s ? nameIn(s.name, locale) : t("allSubjects")}
                </button>
              );
            })}
          </div>
        ) : null}
        {q ? (
          <p className="m-0 text-[11.5px] text-faint" role="status">
            {t("searchNote", { n: items.length, total: list.items.length })}
          </p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto" data-testid="ticket-rows">
        {list.status === "loading" || list.status === "idle" ? (
          <div className="flex flex-col gap-3 p-4" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex flex-col gap-2">
                <Skeleton className="h-3.5 w-1/3" />
                <Skeleton className="h-3 w-4/5" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </div>
        ) : list.status === "error" ? (
          <div className="p-4">
            <EmptyState
              size="sm"
              align="start"
              title={t("error")}
              text={errorText(list.error)}
              action={
                <button
                  type="button"
                  onClick={() => void list.reload()}
                  className="h-8 rounded-sm border border-line bg-transparent px-3 text-[12.5px] font-bold text-text"
                >
                  {t("retry")}
                </button>
              }
            />
          </div>
        ) : items.length === 0 ? (
          <EmptyCase
            className="min-h-[260px]"
            icon="flag"
            title={q ? t("noMatch") : t("empty")}
            text={q ? undefined : t("emptyText")}
            testId="tickets-empty"
          />
        ) : (
          <ul className="m-0 list-none p-0">
            {items.map((r) => (
              <li key={r.id}>
                <TicketRow
                  row={r}
                  icon={
                    targetLook(reference?.subjects.find((s) => s.code === r.subject)?.target_type)
                      ?.icon ?? "flag"
                  }
                  open={isOpen(r)}
                  current={r.id === openId}
                  cursor={r.id === cursorId}
                  now={now}
                  meId={meId}
                  onOpen={() => onOpen(r.id)}
                />
              </li>
            ))}
          </ul>
        )}
        {q ? null : (
          <LoadMore
            pagination={list}
            label={t("loadMore")}
            loadingLabel={t("loading")}
            endLabel={list.items.length > 0 ? t("end") : undefined}
            errorLabel={t("loadError")}
            retryLabel={t("retry")}
            buttonProps={{ size: "sm" }}
            className="px-3"
            auto
          />
        )}
      </div>

      <footer className="flex items-center gap-x-3 border-t border-line2 px-3.5 py-2.5 text-[11.5px] text-muted max-md:hidden">
        {list.items.length ? <span>{t("loaded", { n: list.items.length })}</span> : null}
        <span className="flex-1" />
        <span className="inline-flex items-center gap-1">
          <Kbd>J</Kbd>
          <Kbd>K</Kbd>
          <Kbd>↵</Kbd>
        </span>
      </footer>
    </section>
  );
}
