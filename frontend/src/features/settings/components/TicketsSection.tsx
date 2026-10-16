"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button, Icon } from "@/components/ui";
import { useTicketWindow } from "@/features/shell";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import { myTicket, myTickets, readTicket, writeOnTicket, type TicketRow } from "../api";
import { TICKET_FILTERS } from "../data";

type Row = TicketRow & Record<string, unknown>;

/**
 * Mes tickets (drawing: paper tickets with a stub and a state stamp; one opens into its thread
 * with the moderator). "Nouveau ticket" opens the same window as "Contacter un modérateur".
 */
export function TicketsSection() {
  const t = useTranslations("settings.tickets");
  const tm = useTranslations("settings.tickets2");
  const format = useFormatter();
  const locale = useLocale();
  const { openTicket } = useTicketWindow();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState<(typeof TICKET_FILTERS)[number]>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    const c = new AbortController();
    myTickets(c.signal).then(
      (r) => {
        setRows(r.items as Row[]);
        setNext(r.next_cursor);
      },
      () => setRows([]),
    );
    return () => c.abort();
  }, []);
  // "Voir plus": the next page of older tickets, added under the ones shown
  const more = async () => {
    if (!next) return;
    setLoadingMore(true);
    try {
      const r = await myTickets(undefined, next);
      setRows((x) => [...(x ?? []), ...(r.items as Row[])]);
      setNext(r.next_cursor);
    } catch {
      // the button stays: she can try again
    } finally {
      setLoadingMore(false);
    }
  };
  const isOpen = (r: Row) => r.status !== "handled";
  const shown = (rows ?? []).filter(
    (r) => filter === "all" || (filter === "open" ? isOpen(r) : !isOpen(r)),
  );
  const count = (f: (typeof TICKET_FILTERS)[number]) =>
    (rows ?? []).filter((r) => f === "all" || (f === "open" ? isOpen(r) : !isOpen(r))).length;
  return (
    <div className="px-5 py-4" data-testid="tickets-section">
      <div className="flex flex-wrap items-center gap-2">
        {TICKET_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold",
              filter === f ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
            )}
          >
            {t(`filters.${f}`)}{" "}
            <span className="font-mono text-[10.5px] opacity-70">{count(f)}</span>
          </button>
        ))}
        <span className="flex-1" />
        <Button onClick={() => openTicket()} data-testid="new-ticket">
          {t("new")}
        </Button>
      </div>
      {rows && !rows.length ? (
        <p className="m-0 mt-4 rounded-lg border border-dashed border-line p-6 text-center text-[13.5px] text-muted">
          {t("none")}
        </p>
      ) : null}
      <ul className="m-0 mt-4 flex list-none flex-col gap-3 p-0">
        {shown.map((r) => {
          const handled = !isOpen(r);
          return (
            <li key={String(r.id)}>
              <article
                className="grid grid-cols-[76px_minmax(0,1fr)] overflow-hidden rounded-lg border border-line bg-panel"
                data-testid="ticket-row"
              >
                <span className="flex flex-col items-center justify-center gap-1 border-e border-dashed border-line-hi bg-panel2 py-3">
                  <Icon name="clipboard" size={15} className="text-muted" />
                  <span className="font-mono text-[10px] font-bold">#{String(r.number)}</span>
                </span>
                <div className="min-w-0 p-3">
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      aria-expanded={open === r.id}
                      onClick={() => {
                        setOpen(open === r.id ? null : String(r.id));
                        if (r.unread_answer) void readTicket(String(r.id)).catch(() => undefined);
                      }}
                      className="min-w-0 flex-1 border-0 bg-transparent p-0 text-start text-text"
                    >
                      <span className="block font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                        {label(r.subject_name, locale) || String(r.subject)}
                      </span>
                      <strong className="block truncate text-[14px]">
                        {label(r.reason_name, locale) || String(r.reason)}
                        {r.target_label ? ` (${String(r.target_label)})` : ""}
                      </strong>
                      <span className="text-[11.5px] text-muted">
                        {r.created_at
                          ? format.relativeTime(new Date(String(r.created_at)), now)
                          : ""}
                        {r.unread_answer ? ` · ${t("newAnswer")}` : ""}
                      </span>
                    </button>
                    <span
                      className={cn(
                        "-rotate-3 rounded-sm border-2 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.1em] uppercase",
                        handled ? "border-green text-green" : "border-warn-text text-warn-text",
                      )}
                    >
                      {label(r.status_name, locale) || String(r.status)}
                    </span>
                  </div>
                  {open === r.id ? <Thread id={String(r.id)} handled={handled} /> : null}
                </div>
              </article>
            </li>
          );
        })}
      </ul>
      {next ? (
        <div className="mt-3 flex justify-center">
          <Button
            variant="secondary"
            size="sm"
            disabled={loadingMore}
            onClick={() => void more()}
            data-testid="tickets-more"
          >
            {tm("more")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function label(v: unknown, locale: string): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as Record<string, string>;
    return o[locale] ?? o.fr ?? "";
  }
  return "";
}

function Thread({ id, handled }: { id: string; handled: boolean }) {
  const t = useTranslations("settings.tickets");
  const format = useFormatter();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [text, setText] = useState("");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    myTicket(id, c.signal).then(
      (d) => setData(d as Record<string, unknown>),
      () => undefined,
    );
    return () => c.abort();
  }, [id, tick]);
  const messages =
    (data?.messages as
      { id: string; from_staff: boolean; body: string; at: string }[] | undefined) ?? [];
  return (
    <div className="mt-3 border-t border-line2 pt-3" data-testid="ticket-thread">
      {data?.body ? (
        <p className="m-0 text-[13px]">
          <strong className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
            {t("you")} ·{" "}
          </strong>
          {String(data.body)}
        </p>
      ) : null}
      {messages.map((m) => (
        <p
          key={m.id}
          className={cn("m-0 mt-2 text-[13px]", m.from_staff && "border-s-2 border-green ps-2.5")}
        >
          <strong className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
            {t(m.from_staff ? "moderator" : "you")} ·{" "}
            {format.dateTime(new Date(m.at), { dateStyle: "short", timeStyle: "short" })}
          </strong>
          <br />
          {m.body}
        </p>
      ))}
      {handled ? null : (
        <form
          className="mt-3 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (text.trim().length < 2) return;
            await writeOnTicket(id, text.trim()).catch(() => undefined);
            setText("");
            setTick((n) => n + 1);
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("addPh")}
            aria-label={t("addPh")}
            className="h-9 flex-1 rounded-md border border-line bg-input px-3 text-[13px] text-text outline-none"
          />
          <Button type="submit" size="sm" disabled={text.trim().length < 2}>
            {t("send")}
          </Button>
        </form>
      )}
    </div>
  );
}
