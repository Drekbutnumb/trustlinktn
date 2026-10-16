"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Button, Chip, Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import { cn } from "@/lib/utils";

import type { Ticket } from "../api";
import { nameIn, targetLook } from "../data";
import { CopyButton, KeyHint, OUTLINE_CHIP, PersonLink, StatusChip, useNow } from "./parts";
import styles from "./tickets.module.css";

export type CaseAction = "take" | "release" | "assign" | "status" | "handled" | "reply";

/**
 * The ticket's head (the Messages page's ticket, with its notches): number, status, the answer
 * deadline, subject · reason, who wrote it and who has it; then the decisions bar, each button
 * with its key. It stays on top while the thread scrolls.
 */
export function CaseHeader({
  ticket,
  open,
  meId,
  canClose,
  busy,
  onAction,
  onBack,
  onFacts,
}: {
  ticket: Ticket;
  open: boolean;
  meId: string | null;
  canClose: boolean;
  busy: CaseAction | null;
  onAction: (a: CaseAction) => void;
  onBack: () => void;
  onFacts: () => void;
}) {
  const t = useTranslations("modTickets.case");
  const ta = useTranslations("modTickets.actions");
  const locale = useLocale();
  const format = useFormatter();
  const now = useNow();
  const mine = !!ticket.assigned_to && ticket.assigned_to.user_id === meId;
  const other = !!ticket.assigned_to && !mine;
  return (
    <header
      className={cn(styles.head, "flex shrink-0 flex-col gap-2.5 px-5 pt-3.5 pb-4")}
      data-testid="ticket-head"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("back")}
          className="inline-grid size-8 place-items-center rounded-sm border border-line bg-transparent text-text lg:hidden"
          data-testid="ticket-back"
        >
          <Icon name="arrowLeft" size={15} className="rtl:-scale-x-100" />
        </button>
        <Mono className="text-[20px] font-semibold" data-testid="ticket-number">
          {ticket.number}
        </Mono>
        <CopyButton value={ticket.number} label={t("copyNumber")} />
        <StatusChip name={nameIn(ticket.status_name, locale)} open={open} size="md" />
        {ticket.overdue ? (
          <Chip
            variant="neutral"
            size="md"
            dot
            dotClassName="bg-red"
            className="border-line-hi bg-transparent font-bold text-red-text"
            data-testid="ticket-overdue"
          >
            {t("overdue")}
          </Chip>
        ) : open && !ticket.first_answer_at ? (
          <Chip variant="neutral" size="md" className={OUTLINE_CHIP}>
            {t("dueIn", { when: format.relativeTime(new Date(ticket.due_at), now) })}
          </Chip>
        ) : null}
        <span className="flex-1" />
        <Button
          variant="outline"
          size="sm"
          onClick={onFacts}
          className="@min-[560px]:hidden"
          data-testid="ticket-facts-open"
        >
          <Icon name="info" size={14} />
          {t("facts")}
        </Button>
      </div>
      <p className="m-0 line-clamp-2 text-[14.5px] leading-snug font-bold">
        {nameIn(ticket.subject_name, locale)} · {nameIn(ticket.reason_name, locale)}
      </p>
      <p className="m-0 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted">
        <PersonLink person={ticket.author} />
        <span aria-hidden>·</span>
        <span>{t("sent", { when: format.relativeTime(new Date(ticket.created_at), now) })}</span>
        <span aria-hidden>·</span>
        {mine ? (
          <strong className="text-text">{t("assignedMe")}</strong>
        ) : other ? (
          <span>
            {t("assignedOtherK")} <PersonLink person={ticket.assigned_to!} />
          </span>
        ) : (
          <span>{t("assignedNone")}</span>
        )}
        {ticket.target?.label ? (
          <>
            <span aria-hidden>·</span>
            <TargetChip ticket={ticket} />
          </>
        ) : null}
      </p>
      <div
        role="toolbar"
        aria-label={ta("aria")}
        className="flex flex-wrap items-center gap-2"
        data-testid="ticket-actions"
      >
        {mine ? (
          <Button
            variant="outline"
            size="sm"
            loading={busy === "release"}
            onClick={() => onAction("release")}
            data-testid="ticket-release"
          >
            <Icon name="leave" size={14} />
            {ta("release")}
            <KeyHint id="take" />
          </Button>
        ) : (
          <Button
            variant={other ? "outline" : "secondary"}
            size="sm"
            loading={busy === "take"}
            onClick={() => onAction("take")}
            data-testid="ticket-take"
          >
            <Icon name="userCheck" size={14} />
            {other ? ta("takeOver") : ta("take")}
            <KeyHint id="take" />
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          loading={busy === "assign"}
          onClick={() => onAction("assign")}
          data-testid="ticket-assign"
        >
          <Icon name="users" size={14} />
          {ta("assign")}
          <KeyHint id="assign" />
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onAction("status")}
          data-testid="ticket-status-open"
        >
          <Icon name="sliders" size={14} />
          {ta("status")}
          <KeyHint id="status" />
        </Button>
        <span className="flex-1" />
        {canClose ? (
          <Button size="sm" onClick={() => onAction("handled")} data-testid="ticket-handled">
            <Icon name="check" size={14} />
            {ta("handled")}
            <KeyHint id="handled" className="border-current text-on-red" />
          </Button>
        ) : null}
      </div>
    </header>
  );
}

/** What the ticket is about, in the head: its icon and label, a link when it still exists. */
function TargetChip({ ticket }: { ticket: Ticket }) {
  const target = ticket.target!;
  const look = targetLook(target.type);
  const inner = (
    <>
      <Icon name={look?.icon ?? "link"} size={12} className="shrink-0" />
      <bdi className="max-w-[240px] truncate">{target.label}</bdi>
    </>
  );
  return target.link && target.exists ? (
    <Link
      href={target.link}
      className="inline-flex min-w-0 items-center gap-1 font-semibold text-text no-underline hover:underline"
      data-testid="ticket-target"
    >
      {inner}
    </Link>
  ) : (
    <span
      className="inline-flex min-w-0 items-center gap-1 line-through"
      data-testid="ticket-target"
    >
      {inner}
    </span>
  );
}
