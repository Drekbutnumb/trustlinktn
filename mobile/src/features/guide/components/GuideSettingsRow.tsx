import { View } from "react-native";

import { Card, Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { useGuide } from "../hooks";
import { GuideButton } from "./parts";

/** Paramètres › Aide: "Guide de démarrage", "Revoir le guide" (from its first step again). */
export function GuideSettingsRow() {
  const t = useTranslations("guide.settings");
  const theme = useTheme();
  const guide = useGuide();
  return (
    <Card padded={false}>
      <View
        testID="guide-settings"
        style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: theme.radii.tile,
            borderWidth: 1,
            borderColor: theme.colors.line,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="flag" size={17} tone="muted" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text size={14.5} weight={700}>
            {t("title")}
          </Text>
          <Text size={12.5} tone="muted" lineHeight={18}>
            {t("text")}
          </Text>
        </View>
      </View>
      <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
        <GuideButton
          wide
          variant="secondary"
          label={t("open")}
          disabled={guide.active}
          testID="guide-replay"
          onPress={() => guide.restart()}
        />
      </View>
    </Card>
  );
}
