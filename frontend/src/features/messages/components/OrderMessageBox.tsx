"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useRef } from "react";

import { Button, Icon, Kbd } from "@/components/ui";
import { cn } from "@/lib/utils";

import { openOrderConversation, sendMessage, type StreamItem } from "../api";
import { GUARD_TONE, useComposer } from "../composer";
import { MAX_CHARS } from "../data";
import styles from "./Messages.module.css";

/** The id of the order page's message field ("Écrire un message" elsewhere on the page focuses it). */
export const ORDER_MESSAGE_FIELD_ID = "order-message";

/** What the box needs of the order's conversation (null: none yet, the first message opens it). */
export interface OrderConversationRef {
  id: string;
  closed: boolean;
  can_write: boolean;
  closes_at?: string | null;
}

export interface OrderMessageBoxProps {
  orderId: string;
  /** Who writes: the order's buyer or its store. */
  side: "buyer" | "store";
  conversation: OrderConversationRef | null;
  /** The field's words, the order page's own ("Un message à la boutique, sur cette commande."). */
  placeholder: string;
  hint: string;
  /** A message left: its stream item and its conversation (new when this was the first one). */
  onSent: (item: StreamItem, conversationId: string) => void;
}

/**
 * The message box inside an order (drawing orders-desktop, "Messages avec …"): the same
 * conversation and the same guards as the Messages page (`useComposer`: a label word held back, a
 * number that will be masked, a store asking to be paid first warned), text only (a photo and the
 * ready replies stay on the Messages page). The order's conversation opens with its first message;
 * a closed one shows that it is closed and stays readable.
 */
export function OrderMessageBox({
  orderId,
  side,
  conversation,
  placeholder,
  hint,
  onSent,
}: OrderMessageBoxProps) {
  const t = useTranslations("messages");
  const format = useFormatter();
  // the conversation the last message went to (opened by the first one)
  const sentTo = useRef<string | null>(null);
  const { draft, setDraft, guards, canSend, sending, error, closed, send } = useComposer({
    side,
    deliver: async (body) => {
      const id = conversation?.id ?? ((await openOrderConversation(orderId)) as { id: string }).id;
      sentTo.current = id;
      return (await sendMessage(id, body)) as StreamItem;
    },
    onSent: (item) => onSent(item, sentTo.current ?? conversation?.id ?? ""),
  });

  if (closed || (conversation && (conversation.closed || !conversation.can_write))) {
    const at = conversation?.closes_at ? new Date(conversation.closes_at) : null;
    return (
      <div
        className="mt-3 flex items-start gap-2.5 rounded-strip border-[1.5px] border-dashed border-line-hi bg-input px-3.5 py-3 text-[13px] leading-normal text-muted"
        data-testid="order-conversation-closed"
      >
        <Icon name="padlock" size={15} className="mt-0.5 shrink-0" />
        <span>
          {at ? (
            <strong className="text-text">
              {t("composer.closedK", {
                date: format.dateTime(at, { day: "2-digit", month: "2-digit" }),
              })}
            </strong>
          ) : (
            <strong className="text-text">{t("orderBox.closed")}</strong>
          )}{" "}
          {t("orderBox.readable")}
        </span>
      </div>
    );
  }

  return (
    <div
      className="mt-3 rounded-strip border border-line bg-panel ps-3.5 pe-2.5 pt-2.5 pb-2 focus-within:border-line-hi"
      data-testid="order-composer"
    >
      <textarea
        id={ORDER_MESSAGE_FIELD_ID}
        rows={2}
        value={draft}
        maxLength={MAX_CHARS}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void send();
          }
        }}
        placeholder={placeholder}
        aria-label={t("composer.aria")}
        className={cn(
          styles.textarea,
          "block min-h-12 w-full border-0 bg-transparent p-0 text-[14.5px] leading-[1.55] text-text outline-none placeholder:text-faint",
        )}
        data-testid="order-message-input"
      />
      {guards.map((g) => (
        <div
          key={g.key}
          role="status"
          className={cn(
            "mt-1 flex items-center gap-2 text-[12.5px] leading-snug font-semibold",
            GUARD_TONE[g.tone],
          )}
        >
          <Icon name="flag" size={13} />
          {t(`composer.${g.key}`)}
        </div>
      ))}
      <div className="mt-1 flex items-center gap-2">
        <span className="min-w-0 flex-1 text-[11.5px] text-faint">
          {error ? (
            <span className="text-red-text" role="alert">
              {error}
            </span>
          ) : (
            hint
          )}
        </span>
        <Kbd aria-hidden="true">{t("composer.ctrl")}</Kbd>
        <Button
          size="sm"
          onClick={() => void send()}
          disabled={!canSend}
          loading={sending}
          data-testid="order-message-send"
        >
          {t("composer.send")}
        </Button>
      </div>
    </div>
  );
}
