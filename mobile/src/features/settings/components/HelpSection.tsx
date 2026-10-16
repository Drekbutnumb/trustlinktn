/**
 * Aide (website: OtherSections' HelpSection): the help topics in the app's language (rules-based:
 * they answer even when the AI is off), each opening its answer, "Comment on vérifie" (the app's
 * own page of the website's landing section), the fact pages "Règles des litiges" and
 * "Confidentialité" (the website's footer line: signed in, its "Aide" is this section), and
 * "Contacter un modérateur" (the ticket window). The answers show their text only, as on the
 * website (their action buttons name API routes). `HelpTopics` alone is also the public help page
 * `/help` (`@/features/info`), as the website's `/help` shows this section's topics.
 */
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Button, Card, Icon, Skeleton, Text } from "@/components/ui";
import { HOW_WE_VERIFY } from "@/features/journey";
import { useLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { helpLang } from "../logic";
import { helpTopics, type HelpTopic } from "../web/api";
import { useLoad } from "./parts";

/** The fact pages under the topics (the footer line's other two links). */
const FACT_PAGES = [
  { id: "rules", icon: "scale", href: ROUTES.rules },
  { id: "privacy", icon: "padlock", href: ROUTES.privacy },
] as const;

export function HelpSection({ onContact }: { onContact: () => void }) {
  const t = useTranslations("settings.help");
  const tAccount = useTranslations("shell.account");
  const links = useTranslations("info.links");
  return (
    <View style={{ gap: 12 }} testID="help-section">
      <Text size={14} tone="muted">
        {t("intro")}
      </Text>
      <HelpTopics />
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
      {FACT_PAGES.map((p) => (
        <Button
          key={p.id}
          variant="outline"
          block
          icon={p.icon}
          iconEnd="arrowRight"
          label={links(p.id)}
          haptic={false}
          testID={`help-${p.id}`}
          onPress={() => router.push(p.href as Href)}
        />
      ))}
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

/**
 * The help topics in the app's language, each opening its answer ("Aucune réponse" when there are
 * none). Read again when the language changes.
 */
export function HelpTopics() {
  const lang = helpLang(useLocale());
  return <TopicList key={lang} lang={lang} />;
}

function TopicList({ lang }: { lang: "fr" | "ar" | "en" }) {
  const th = useTranslations("settings.help2");
  const theme = useTheme();
  const { data, error } = useLoad((signal) => helpTopics(lang, signal));
  const [open, setOpen] = useState<string | null>(null);
  const topics: HelpTopic[] | null = Array.isArray(data) ? data : error ? [] : null;
  if (topics === null)
    return (
      <View style={{ gap: 8 }}>
        <Skeleton height={48} />
        <Skeleton height={48} />
      </View>
    );
  if (!topics.length)
    return (
      <Text size={13} tone="muted">
        {th("none")}
      </Text>
    );
  return (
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
  );
}
