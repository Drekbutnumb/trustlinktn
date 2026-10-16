import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Icon, tap, Text } from "@/components/ui";
import { useCounters } from "@/lib/api";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

/**
 * The bell of a title row (the website's shell Bell, in every app page's title row for an
 * account; home-desktop: the bell and its red number): the phone opens the full list
 * (`/notifications`) instead of the website's popover.
 */
export function Bell({ testID = "bell" }: { testID?: string }) {
  const t = useTranslations("shell.bell");
  const theme = useTheme();
  const { counters } = useCounters();
  const unread = counters?.notifications_unread ?? 0;
  const label = unread > 0 ? t("labelUnread", { count: unread }) : t("label");
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        router.push(ROUTES.notifications as Href);
      }}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: pressed ? theme.colors.panel2 : theme.colors.panel,
        alignItems: "center",
        justifyContent: "center",
      })}
    >
      <Icon name="bell" size={19} strokeWidth={2.2} />
      {unread > 0 ? (
        <View
          style={{
            position: "absolute",
            top: -6,
            end: -6,
            minWidth: 20,
            height: 20,
            paddingHorizontal: 5,
            borderRadius: 10,
            borderWidth: 2,
            borderColor: theme.colors.bg,
            backgroundColor: theme.colors.red,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text size={10.5} weight={700} tone="onRed" lineHeight={13}>
            {unread > 99 ? "99+" : String(unread)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
