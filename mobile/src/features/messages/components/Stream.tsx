/**
 * What the conversation's flow shows (drawing `.ms-flow`): the day chip, an order's event line, a
 * message bubble (photo, words, the translation, the time, "vu", "numéro masqué", Traduire,
 * Signaler) and, under a store's message that asks to be paid first, the buyer's warning (never a
 * block: she decides). A long press opens the message's actions (copy, translate, report).
 */
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";

import { DashedLine, Icon, Text } from "@/components/ui";
import { useFormatter, useLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { absoluteUrl, type StreamItem } from "../api";
import { EVENT_ICON } from "../web/data";

export type Message = Extract<StreamItem, { type: "message" }>;
export type Event = Extract<StreamItem, { type: "event" }>;
export type Translation = { open: boolean; text: string | null; simple: boolean; busy?: boolean };

/** A dashed rule on each side of a centred line (drawing `.ms-sys`). */
function Sys({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 6 }}
      testID={testID}
    >
      <View style={{ flex: 1 }}>
        <DashedLine weight={1} />
      </View>
      {children}
      <View style={{ flex: 1 }}>
        <DashedLine weight={1} />
      </View>
    </View>
  );
}

export function DayChip({ at }: { at: string }) {
  const t = useTheme();
  const format = useFormatter();
  return (
    <Sys>
      <View
        style={{
          paddingHorizontal: 10,
          paddingVertical: 3,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: t.colors.line,
          backgroundColor: t.colors.bg,
        }}
      >
        <Text
          face="mono"
          size={10}
          weight={600}
          tone="faint"
          style={{ letterSpacing: 1.4, textTransform: "uppercase" }}
        >
          {format.dateTime(new Date(at), { weekday: "long", day: "numeric", month: "long" })}
        </Text>
      </View>
    </Sys>
  );
}

export function EventLine({ e, kc }: { e: Event; kc: keyof ThemeColors }) {
  const t = useTranslations("messages");
  const locale = useLocale();
  const format = useFormatter();
  const key = `events.${e.status}`;
  const words = t.has(key as never)
    ? t(key as never)
    : ((e.status_name as Record<string, string> | null)?.[locale] ?? e.status);
  return (
    <Sys testID="conversation-event">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 1 }}>
        <Icon name={EVENT_ICON[e.status] ?? "check"} size={12} tone={kc} />
        <Text face="mono" size={11} tone="muted" style={{ flexShrink: 1, letterSpacing: 0.4 }}>
          {words}{" "}
          <Text face="mono" size={11} tone="faint">
            {format.dateTime(new Date(e.at), { hour: "2-digit", minute: "2-digit" })}
          </Text>
        </Text>
      </View>
    </Sys>
  );
}

export function Bubble({
  m,
  buyerSide,
  kc,
  translation,
  onTranslate,
  onReport,
  onActions,
  onPhoto,
}: {
  m: Message;
  /** I am the buyer here (the pay-first warning is hers). */
  buyerSide: boolean;
  kc: keyof ThemeColors;
  translation: Translation | undefined;
  onTranslate: () => void;
  onReport: () => void;
  onActions: () => void;
  onPhoto: (url: string) => void;
}) {
  const t = useTranslations("messages");
  const tApp = useTranslations("app.messages");
  const theme = useTheme();
  const format = useFormatter();
  const mine = m.mine;
  const photo = absoluteUrl(m.photo?.thumb_url ?? m.photo?.url);
  const full = absoluteUrl(m.photo?.url) ?? photo;
  const canAct = !m.removed && (!!m.body || !mine);
  const meta = [
    format.dateTime(new Date(m.at), { hour: "2-digit", minute: "2-digit" }),
    mine && m.seen ? t("seen") : null,
    m.masked ? t("maskedNote") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View
      style={{
        maxWidth: "84%",
        alignSelf: mine ? "flex-end" : "flex-start",
        alignItems: mine ? "flex-end" : "flex-start",
        gap: 4,
      }}
      testID="message"
    >
      <Pressable
        onLongPress={
          canAct
            ? () => {
                if (Platform.OS !== "web")
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onActions();
              }
            : undefined
        }
        delayLongPress={320}
        accessibilityHint={canAct ? tApp("actions") : undefined}
        style={{
          gap: 7,
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: theme.radii.xl,
          ...(mine
            ? { backgroundColor: theme.colors.text, borderBottomEndRadius: 6 }
            : {
                backgroundColor: theme.colors.bg,
                borderWidth: 1,
                borderColor: theme.colors.lineHi,
                borderStartWidth: 3,
                borderStartColor: theme.colors[kc],
                borderBottomStartRadius: 6,
              }),
        }}
      >
        {photo ? (
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel={t("photoAlt")}
            onPress={() => full && onPhoto(full)}
          >
            <Image
              source={{ uri: photo }}
              style={{ width: 220, maxWidth: "100%", height: 132, borderRadius: theme.radii.tile }}
              contentFit="cover"
              accessibilityLabel={t("photoAlt")}
            />
          </Pressable>
        ) : null}
        {m.removed ? (
          <Text
            size={14.5}
            tone={mine ? "bg" : "text"}
            style={{ fontStyle: "italic", opacity: 0.7 }}
          >
            {t("removed")}
          </Text>
        ) : m.body ? (
          <Text size={14.5} tone={mine ? "bg" : "text"} lineHeight={21}>
            {m.body}
          </Text>
        ) : null}
        {translation?.open ? (
          <View
            style={{
              gap: 2,
              paddingTop: 7,
              borderTopWidth: 1,
              borderTopColor: theme.colors.lineHi,
            }}
          >
            <Text caps size={9.5} tone="muted">
              {t("translation")}
            </Text>
            <Text size={13.5} tone="muted">
              {translation.text ?? t("noTranslation")}
              {translation.text && translation.simple ? (
                <Text size={11} tone="faint">{`  (${t("simpleReading")})`}</Text>
              ) : null}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <Text face="mono" size={10.5} tone="faint">
          {meta}
        </Text>
        {!mine && m.body && !m.removed ? (
          <MetaAction
            label={
              translation?.busy ? "…" : translation?.open ? t("hideTranslation") : t("translate")
            }
            onPress={onTranslate}
          />
        ) : null}
        {!mine && !m.removed ? (
          <MetaAction label={t("report")} onPress={onReport} testID="message-report" />
        ) : null}
      </View>
      {!mine && m.pay_first && buyerSide ? <PayFirstWarning /> : null}
    </View>
  );
}

function MetaAction({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
      testID={testID}
      style={{ minHeight: 22, justifyContent: "center" }}
    >
      <Text size={12} weight={700} tone="muted">
        {label}
      </Text>
    </Pressable>
  );
}

/** Under a store's message that asks to be paid first, for the buyer (drawing `.ms-warn`). */
export function PayFirstWarning() {
  const t = useTranslations("messages");
  const theme = useTheme();
  return (
    <View
      accessibilityRole="alert"
      testID="pay-first-warning"
      style={{
        flexDirection: "row",
        gap: 10,
        marginTop: 3,
        paddingHorizontal: 13,
        paddingVertical: 11,
        borderRadius: theme.radii.strip,
        borderWidth: 1.5,
        borderStyle: "dashed",
        borderColor: theme.colors.warnText,
        backgroundColor: theme.colors.bg,
      }}
    >
      <View style={{ paddingTop: 2 }}>
        <Icon name="shield" size={16} tone="warnText" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={13} weight={700}>
          {t("warn.title")}
        </Text>
        <Text size={13} tone="muted">
          {t("warn.text")}
        </Text>
      </View>
    </View>
  );
}
