import { View, type ViewStyle } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

/**
 * Under a store's message that asks to be paid before delivery, for the buyer (drawing `.ms-warn`,
 * the website's `PayFirstNote`): a warning, never a block (the server flags the message
 * `pay_first`; the buyer decides). In a conversation and in the order page's thread.
 */
export function PayFirstNote({ style }: { style?: ViewStyle }) {
  const t = useTranslations("messages");
  const theme = useTheme();
  return (
    <View
      accessibilityRole="alert"
      testID="pay-first-warning"
      style={[
        {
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
        },
        style,
      ]}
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
