"use client";

import { useLocale, useTranslations } from "next-intl";
import type { CSSProperties } from "react";

import { Icon, Mono, type IconName } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { TicketRow as Row } from "../api";
import { nameIn, TONE_VAR, toneOf } from "../data";
import { Age, StatusChip } from "./parts";

/**
 * One ticket of the queue: its number and status, subject · reason, what it is about and who
 * wrote it, the age (amber, then red when the answer is overdue), counts and who has it. The
 * edge on the start side carries the age colour; the J / K highlight is a ring.
 */
export function TicketRow({
  row,
  icon,
  open,
  current,
  cursor,
  now,
  meId,
  onOpen,
}: {
  row: Row;
  /** The icon of what the subject points at (from the reference). */
  icon: IconName;
  open: boolean;
  current: boolean;
  cursor: boolean;
  now: number;
  /** The signed-in moderator: a ticket they took says "pris par vous". */
  meId: string | null;
  onOpen: () => void;
}) {
  const t = useTranslations("modTickets.row");
  const locale = useLocale();
  const tone = toneOf(row, open, now);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={current ? "true" : undefined}
      data-ticket-id={row.id}
      data-cursor={cursor ? "true" : undefined}
      data-tone={tone}
      className={cn(
        "relative flex w-full flex-col gap-1 border-0 border-b border-line2 bg-transparent py-3 ps-4 pe-3.5 text-start text-text motion-safe:transition-colors motion-safe:duration-150",
        current ? "bg-panel2" : "hover:bg-panel2/60",
        cursor && !current && "shadow-[inset_0_0_0_1px_var(--line-hi)]",
        !open && "opacity-75",
      )}
      style={{ "--tone": TONE_VAR[tone] } as CSSProperties}
      data-testid="ticket-row"
    >
      <span
        aria-hidden
        className={cn(
          "absolute start-0 w-[3px] rounded-e-bar bg-(--tone) motion-safe:transition-all",
          current ? "inset-y-0" : "inset-y-3 opacity-70",
        )}
      />
      <span className="flex min-w-0 items-center gap-2">
        <Mono className="shrink-0 text-[13px] font-bold whitespace-nowrap">{row.number}</Mono>
        <StatusChip name={nameIn(row.status_name, locale)} open={open} />
        {row.overdue ? (
          <span className="font-mono text-[9.5px] font-bold tracking-[0.08em] text-red-text uppercase">
            {t("overdue")}
          </span>
        ) : null}
        <span className="flex-1" />
        <Age at={row.created_at} tone={tone} now={now} />
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
        <Icon name={icon} size={13} className="shrink-0 text-muted" />
        <span className="truncate">
          {nameIn(row.subject_name, locale)} · {nameIn(row.reason_name, locale)}
        </span>
      </span>
      {row.target_label ? (
        <span dir="auto" className="truncate text-start text-[12.5px] text-muted">
          {row.target_label}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-faint">
        <span className="truncate">{t("by", { nickname: row.author.nickname })}</span>
        <span
          className="inline-flex items-center gap-1"
          title={t("messages", { n: row.messages_count })}
        >
          <Icon name="chat" size={11} />
          <Mono>{row.messages_count}</Mono>
        </span>
        {row.proofs_count ? (
          <span
            className="inline-flex items-center gap-1"
            title={t("proofs", { n: row.proofs_count })}
          >
            <Icon name="image" size={11} />
            <Mono>{row.proofs_count}</Mono>
          </span>
        ) : null}
        <span className="flex-1" />
        <span className={cn("truncate", row.assigned_to ? "text-muted" : undefined)}>
          {row.assigned_to && row.assigned_to.user_id === meId
            ? t("assignedMe")
            : row.assigned_to
              ? t("assigned", { nickname: row.assigned_to.nickname })
              : open
                ? t("nobody")
                : row.first_answer_at
                  ? t("answered")
                  : null}
        </span>
      </span>
    </button>
  );
}
