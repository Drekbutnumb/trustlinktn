"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { OrderMessageBox, PayFirstNote, type OrderConversationRef } from "@/features/messages";
import { Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { initials } from "./types";
import { orderThread, type ThreadItem } from "../../api";

const TALK_POLL_MS = 15_000;

export function OrderTalk({
  orderId,
  them,
  store,
  hasMessages,
}: {
  orderId: string;
  them: string;
  store: boolean;
  hasMessages: boolean;
}) {
  const t = useTranslations("orders.talk");
  const format = useFormatter();
  const locale = useLocale();
  const [thread, setThread] = useState<{
    conversation: OrderConversationRef | null;
    items: ThreadItem[];
  } | null>(hasMessages ? null : { conversation: null, items: [] });
  const convId = thread?.conversation?.id ?? null;
  const load = useCallback(
    (signal?: AbortSignal, knownId?: string | null) =>
      orderThread(orderId, signal, knownId).then(
        (r) => setThread({ conversation: r.conversation, items: r.items.slice(-8) }),
        () => {
          if (!signal?.aborted) setThread((th) => th ?? { conversation: null, items: [] });
        },
      ),
    [orderId],
  );
  useEffect(() => {
    if (!hasMessages) return;
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [hasMessages, load]);
  useEffect(() => {
    if (!convId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(undefined, convId);
    }, TALK_POLL_MS);
    return () => window.clearInterval(timer);
  }, [convId, load]);

  const when = (at: string, weekday?: boolean) => {
    const d = new Date(at);
    const day = format.dateTime(d, {
      ...(weekday ? { weekday: "short" as const } : {}),
      day: "2-digit",
      month: "2-digit",
    });
    const time = format.dateTime(d, { hour: "2-digit", minute: "2-digit" });
    return weekday ? `${day} ${time}` : `${day} · ${time}`;
  };
  const items = thread?.items ?? [];
  return (
    <>
      {items.length ? (
        <ul className="m-0 mt-1.5 flex list-none flex-col p-0" data-testid="order-thread">
          {items.map((it, i) =>
            it.type === "event" ? (
              <li
                key={`e${i}`}
                className="flex items-center gap-2.5 pt-2.5 pb-0.5 text-[12px] text-faint"
              >
                <span
                  aria-hidden
                  className="h-px flex-1 bg-[linear-gradient(90deg,transparent,var(--line))]"
                />
                {(it.status_name as Record<string, string> | null)?.[locale] ?? it.status} ·{" "}
                {when(it.at, true)}
                <span
                  aria-hidden
                  className="h-px flex-1 bg-[linear-gradient(90deg,var(--line),transparent)]"
                />
              </li>
            ) : (
              <li key={it.id} className="flex gap-[11px] pt-3 pb-1" data-testid="order-message">
                <span
                  aria-hidden
                  className={cn(
                    "grid size-[34px] shrink-0 place-items-center font-display font-bold",
                    it.mine === store
                      ? "rounded-tile bg-avatar text-[11px] text-avatar-text"
                      : it.mine
                        ? "rounded-full bg-red text-[12px] text-white"
                        : "rounded-full border border-line bg-input text-[12px] text-text",
                  )}
                >
                  {it.mine ? t("meShort") : initials(them) || t("themShort")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-[7px]">
                    <strong
                      className={cn(
                        "text-[13.5px]",
                        it.mine === store ? "text-seller" : "text-buyer",
                      )}
                    >
                      {it.mine ? t("me") : them || t("them")}
                    </strong>
                    <span className="font-mono text-[11px] text-faint">{when(it.at)}</span>
                  </span>
                  <span
                    dir="auto"
                    className="mt-0.5 block text-[14.5px] leading-[1.55] [overflow-wrap:anywhere]"
                  >
                    {it.removed ? <em className="text-muted">{t("removed")}</em> : (it.body ?? "")}
                  </span>
                  {!it.mine && it.pay_first && !store ? (
                    <PayFirstNote className="mt-[7px]" />
                  ) : null}
                </span>
              </li>
            ),
          )}
        </ul>
      ) : null}
      {thread ? (
        <OrderMessageBox
          orderId={orderId}
          side={store ? "store" : "buyer"}
          conversation={thread.conversation}
          placeholder={t(store ? "phStore" : "ph")}
          hint={t("hint")}
          onSent={(item, id) =>
            setThread((th) => ({
              conversation: th?.conversation ?? {
                id,
                closed: false,
                can_write: true,
                closes_at: null,
              },
              items: [...(th?.items ?? []), item],
            }))
          }
        />
      ) : null}
      {convId ? (
        <Link
          href={`${ROUTES.messages}?c=${convId}`}
          className="mt-2 inline-block text-[12.5px] font-bold text-muted hover:text-text"
          data-testid="order-open-messages"
        >
          {t("open")} ›
        </Link>
      ) : null}
    </>
  );
}
