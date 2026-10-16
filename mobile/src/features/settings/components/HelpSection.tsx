/**
 * Aide (website: OtherSections' HelpSection): the help topics (rules-based: they answer even when
 * the AI is off), "Comment on vérifie" (the website's page, opened in the browser), and
 * "Contacter un modérateur" (the ticket window).
 */
import { Linking, View } from "react-native";

import { Button, Card, Icon, Text } from "@/components/ui";
import { webOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";
import { ANCHORS, ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { helpTopics } from "../web/api";
import { useLoad } from "./parts";

type Topic = { id?: string; key?: string; title?: string; question?: string };

export function HelpSection({ onContact }: { onContact: () => void }) {
  const t = useTranslations("settings.help");
  const tAccount = useTranslations("shell.account");
  const theme = useTheme();
  const { data } = useLoad(helpTopics);
  const topics = (
    ((data as { topics?: unknown[]; items?: unknown[] } | null)?.topics ??
      (data as { items?: unknown[] } | null)?.items ??
      []) as Topic[]
  ).slice(0, 8);
  return (
    <View style={{ gap: 12 }} testID="help-section">
      <Text size={14} tone="muted">
        {t("intro")}
      </Text>
      {topics.length ? (
        <Card padded={false}>
          {topics.map((tp, i) => (
            <View
              key={tp.id ?? tp.key ?? i}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                minHeight: 48,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: theme.colors.line2,
              }}
            >
              <Icon name="info" size={14} tone="muted" />
              <Text weight={700} size={14} style={{ flex: 1 }}>
                {tp.title ?? tp.question ?? tp.key}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}
      <Button
        variant="outline"
        block
        icon="verify"
        iconEnd="arrowRight"
        label={t("howWeVerify")}
        haptic={false}
        onPress={() => void Linking.openURL(`${webOrigin()}${ROUTES.landing}#${ANCHORS.verify}`)}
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
