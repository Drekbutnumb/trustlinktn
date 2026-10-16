import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { initials } from "../logic";
import { orderThread, type ThreadItem } from "../orders/api";

/**
 * The thread inside the order page (drawing orders-desktop, "Messages avec ..."): the newest messages
 * and the order's steps between them. Writing happens in Messages (a tap opens the conversation).
 * Only shown when the order already has a message (opening finds it; it never creates an empty one).
 */
export function OrderTalk({
  orderId,
  them,
  store,
  onOpen,
}: {
  orderId: string;
  them: string;
  store: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("orders.talk");
  const format = useFormatter();
  const locale = useLocale();
  const theme = useTheme();
  const [items, setItems] = useState<ThreadItem[] | null>(null);
  useEffect(() => {
    const c = new AbortController();
    orderThread(orderId, c.signal).then(
      (r) => setItems(r.items.slice(-8)),
      () => setItems([]),
    );
    return () => c.abort();
  }, [orderId]);
  if (!items?.length) return null;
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t("write")}
      onPress={onOpen}
      testID="order-thread"
    >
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
            </View>
          </View>
        ),
      )}
    </Pressable>
  );
}
