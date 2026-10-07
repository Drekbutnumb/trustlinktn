"use client";

import { useTranslations } from "next-intl";
import { useState, type RefObject } from "react";

import { Button, Icon, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { Ticket } from "../api";
import { ANSWER, READY_REPLIES, type ReadyReplyId } from "../data";
import styles from "./tickets.module.css";

/**
 * The answer box: ready replies (pick one, then edit it), the text, "Envoyer" (Ctrl + Enter) and
 * "Envoyer et marquer traité" (the answer, then the status dialog). The author is told of every
 * answer; the box says so.
 */
export function Composer({
  ticket,
  open,
  canClose,
  textRef,
  onSend,
  onSendAndClose,
}: {
  ticket: Ticket;
  open: boolean;
  canClose: boolean;
  textRef: RefObject<HTMLTextAreaElement | null>;
  onSend: (text: string) => Promise<boolean>;
  onSendAndClose: (text: string) => void;
}) {
  const t = useTranslations("modTickets.composer");
  const tr = useTranslations("modTickets.ready");
  const [text, setText] = useState("");
  const [ready, setReady] = useState<ReadyReplyId | null>(null);
  const [busy, setBusy] = useState(false);
  const long = text.trim().length;
  const ok = long >= ANSWER.min && !busy;
  const closes = READY_REPLIES.find((r) => r.id === ready)?.closes ?? false;

  const send = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      if (await onSend(text.trim())) {
        setText("");
        setReady(null);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="shrink-0 border-t border-line2 bg-panel px-4 pt-3 pb-3.5"
      data-testid="ticket-composer"
    >
      <div
        className="-mx-4 mb-2.5 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4"
        role="group"
        aria-label={t("readyAria")}
      >
        {READY_REPLIES.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={ready === r.id}
            onClick={() => {
              setReady(r.id);
              setText(
                tr(`${r.id}.text`, { nickname: ticket.author.nickname, number: ticket.number }),
              );
              textRef.current?.focus();
            }}
            className={cn(
              "inline-flex h-[28px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold whitespace-nowrap",
              ready === r.id
                ? "border-text bg-text text-bg"
                : "border-line bg-transparent text-muted hover:border-line-hi hover:text-text",
            )}
            data-testid={`ready-${r.id}`}
          >
            <Icon name={r.icon} size={12} />
            {tr(`${r.id}.label`)}
          </button>
        ))}
      </div>
      {!open ? <p className="m-0 mb-2 text-[12px] text-muted">{t("handledHint")}</p> : null}
      <textarea
        ref={textRef}
        dir={text ? "auto" : undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value.slice(0, ANSWER.max));
          if (!e.target.value) setReady(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void send();
          }
          if (e.key === "Escape") e.currentTarget.blur();
        }}
        placeholder={t("placeholder", { nickname: ticket.author.nickname })}
        aria-label={t("aria")}
        className={cn(
          styles.textarea,
          "w-full rounded-md border border-line bg-input px-3 py-2.5 text-[14px] leading-normal text-text outline-none placeholder:text-muted focus:border-line-hi",
        )}
        data-testid="ticket-answer"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={!ok}
          loading={busy}
          onClick={() => void send()}
          data-testid="ticket-send"
        >
          <Icon name="arrowRight" size={14} className="rtl:-scale-x-100" />
          {t("send", { nickname: ticket.author.nickname })}
        </Button>
        {open && canClose ? (
          <Button
            variant={closes ? "secondary" : "outline"}
            size="sm"
            disabled={!ok}
            onClick={() => onSendAndClose(text.trim())}
            data-testid="ticket-send-close"
          >
            <Icon name="check" size={14} />
            {t("sendClose")}
          </Button>
        ) : null}
        <span className="hidden items-center gap-1 text-[11.5px] text-faint md:inline-flex">
          <Kbd className="px-1 py-0 text-[10px]">Ctrl</Kbd>+
          <Kbd className="px-1 py-0 text-[10px]">↵</Kbd>
          {t("hint")}
        </span>
        <span className="flex-1" />
        <span className="font-mono text-[11px] text-faint">
          {long} / {ANSWER.max}
        </span>
      </div>
    </div>
  );
}
