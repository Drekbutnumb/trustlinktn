import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useState, type Ref } from "react";
import { AppState, Pressable, View, type TextInput } from "react-native";

import { Text } from "@/components/ui";
import { OrderMessageBox, PayFirstNote, type OrderConversationRef } from "@/features/messages";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { TALK_ITEMS, TALK_POLL_MS } from "../data";
import { initials } from "../logic";
import { orderThread, type ThreadItem } from "../orders/api";

interface Thread {
  conversation: OrderConversationRef | null;
  items: ThreadItem[];
}

/**
 * The thread inside the order page (drawing orders-desktop, "Messages avec ..."; the website's
 * `OrderTalk`): the newest messages and the order's steps between them, then the message box
 * (`OrderMessageBox` of Messages: the same conversation and guards). A store's message asking to be
 * paid first carries its warning for the buyer. The first message opens the conversation; once
 * there is one, it is read again every 15 s while the screen is in front, and "Ouvrir dans
 * Messages" leads to it. An order typed in the order book for a buyer without an account has no
 * conversation: one line says so.
 */
export function OrderTalk({
  orderId,
  them,
  store,
  hasMessages,
  canTalk,
  inputRef,
}: {
  orderId: string;
  them: string;
  store: boolean;
  /** The order already has a message (else the first one opens the conversation). */
  hasMessages: boolean;
  canTalk: boolean;
  /** The box's field ("Écrire un message" elsewhere on the page focuses it). */
  inputRef?: Ref<TextInput>;
}) {
  const t = useTranslations("orders.talk");
  const errors = useTranslations("errors.codes");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const [thread, setThread] = useState<Thread | null>(
    hasMessages ? null : { conversation: null, items: [] },
  );
  const convId = thread?.conversation?.id ?? null;

  const load = useCallback(
    (signal?: AbortSignal, knownId?: string | null) =>
      orderThread(orderId, signal, knownId).then(
        (r) =>
          setThread({
            conversation: r.conversation as OrderConversationRef,
            items: r.items.slice(-TALK_ITEMS),
          }),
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
  // the other side's answers while the screen is in front, once there is a conversation
  useFocusEffect(
    useCallback(() => {
      if (!convId) return;
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void load(undefined, convId);
      }, TALK_POLL_MS);
      return () => clearInterval(timer);
    }, [convId, load]),
  );

  // drawing orders-desktop: "30/09 · 10:14" on a message, "mar. 29/09 21:40" on a step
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
    <View>
      {items.length ? (
        <View testID="order-thread">
          {items.map((it, i) =>
            it.type === "event" ? (
              <View
                key={`e${i}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingTop: 10,
                  paddingBottom: 2,
                }}
              >
                <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
                <Text size={11.5} tone="faint">
                  {(it.status_name as Record<string, string> | null)?.[locale] ?? it.status} ·{" "}
                  {when(it.at, true)}
                </Text>
                <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
              </View>
            ) : (
              <View
                key={it.id ?? `m${i}`}
                testID="order-message"
                style={{ flexDirection: "row", gap: 10, paddingTop: 12, paddingBottom: 2 }}
              >
                {/* the store's square avatar, the buyer's round one (drawing orders-desktop) */}
                <View
                  style={{
                    width: 34,
                    height: 34,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: it.mine === store ? theme.radii.tile : 17,
                    backgroundColor:
                      it.mine === store
                        ? theme.colors.panel2
                        : it.mine
                          ? theme.colors.red
                          : theme.colors.input,
                    borderWidth: it.mine === store || it.mine ? 0 : 1,
                    borderColor: theme.colors.line,
                  }}
                >
                  <Text
                    face="display"
                    weight={700}
                    size={11.5}
                    tone={it.mine && it.mine !== store ? "onRed" : "avatarText"}
                  >
                    {it.mine ? t("meShort") : initials(them) || t("themShort")}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <Text
                      weight={700}
                      size={13.5}
                      tone={it.mine === store ? "seller" : "buyer"}
                      numberOfLines={1}
                      style={{ flexShrink: 1 }}
                    >
                      {it.mine ? t("me") : them || t("them")}
                    </Text>
                    <Text face="mono" size={11} tone="faint">
                      {when(it.at)}
                    </Text>
                  </View>
                  {it.removed ? (
                    <Text size={14} tone="muted" style={{ fontStyle: "italic" }}>
                      {t("removed")}
                    </Text>
                  ) : (
                    <Text size={14.5} lineHeight={22}>
                      {it.body ?? ""}
                    </Text>
                  )}
                  {!it.mine && it.pay_first && !store ? (
                    <PayFirstNote style={{ marginTop: 7 }} />
                  ) : null}
                </View>
              </View>
            ),
          )}
        </View>
      ) : null}
      {!canTalk ? (
        <Text size={13} tone="muted" style={{ marginTop: 12 }} testID="order-no-conversation">
          {errors("buyer_without_account")}
        </Text>
      ) : thread ? (
        <OrderMessageBox
          orderId={orderId}
          side={store ? "store" : "buyer"}
          conversation={thread.conversation}
          placeholder={t(store ? "phStore" : "ph")}
          hint={t("hint")}
          inputRef={inputRef}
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
        <Pressable
          accessibilityRole="link"
          hitSlop={{ top: 12, bottom: 12 }}
          onPress={() => router.push(`${ROUTES.messages}?c=${convId}` as Href)}
          testID="order-open-messages"
          style={{ marginTop: 10, alignSelf: "flex-start" }}
        >
          <Text size={12.5} weight={700} tone="muted">
            {t("open")} ›
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
