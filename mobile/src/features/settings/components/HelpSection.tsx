/**
 * Aide (website: OtherSections' HelpSection): the help topics in the app's language (rules-based:
 * they answer even when the AI is off), each opening its answer, "Comment on vérifie" (the app's
 * own page of the website's landing section), and "Contacter un modérateur" (the ticket window).
 * The answers show their text only, as on the website (their action buttons name API routes).
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, Icon, Skeleton, Text } from "@/components/ui";
import { HOW_WE_VERIFY } from "@/features/journey";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { helpLang } from "../logic";
import { helpTopics, type HelpTopic } from "../web/api";
import { useLoad } from "./parts";

export function HelpSection({ onContact }: { onContact: () => void }) {
  const t = useTranslations("settings.help");
  const th = useTranslations("settings.help2");
  const tAccount = useTranslations("shell.account");
  const theme = useTheme();
  const lang = helpLang(useLocale());
  const { data, error } = useLoad((signal) => helpTopics(lang, signal));
  const [open, setOpen] = useState<string | null>(null);
  const topics: HelpTopic[] | null = Array.isArray(data) ? data : error ? [] : null;
  return (
    <View style={{ gap: 12 }} testID="help-section">
      <Text size={14} tone="muted">
        {t("intro")}
      </Text>
      {topics === null ? (
        <View style={{ gap: 8 }}>
          <Skeleton height={48} />
          <Skeleton height={48} />
        </View>
      ) : topics.length ? (
        <Card padded={false}>
          {topics.map((tp, i) => {
            const on = open === tp.id;
            return (
              <View
                key={tp.id}
                testID="help-topic"
                style={{ borderTopWidth: i ? 1 : 0, borderTopColor: theme.colors.line2 }}
              >
                <Pressable
                  accessibilityRole="button"
                  aria-expanded={on}
                  onPress={() => setOpen(on ? null : tp.id)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    minHeight: 48,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    backgroundColor: pressed ? theme.colors.panel2 : "transparent",
                  })}
                >
                  <Icon name="info" size={14} tone="muted" />
                  <Text weight={700} size={14} style={{ flex: 1 }}>
                    {tp.title}
                  </Text>
                  <View style={{ transform: [{ rotate: on ? "180deg" : "0deg" }] }}>
                    <Icon name="chevronDown" size={14} tone="muted" />
                  </View>
                </Pressable>
                {on ? (
                  <View
                    testID="help-answer"
                    style={{
                      paddingHorizontal: 14,
                      paddingTop: 2,
                      paddingBottom: 14,
                    }}
                  >
                    <Text size={14} lineHeight={21}>
                      {tp.answer}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>
      ) : (
        <Text size={13} tone="muted">
          {th("none")}
        </Text>
      )}
      <Button
        variant="outline"
        block
        icon="verify"
        iconEnd="arrowRight"
        label={t("howWeVerify")}
        haptic={false}
        testID="help-how-we-verify"
        onPress={() => router.push(HOW_WE_VERIFY as Href)}
      />
      <Button
        variant="secondary"
        block
        icon="moderator"
        label={tAccount("moderator")}
        onPress={onContact}
        testID="help-contact"
      />
    </View>
  );
}
