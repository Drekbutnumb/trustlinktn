"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button, Chip, Icon, toast, useCursorPagination } from "@/components/ui";
import { ModerationFrame, refreshModCounts } from "@/features/shell";
import { getPathname } from "@/i18n";
import type { Locale } from "@/i18n/routing";
import { useMe } from "@/lib/api";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  listTickets,
  ticketReference,
  type TicketCounts,
  type TicketReference,
  type TicketRow,
} from "../api";
import {
  asView,
  isOpenStatus,
  matchesQuery,
  moveCursor,
  nextOpenId,
  PAGE_SIZE,
  STATUS_EDGES,
  VIEWS,
  type ViewId,
} from "../data";
import { PickCase } from "./PickCase";
import { TicketCase, type Decision } from "./TicketCase";
import { TicketQueue } from "./TicketQueue";
import { useShortcuts } from "./useShortcuts";

/**
 * Moderation › Tickets: the queue on the left (filters with the API's counts, oldest waiting
 * first with its age), the opened ticket in the middle (its thread, the answer box with ready
 * replies, the decisions bar), its facts on the right. The opened ticket is in the URL
 * (/moderation/tickets/<id>), so a link opens the same case; the filters are in the query.
 * On a phone: the queue, then the case.
 */
export function TicketsScreen({ ticketId = null }: { ticketId?: string | null }) {
  const t = useTranslations("modTickets");
  const params = useSearchParams();
  const locale = useLocale() as Locale;
  const { me } = useMe();
  const [view, setView] = useState<ViewId>(() => asView(params.get("part")));
  const [status, setStatus] = useState<string>(() => params.get("status") || STATUS_EDGES.first);
  const [subject, setSubject] = useState<string | null>(() => params.get("subject"));
  const [openId, setOpenId] = useState<string | null>(() => ticketId ?? params.get("id"));
  const [cursorId, setCursorId] = useState<string | null>(openId);
  const [q, setQ] = useState("");
  const [counts, setCounts] = useState<TicketCounts | null>(null);
  const [reference, setReference] = useState<TicketReference | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const c = new AbortController();
    ticketReference(c.signal).then(setReference, () => undefined);
    return () => c.abort();
  }, []);

  const assigned = VIEWS.find((v) => v.id === view)?.assigned ?? null;
  const list = useCursorPagination<TicketRow>(
    (cursor, signal) =>
      listTickets(
        {
          status: status === STATUS_EDGES.last ? null : status,
          subject,
          assigned,
          cursor,
          limit: PAGE_SIZE,
        },
        signal,
      ).then((page) => {
        setCounts(page.counts);
        return page;
      }),
    { key: `${view}|${status}|${subject ?? ""}` },
  );

  const statuses = reference?.statuses;
  const isOpen = useCallback((r: TicketRow) => isOpenStatus(r.status, statuses), [statuses]);
  const shown = useMemo(
    () => (q ? list.items.filter((r) => matchesQuery(r, q, locale)) : list.items),
    [list.items, q, locale],
  );

  /** The URL says what is shown: the case in the path, the filters in the query. */
  const writeUrl = useCallback(
    (next: { view?: ViewId; status?: string; subject?: string | null; id?: string | null }) => {
      const v = next.view ?? view;
      const s = next.status ?? status;
      const sub = next.subject === undefined ? subject : next.subject;
      const id = next.id === undefined ? openId : next.id;
      const query: Record<string, string> = {};
      if (v !== "queue") query.part = v;
      if (s !== STATUS_EDGES.first) query.status = s;
      if (sub) query.subject = sub;
      const pathname = id ? moderationHref("tickets", id) : moderationHref("tickets");
      window.history.replaceState(null, "", getPathname({ href: { pathname, query }, locale }));
    },
    [view, status, subject, openId, locale],
  );

  const open = useCallback(
    (id: string | null) => {
      setOpenId(id);
      if (id) setCursorId(id);
      writeUrl({ id });
    },
    [writeUrl],
  );

  const ids = shown.map((r) => r.id);
  useShortcuts("list", {
    next: () => setCursorId((c) => moveCursor(ids, c, 1)),
    prev: () => setCursorId((c) => moveCursor(ids, c, -1)),
    open: () => {
      const id = cursorId && ids.includes(cursorId) ? cursorId : ids[0];
      if (id) open(id);
    },
    search: () => searchRef.current?.focus(),
  });

  const refresh = () => {
    refreshModCounts();
    void list.reload();
  };

  /** After a decision: the fact in a toast, the list again, the next case when this one closed. */
  const decided = (d: Decision) => {
    refreshModCounts();
    const nextId = d.closed ? nextOpenId(shown, openId, isOpen) : null;
    const nextRow = nextId ? shown.find((r) => r.id === nextId) : null;
    toast.success(d.fact, {
      description: nextRow ? t("toast.next", { number: nextRow.number }) : d.detail,
    });
    void list.reload();
    if (d.closed) open(nextId);
  };

  const subs = VIEWS.map((v) => ({
    id: v.id,
    label: t(`views.${v.id}`),
    count: v.id === "queue" ? (counts?.open ?? undefined) : undefined,
  }));

  return (
    <ModerationFrame
      section="tickets"
      subs={subs}
      sub={view}
      onSub={(id) => {
        const v = asView(id);
        setView(v);
        writeUrl({ view: v });
      }}
      actions={
        <span className="flex flex-wrap items-center gap-2">
          {counts?.overdue ? (
            <Chip variant="warn" size="md" dot data-testid="tickets-overdue">
              {t("overdueChip", { n: counts.overdue })}
            </Chip>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            loading={list.loading}
            data-testid="tickets-refresh"
          >
            <Icon name="refresh" size={14} />
            {t("refresh")}
          </Button>
        </span>
      }
    >
      <div
        className="@container"
        data-testid="mod-tickets"
        data-has-case={openId ? "true" : "false"}
      >
        <div className="grid h-[calc(100dvh-290px)] min-h-[560px] grid-cols-1 overflow-hidden rounded-xl border border-line-hi bg-panel shadow-lg max-[860px]:h-[calc(100dvh-200px)] @min-[760px]:grid-cols-[288px_minmax(0,1fr)] @min-[960px]:grid-cols-[264px_minmax(0,1fr)_256px]">
          <TicketQueue
            className={cn(openId && "@max-[759px]:hidden")}
            list={list}
            items={shown}
            counts={counts}
            reference={reference}
            status={status}
            onStatus={(s) => {
              setStatus(s);
              writeUrl({ status: s });
            }}
            subject={subject}
            onSubject={(s) => {
              setSubject(s);
              writeUrl({ subject: s });
            }}
            q={q}
            onQ={setQ}
            searchRef={searchRef}
            openId={openId}
            cursorId={cursorId}
            onOpen={open}
            isOpen={isOpen}
            meId={me?.id ?? null}
          />
          {openId ? (
            <TicketCase
              key={openId}
              id={openId}
              meId={me?.id ?? null}
              reference={reference}
              queue={list.items}
              onDecided={decided}
              onOpen={open}
              onClose={() => open(null)}
            />
          ) : (
            <PickCase
              className="@max-[759px]:hidden"
              first={shown.find(isOpen) ?? null}
              loading={list.loading}
              onOpen={open}
            />
          )}
        </div>
      </div>
    </ModerationFrame>
  );
}
