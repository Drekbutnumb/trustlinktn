import { View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

export function OfflineBand({ at, actions = true }: { at: number; actions?: boolean }) {
  const t = useTranslations("app.offline");
  const format = useFormatter();
  const theme = useTheme();
  const when = new Date(at);
  return (
    <View
      testID="offline-band"
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        padding: 12,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.warnText,
        backgroundColor: theme.colors.warnBg,
      }}
    >
      <View style={{ paddingTop: 2 }}>
        <Icon name="clock" size={15} tone="warnText" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={13.5} weight={700} tone="warnText">
          {t("band", {
            day: format.dateTime(when, { day: "2-digit", month: "2-digit" }),
            time: format.dateTime(when, { hour: "2-digit", minute: "2-digit" }),
          })}
        </Text>
        {actions ? (
          <Text size={12.5} tone="muted">
            {t("actionsOff")}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
