"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import type { HistoryStep, StatusRef, ThreadMessage, Ticket } from "../api";
import { nameIn } from "../data";
import { PersonLink, useNoteText, When } from "./parts";
import { ProofList } from "./ProofList";
import styles from "./tickets.module.css";

type Entry =
  | { kind: "message"; at: string; m: ThreadMessage }
  | { kind: "step"; at: string; h: HistoryStep; first: boolean };

/** Messages and status steps in time order; at the same instant the message comes first. */
function entriesOf(ticket: Ticket): Entry[] {
  const all: Entry[] = [
    ...ticket.messages.map((m) => ({ kind: "message" as const, at: m.at, m })),
    ...ticket.history.map((h, i) => ({ kind: "step" as const, at: h.at, h, first: i === 0 })),
  ];
  return all.sort(
    (a, b) =>
      Date.parse(a.at) - Date.parse(b.at) ||
      (a.kind === b.kind ? 0 : a.kind === "message" ? -1 : 1),
  );
}

/**
 * The thread: what the author wrote with the proof files, the reported conversation when there is
 * one, then the answers and the status steps (with their internal notes) as they happened.
 */
export function CaseThread({
  ticket,
  statuses,
  loadedAt,
  onRenewLinks,
  conversation,
}: {
  ticket: Ticket;
  statuses: readonly StatusRef[];
  loadedAt: number;
  onRenewLinks: () => void;
  conversation?: ReactNode;
}) {
  const t = useTranslations("modTickets.case");
  return (
    <div
      className={cn(styles.flow, "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-5")}
      data-testid="ticket-thread"
    >
      <Bubble
        side="them"
        who={<PersonLink person={ticket.author} />}
        at={ticket.created_at}
        testId="ticket-body"
      >
        <p
          dir="auto"
          className="m-0 text-[14px] leading-[1.55] [overflow-wrap:anywhere] whitespace-pre-wrap"
        >
          {ticket.body}
        </p>
        {ticket.proofs.length ? (
          <ProofList proofs={ticket.proofs} loadedAt={loadedAt} onRenew={onRenewLinks} />
        ) : (
          <p className="m-0 mt-2 text-[11.5px] text-faint">{t("noProof")}</p>
        )}
      </Bubble>
      {conversation}
      {entriesOf(ticket).map((e) =>
        e.kind === "message" ? (
          <Bubble
            key={e.m.id}
            side={e.m.from_staff ? "us" : "them"}
            who={
              e.m.from_staff ? <strong>{t("staff")}</strong> : <PersonLink person={ticket.author} />
            }
            at={e.m.at}
            testId="ticket-message"
          >
            <p
              dir="auto"
              className="m-0 text-[14px] leading-[1.55] [overflow-wrap:anywhere] whitespace-pre-wrap"
            >
              {e.m.body}
            </p>
          </Bubble>
        ) : (
          <Step key={`${e.h.status}-${e.at}`} h={e.h} first={e.first} statuses={statuses} />
        ),
      )}
    </div>
  );
}

function Bubble({
  side,
  who,
  at,
  children,
  testId,
}: {
  side: "them" | "us";
  who: ReactNode;
  at: string;
  children: ReactNode;
  testId: string;
}) {
  return (
    <div
      className={cn(
        "max-w-[min(560px,86%)] rounded-lg px-3.5 py-2.5",
        side === "us" ? cn(styles.us, "self-end") : cn(styles.them, "self-start"),
      )}
      data-testid={testId}
      data-side={side}
    >
      <p
        className={cn(
          "m-0 mb-1 flex flex-wrap items-baseline gap-x-2 text-[12px]",
          side === "us" ? "[&_a]:text-bg [&_span]:text-bg/70" : undefined,
        )}
      >
        {who}
        <When at={at} />
      </p>
      {children}
    </div>
  );
}

/** A status step, as a dashed system line: the status, who moved it, when, the internal note. */
function Step({
  h,
  first,
  statuses,
}: {
  h: HistoryStep;
  first: boolean;
  statuses: readonly StatusRef[];
}) {
  const t = useTranslations("modTickets.case");
  const locale = useLocale();
  const noteText = useNoteText();
  const ref = statuses.find((s) => s.code === h.status);
  return (
    <div className={cn(styles.sys, "my-1")} data-testid="ticket-step">
      <span className="max-w-[80%] text-center text-[11.5px] leading-normal text-muted">
        {t("stepK")}{" "}
        <strong className="text-text">{ref ? nameIn(ref.name, locale) : h.status}</strong>
        {" · "}
        {h.by ? (
          <>
            {t("stepBy")} <PersonLink person={h.by} className="text-muted" />
          </>
        ) : first ? (
          t("stepSent")
        ) : (
          t("stepSystem")
        )}
        {" · "}
        <When at={h.at} />
        {h.note ? (
          <span className="block text-faint italic">
            {t("stepNote", { note: noteText(h.note) })}
          </span>
        ) : null}
      </span>
    </div>
  );
}
