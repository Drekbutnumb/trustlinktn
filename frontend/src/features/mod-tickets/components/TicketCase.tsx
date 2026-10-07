"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  Button,
  EmptyState,
  Icon,
  Sheet,
  SheetBody,
  SheetContent,
  SheetHeader,
  SheetTitle,
  Skeleton,
  toast,
} from "@/components/ui";

import {
  answerTicket,
  assignTicket,
  getTicket,
  removeConversationMessage,
  setTicketStatus,
  type ConversationMessage,
  type Ticket,
  type TicketReference,
  type TicketRow,
} from "../api";
import { closingStatus, isOpenStatus, nameIn, staffFrom } from "../data";
import { AssignDialog } from "./AssignDialog";
import { CaseFacts } from "./CaseFacts";
import { CaseHeader, type CaseAction } from "./CaseHeader";
import { CaseThread } from "./CaseThread";
import { Composer } from "./Composer";
import { ConversationBlock } from "./ConversationBlock";
import { useErrorText } from "./parts";
import { StatusDialog } from "./StatusDialog";
import { useShortcuts } from "./useShortcuts";

/** What a decision changed, for the screen's toast; `closed` = open the next case. */
export interface Decision {
  fact: string;
  detail?: string;
  closed: boolean;
}

type DialogState = { kind: "status"; initial: string | null; answer?: string } | { kind: "assign" };

/**
 * One opened ticket: the head with the decisions bar, the thread, the answer box, the facts
 * column (a sheet on narrower screens) and the dialogs. Every decision goes to the API, then the
 * ticket is read again and the screen is told the fact that changed.
 */
