"use client";

import { useLocale, useTranslations } from "next-intl";

import { Mono } from "@/components/ui";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import type { TicketRow } from "../api";
import { hoursBetween, nameIn, RELATED_MAX } from "../data";
import type { FactsProps } from "./CaseFacts";
import { CARD, Fact, IdLine, LABEL, PersonLink, useNoteText, useNow, When } from "./parts";

/** Sent, due, first answer (and after how long), last message, handled, who has it. */
export function TimingFacts({ ticket }: FactsProps) {
  const t = useTranslations("modTickets.facts.timing");
  const format = useFormatter();
  const now = useNow();
  const first = hoursBetween(ticket.created_at, ticket.first_answer_at);
  return (
    <section className={CARD} data-testid="facts-timing">
      <p className={LABEL}>{t("k")}</p>
      <div className="mt-2">
        <Fact k={t("created")}>
          <When at={ticket.created_at} />
          <span className="block text-[11px] font-normal text-faint">
            {format.relativeTime(new Date(ticket.created_at), now)}
          </span>
        </Fact>
        <Fact k={t("due")}>
          <When at={ticket.due_at} />
          {ticket.overdue ? (
            <span className="block text-[11px] text-red-text">{t("overdue")}</span>
          ) : null}
        </Fact>
        <Fact k={t("firstAnswer")}>
          {ticket.first_answer_at ? (
            <>
              <When at={ticket.first_answer_at} />
              {first !== null ? (
                <span className="block text-[11px] font-normal text-faint">
                  {t("firstAfter", { h: first })}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-muted">{t("none")}</span>
          )}
        </Fact>
        <Fact k={t("lastMessage")}>
          {ticket.last_message_at ? <When at={ticket.last_message_at} /> : t("none")}
        </Fact>
        <Fact k={t("handled")}>
          {ticket.handled_at ? <When at={ticket.handled_at} /> : t("none")}
        </Fact>
        <Fact k={t("assignee")}>
          {ticket.assigned_to ? (
            <PersonLink person={ticket.assigned_to} />
          ) : (
            <span className="text-muted">{t("nobody")}</span>
          )}
        </Fact>
        <Fact k={t("counts")}>
          <Mono className="text-[12px]">
            {t("countsValue", { m: ticket.messages_count, p: ticket.proofs_count })}
          </Mono>
        </Fact>
      </div>
    </section>
  );
}

/** Every status step the API keeps: which status, who moved it, when, the internal note. */
export function HistoryFacts({ ticket, statuses }: FactsProps) {
  const t = useTranslations("modTickets.facts.history");
  const locale = useLocale();
  const noteText = useNoteText();
  return (
    <section className={CARD} data-testid="facts-history">
      <p className={LABEL}>{t("k")}</p>
      {ticket.history.length === 0 ? (
        <p className="m-0 mt-2 text-[13px] text-muted">{t("empty")}</p>
      ) : (
        <ol className="m-0 mt-2.5 flex list-none flex-col p-0">
          {ticket.history.map((h, i) => {
            const ref = statuses.find((s) => s.code === h.status);
            const last = i === ticket.history.length - 1;
            const note = noteText(h);
            return (
              <li key={`${h.status}-${h.at}-${i}`} className="relative flex gap-2.5 pb-3 last:pb-0">
                {last ? null : (
                  <span aria-hidden className="absolute start-[4px] top-3 bottom-0 w-px bg-line" />
                )}
                <span
                  aria-hidden
                  className={cn(
                    "mt-1 size-[9px] shrink-0 rounded-full border-2",
                    last ? "border-text bg-text" : "border-line-hi bg-panel",
                  )}
                />
                <span className="min-w-0 flex-1 text-[12.5px] leading-snug">
                  <strong className="block text-text">
                    {ref ? nameIn(ref.name, locale) : h.status}
                  </strong>
                  <span className="text-muted">
                    <When at={h.at} />
                    {h.by ? (
                      <>
                        {" · "}
                        <PersonLink person={h.by} className="text-muted" />
                      </>
                    ) : null}
                  </span>
                  {note ? (
                    <span className="mt-0.5 block [overflow-wrap:anywhere] text-faint italic">
                      {t("note", { note })}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** Other tickets of the same author, and about the same thing, among the rows already loaded. */
export function RelatedFacts({ ticket, queue, onOpen }: FactsProps) {
  const t = useTranslations("modTickets.facts.related");
  const others = queue.filter((r) => r.id !== ticket.id);
  const byAuthor = others.filter((r) => r.author.user_id === ticket.author.user_id);
  const sameTarget = ticket.target_label
    ? others.filter((r) => r.target_label === ticket.target_label && r.subject === ticket.subject)
    : [];
  return (
    <section className={CARD} data-testid="facts-related">
      <p className={LABEL}>{t("k")}</p>
      {byAuthor.length === 0 && sameTarget.length === 0 ? (
        <p className="m-0 mt-2 text-[13px] text-muted">{t("none")}</p>
      ) : null}
      {byAuthor.length ? (
        <Group
          title={t("byAuthor", { nickname: ticket.author.nickname })}
          rows={byAuthor}
          onOpen={onOpen}
        />
      ) : null}
      {sameTarget.length ? (
        <Group
          title={t("sameTarget", { label: ticket.target_label ?? "" })}
          rows={sameTarget}
          onOpen={onOpen}
        />
      ) : null}
    </section>
  );
}

function Group({
  title,
  rows,
  onOpen,
}: {
  title: string;
  rows: readonly TicketRow[];
  onOpen: (id: string) => void;
}) {
  const locale = useLocale();
  return (
    <div className="mt-2.5">
      <p className="m-0 flex items-baseline gap-2 text-[12px] font-semibold text-muted">
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <Mono className="text-[11px] text-faint">{rows.length}</Mono>
      </p>
      <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0">
        {rows.slice(0, RELATED_MAX).map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onOpen(r.id)}
              className="flex w-full items-center gap-2 rounded-md border border-line2 bg-transparent px-2.5 py-1.5 text-start text-[12.5px] text-text hover:border-line-hi hover:bg-panel2"
              data-testid="facts-related-row"
            >
              <Mono className="font-bold">{r.number}</Mono>
              <span className="min-w-0 flex-1 truncate text-muted">
                {nameIn(r.reason_name, locale)}
              </span>
              <span className="shrink-0 text-[11px] text-faint">
                {nameIn(r.status_name, locale)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The ids, short, with their copy buttons. */
export function IdFacts({ ticket }: FactsProps) {
  const t = useTranslations("modTickets.facts.ids");
  return (
    <section className={CARD} data-testid="facts-ids">
      <p className={LABEL}>{t("k")}</p>
      <div className="mt-2">
        <Fact k={t("ticket")}>
          <IdLine id={ticket.id} label={t("copyTicket")} />
        </Fact>
        <Fact k={t("author")}>
          <IdLine id={ticket.author.user_id} label={t("copyAuthor")} />
        </Fact>
        {ticket.target?.id ? (
          <Fact k={t("target")}>
            <IdLine id={ticket.target.id} label={t("copyTarget")} />
          </Fact>
        ) : null}
        {ticket.conversation ? (
          <Fact k={t("conversation")}>
            <IdLine id={ticket.conversation.id} label={t("copyConversation")} />
          </Fact>
        ) : null}
      </div>
    </section>
  );
}
