/**
 * The message box inside an order (drawing orders-desktop, "Messages avec …"; the website's
 * `OrderMessageBox`): the same conversation and the same guards as Messages (`useComposer`: a
 * label word held back, a number that will be masked, a store asking to be paid first warned),
 * text only (a photo and the ready replies stay in Messages). The order's conversation opens with
 * its first message (`POST /me/conversations {order_id}`); a closed one says so and stays readable.
 */
import { useRef, type Ref } from "react";
import { Platform, TextInput, View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useAppLocale, useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { openOrderConversation, sendMessage, type StreamItem } from "../api";
import { useComposer } from "../composer";
import { composerHeight, GUARD_TONE, linesOf } from "../logic";
import { MAX_CHARS } from "../web/data";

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
  /** The field ("Écrire un message" elsewhere on the page focuses it). */
  inputRef?: Ref<TextInput>;
}

export function OrderMessageBox({
  orderId,
  side,
  conversation,
  placeholder,
  hint,
  onSent,
  inputRef,
}: OrderMessageBoxProps) {
  const t = useTranslations("messages");
  const format = useFormatter();
  const theme = useTheme();
  const { rtl } = useAppLocale();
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
  const webHeight = Platform.OS === "web" ? composerHeight(linesOf(draft, 34) * 22) : undefined;

  if (closed || (conversation && (conversation.closed || !conversation.can_write))) {
    const at = conversation?.closes_at ? new Date(conversation.closes_at) : null;
    return (
      <View
        testID="order-conversation-closed"
        style={{
          marginTop: 12,
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 10,
          paddingHorizontal: 14,
          paddingVertical: 12,
          borderRadius: theme.radii.strip,
          borderWidth: 1.5,
          borderStyle: "dashed",
          borderColor: theme.colors.lineHi,
          backgroundColor: theme.colors.input,
        }}
      >
        <View style={{ paddingTop: 2 }}>
          <Icon name="padlock" size={15} tone="muted" />
        </View>
        <Text size={13} tone="muted" lineHeight={19} style={{ flex: 1 }}>
          <Text size={13} weight={700}>
            {at
              ? t("composer.closedK", {
                  date: format.dateTime(at, { day: "2-digit", month: "2-digit" }),
                })
              : t("orderBox.closed")}
          </Text>{" "}
          {t("orderBox.readable")}
        </Text>
      </View>
    );
  }

  return (
    <View
      testID="order-composer"
      style={{
        marginTop: 12,
        gap: 6,
        paddingStart: 14,
        paddingEnd: 10,
        paddingTop: 10,
        paddingBottom: 8,
        borderRadius: theme.radii.strip,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.panel,
      }}
    >
      <TextInput
        ref={inputRef}
        value={draft}
        onChangeText={setDraft}
        multiline
        maxLength={MAX_CHARS}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.faint}
        selectionColor={theme.colors.red}
        accessibilityLabel={t("composer.aria")}
        testID="order-message-input"
        style={{
          height: webHeight,
          minHeight: 48,
          maxHeight: 132,
          padding: 0,
          color: theme.colors.text,
          fontFamily: fontFamily("sans", 400, rtl),
          fontSize: 14.5,
          lineHeight: 22,
          textAlign: rtl ? "right" : "left",
          textAlignVertical: "top",
        }}
      />
      {guards.map((g) => (
        <View
          key={g.key}
          accessibilityRole="text"
          accessibilityLiveRegion="polite"
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <Icon name="flag" size={13} tone={GUARD_TONE[g.tone]} />
          <Text size={12.5} weight={600} tone={GUARD_TONE[g.tone]} style={{ flex: 1 }}>
            {t(`composer.${g.key}`)}
          </Text>
        </View>
      ))}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {error ? (
          <Text size={11.5} tone="redText" accessibilityRole="alert" style={{ flex: 1 }}>
            {error}
          </Text>
        ) : (
          <Text size={11.5} tone="faint" style={{ flex: 1 }}>
            {hint}
          </Text>
        )}
        <Button
          label={t("composer.send")}
          size="sm"
          disabled={!canSend}
          loading={sending}
          onPress={() => void send()}
          testID="order-message-send"
        />
      </View>
    </View>
  );
}