export function TicketCase({
  id,
  meId,
  reference,
  queue,
  onDecided,
  onOpen,
  onClose,
}: {
  id: string;
  meId: string | null;
  reference: TicketReference | null;
  queue: readonly TicketRow[];
  onDecided: (d: Decision) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("modTickets");
  const locale = useLocale();
  const errorText = useErrorText();
  const [state, setState] = useState<{ ticket: Ticket | null; error: unknown; at: number }>({
    ticket: null,
    error: null,
    at: 0,
  });
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState<CaseAction | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [factsOpen, setFactsOpen] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  // "Envoyer et marquer traité": once the answer is sent, a retry of the status does not send it again.
  const answerSent = useRef(false);

  useEffect(() => {
    const c = new AbortController();
    getTicket(id, c.signal).then(
      (ticket) => setState({ ticket, error: null, at: Date.now() }),
      (error) => {
        if (!c.signal.aborted) setState({ ticket: null, error, at: 0 });
      },
    );
    return () => c.abort();
  }, [id, round]);

  const refetch = useCallback(async () => {
    const ticket = await getTicket(id);
    setState({ ticket, error: null, at: Date.now() });
    return ticket;
  }, [id]);

  const ticket = state.ticket;
  const statuses = reference?.statuses ?? [];
  const open = ticket ? isOpenStatus(ticket.status, statuses) : true;
  const closing = closingStatus(statuses);
  const canClose = open && !!closing;
  const mine = !!ticket?.assigned_to && ticket.assigned_to.user_id === meId;
  const statusName = (code: string) =>
    nameIn(statuses.find((s) => s.code === code)?.name, locale) || code;

  const act = async (a: CaseAction) => {
    if (!ticket) return;
    if (a === "reply") return textRef.current?.focus();
    if (a === "status") return setDialog({ kind: "status", initial: null });
    if (a === "handled")
      return canClose ? setDialog({ kind: "status", initial: closing }) : undefined;
    if (a === "assign") return setDialog({ kind: "assign" });
    setBusy(a);
    try {
      const r = await assignTicket(ticket.id, a === "release" ? { release: true } : {});
      await refetch().catch(() => undefined);
      onDecided({
        fact: r.assigned_to
          ? t("toast.taken", { number: ticket.number })
          : t("toast.released", { number: ticket.number }),
        closed: false,
      });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  useShortcuts(
    "case",
    {
      reply: () => void act("reply"),
      take: () => void act(mine ? "release" : "take"),
      assign: () => void act("assign"),
      status: () => void act("status"),
      handled: () => void act("handled"),
      close: onClose,
    },
    !!ticket,
  );

  if (!ticket) {
    return state.error ? (
      <div
        className="grid place-items-center p-8 @min-[960px]:col-span-2"
        data-testid="ticket-error"
      >
        <EmptyState
          size="sm"
          icon={<Icon name="alert" size={18} />}
          title={t("case.loadError")}
          text={errorText(state.error)}
          action={
            <span className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setRound((n) => n + 1)}>
                {t("case.retry")}
              </Button>
              <Button variant="ghost" size="sm" onClick={onClose}>
                {t("case.back")}
              </Button>
            </span>
          }
        />
      </div>
    ) : (
      <CaseSkeleton />
    );
  }

  const send = async (text: string): Promise<boolean> => {
    const before = ticket.status;
    try {
      await answerTicket(ticket.id, text);
    } catch (e) {
      toast.error(errorText(e));
      return false;
    }
    const fresh = await refetch().catch(() => null);
    onDecided({
      fact:
        fresh && fresh.status !== before
          ? t("toast.answeredMoved", { number: ticket.number, status: statusName(fresh.status) })
          : t("toast.answered", { number: ticket.number, nickname: ticket.author.nickname }),
      closed: false,
    });
    return true;
  };

  const changeStatus = async (status: string, note: string, answer?: string) => {
    const from = ticket.status;
    if (answer && !answerSent.current) {
      await answerTicket(ticket.id, answer);
      answerSent.current = true;
    }
    const r = await setTicketStatus(ticket.id, status, note);
    setDialog(null);
    const closed = r.changed && !isOpenStatus(r.status, statuses);
    if (!closed) await refetch().catch(() => undefined);
    onDecided({
      fact: r.changed
        ? t("toast.status", {
            number: ticket.number,
            from: statusName(from),
            to: nameIn(r.status_name, locale) || r.status,
          })
        : t("toast.statusSame", { number: ticket.number, status: statusName(r.status) }),
      detail: answer ? t("toast.withAnswer", { nickname: ticket.author.nickname }) : undefined,
      closed,
    });
  };

  const removeMessage = async (m: ConversationMessage, reason: string) => {
    await removeConversationMessage(m.id, reason);
    await refetch().catch(() => undefined);
    onDecided({
      fact: t("toast.removed", { number: ticket.number }),
      detail: t("toast.removedDetail"),
      closed: false,
    });
  };

  const staff = staffFrom(
    [...queue.map((r) => r.assigned_to), ticket.assigned_to, ...ticket.history.map((h) => h.by)],
    meId,
  );
  const facts = <CaseFacts ticket={ticket} statuses={statuses} queue={queue} onOpen={onOpen} />;

  return (
    <>
      <section
        className="flex min-h-0 min-w-0 flex-col"
        aria-label={t("case.aria", { number: ticket.number })}
        data-testid="ticket-case"
        data-ticket={ticket.number}
      >
        <CaseHeader
          ticket={ticket}
          open={open}
          meId={meId}
          canClose={canClose}
          busy={busy}
          onAction={(a) => void act(a)}
          onBack={onClose}
          onFacts={() => setFactsOpen(true)}
        />
        <CaseThread
          ticket={ticket}
          statuses={statuses}
          loadedAt={state.at}
          onRenewLinks={() => void refetch().catch((e) => toast.error(errorText(e)))}
          conversation={
            ticket.conversation ? (
              <ConversationBlock conversation={ticket.conversation} onRemove={removeMessage} />
            ) : null
          }
        />
        <Composer
          ticket={ticket}
          open={open}
          canClose={canClose}
          textRef={textRef}
          onSend={send}
          onSendAndClose={(text) => {
            answerSent.current = false;
            setDialog({ kind: "status", initial: closing, answer: text });
          }}
        />
      </section>
      <aside
        className="hidden min-h-0 flex-col overflow-y-auto border-s border-line2 bg-input p-4 @min-[960px]:flex"
        aria-label={t("facts.aria")}
      >
        {facts}
      </aside>
      <Sheet open={factsOpen} onOpenChange={setFactsOpen}>
        <SheetContent closeLabel={t("case.closeFacts")}>
          <SheetHeader>
            <SheetTitle>{t("case.factsTitle", { number: ticket.number })}</SheetTitle>
          </SheetHeader>
          <SheetBody>{facts}</SheetBody>
        </SheetContent>
      </Sheet>
      {dialog?.kind === "status" ? (
        <StatusDialog
          ticket={ticket}
          statuses={statuses}
          initial={dialog.initial}
          answer={dialog.answer}
          onOpenChange={(o) => (o ? undefined : setDialog(null))}
          onConfirm={(status, note) => changeStatus(status, note, dialog.answer)}
        />
      ) : null}
      {dialog?.kind === "assign" ? (
        <AssignDialog
          ticket={ticket}
          staff={staff}
          onOpenChange={(o) => (o ? undefined : setDialog(null))}
          onConfirm={async (assigneeId) => {
            const r = await assignTicket(ticket.id, { assignee_id: assigneeId });
            setDialog(null);
            await refetch().catch(() => undefined);
            onDecided({
              fact: r.assigned_to
                ? t("toast.assigned", { number: ticket.number, nickname: r.assigned_to.nickname })
                : t("toast.released", { number: ticket.number }),
              closed: false,
            });
          }}
        />
      ) : null}
    </>
  );
}

/** While the ticket loads: the head, two bubbles and the answer box, as grey blocks. */
function CaseSkeleton() {
  return (
    <>
      <div
        className="flex min-h-0 flex-col gap-4 p-5"
        aria-busy="true"
        data-testid="ticket-loading"
      >
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="mt-4 h-24 w-3/5" />
        <Skeleton className="ms-auto h-16 w-1/2" />
        <Skeleton className="mt-auto h-20 w-full" />
      </div>
      <div className="hidden flex-col gap-3 border-s border-line2 bg-input p-4 @min-[960px]:flex">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </>
  );
}
