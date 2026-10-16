"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button, Chip, Icon } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ConversationMessage, ReportedConversation } from "../api";
import { CONVERSATION_KINDS } from "../data";
import { CARD, LABEL, OUTLINE_CHIP, PersonLink, When } from "./parts";
import { RemoveMessageDialog } from "./RemoveMessageDialog";
import styles from "./tickets.module.css";

/**
 * The conversation a message ticket is about: the only way staff reads one (the API audits it).
 * Buyer on one side, store on the other, the reported message marked; a message can be removed
 * with a written reason (soft: both sides then read "retiré par un modérateur").
 */
export function ConversationBlock({
  conversation,
  onRemove,
}: {
  conversation: ReportedConversation;
  onRemove: (message: ConversationMessage, reason: string) => Promise<void>;
}) {
  const t = useTranslations("modTickets.conversation");
  const [removing, setRemoving] = useState<ConversationMessage | null>(null);
  const kind = (CONVERSATION_KINDS as readonly string[]).includes(conversation.kind)
    ? conversation.kind
    : null;
  return (
    <section className={cn(CARD, "flex flex-col gap-3 bg-panel")} data-testid="ticket-conversation">
      <div className="flex flex-wrap items-center gap-2">
        <p className={cn(LABEL, "flex-1")}>{t("k")}</p>
        <Chip variant="neutral">
          {kind === "order"
            ? t("kinds.order", { ref: conversation.order_reference ?? "—" })
            : kind === "question"
              ? t("kinds.question", { product: conversation.product_name ?? "—" })
              : conversation.kind}
        </Chip>
      </div>
      <p className="m-0 flex flex-wrap gap-x-2 text-[12.5px] text-muted">
        <span>
          {t("store")} <strong className="text-text">{conversation.store_name}</strong>
        </span>
        <span aria-hidden>·</span>
        <span>
          {t("buyer")} <PersonLink person={conversation.buyer} />
        </span>
      </p>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {conversation.messages.length === 0 ? (
          <li className="text-[13px] text-muted">{t("empty")}</li>
        ) : null}
        {conversation.messages.map((m) => (
          <li
            key={m.id}
            className={cn(
              "flex max-w-[88%] flex-col gap-1 rounded-lg border border-line px-3 py-2",
              m.side === "store" ? "self-end bg-panel2" : "self-start bg-input",
              m.flagged && styles.flagged,
            )}
            data-testid="conversation-message"
            data-flagged={m.flagged ? "true" : undefined}
          >
            <span className="flex flex-wrap items-center gap-2 text-[11.5px]">
              <strong className="text-text">
                <bdi>
                  {m.side === "store" ? conversation.store_name : `@${conversation.buyer.nickname}`}
                </bdi>
              </strong>
              <When at={m.at} />
              {m.flagged ? (
                <Chip variant="neutral" dot dotClassName="bg-red" className={OUTLINE_CHIP}>
                  {t("flagged")}
                </Chip>
              ) : null}
              {m.removed ? <Chip variant="neutral">{t("removed")}</Chip> : null}
              {m.masked ? <Chip variant="neutral">{t("masked")}</Chip> : null}
              {m.pay_first ? (
                <Chip variant="neutral" dot dotClassName="bg-red" className={OUTLINE_CHIP}>
                  {t("payFirst")}
                </Chip>
              ) : null}
            </span>
            {m.body ? (
              <span
                dir="auto"
                className={cn(
                  "text-[13.5px] leading-normal [overflow-wrap:anywhere] whitespace-pre-wrap",
                  m.removed && "text-muted line-through",
                )}
              >
                {m.body}
              </span>
            ) : null}
            {m.photo?.url ? (
              <a
                href={m.photo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[12px] font-bold text-text"
              >
                <Icon name="picture" size={13} />
                {t("photo")}
              </a>
            ) : null}
            {!m.removed ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 self-start px-2 text-[12px] text-red-text"
                onClick={() => setRemoving(m)}
                data-testid="conversation-remove"
              >
                <Icon name="eyeOff" size={13} />
                {t("remove")}
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="m-0 flex items-center gap-1.5 text-[11.5px] text-faint">
        <Icon name="lock" size={12} />
        {t("note")}
      </p>
      {removing ? (
        <RemoveMessageDialog
          message={removing}
          onOpenChange={(o) => (o ? undefined : setRemoving(null))}
          onConfirm={async (reason) => {
            await onRemove(removing, reason);
            setRemoving(null);
          }}
        />
      ) : null}
    </section>
  );
}
