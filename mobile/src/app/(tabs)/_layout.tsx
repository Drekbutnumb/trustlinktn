import { Tabs } from "expo-router";
import { Platform } from "react-native";

import { Icon } from "@/components/ui";
import { tabsFor, useAudience } from "@/features/shell";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

/** The bottom bar of the website's phone drawing (`hm-tabbar`), per audience. */
export default function TabsLayout() {
  const t = useTheme();
  const tr = useTranslations("shell.tabs");
  const { audience } = useAudience();
  const shown = new Set(tabsFor(audience).map((x) => x.id));
  const all = tabsFor("buyer");
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.redText,
        tabBarInactiveTintColor: t.colors.muted,
        tabBarStyle: {
          backgroundColor: t.colors.paper,
          borderTopColor: t.colors.line,
          height: Platform.OS === "web" ? 64 : undefined,
        },
        tabBarLabelStyle: { fontFamily: fontFamily("sans", 600, false), fontSize: 11 },
        animation: t.reducedMotion ? "none" : "shift",
      }}
    >
      {all.map((tab) => (
        <Tabs.Screen
          key={tab.id}
          name={tab.id}
          options={{
            title: tr(tab.id),
            href: shown.has(tab.id) ? undefined : null,
            tabBarIcon: ({ color }) => <Icon name={tab.icon} size={21} color={color as string} />,
            tabBarButtonTestID: `tab-${tab.id}`,
          }}
        />
      ))}
    </Tabs>
  );
}
