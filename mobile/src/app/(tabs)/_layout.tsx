import { Tabs, type ErrorBoundaryProps } from "expo-router";
import { Platform } from "react-native";

import { Icon } from "@/components/ui";
import { LayoutErrorBoundary, ScreenFrame, useAccountKey } from "@/features/frame";
import { tabsFor, useAudience } from "@/features/shell";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

/** The tabs' layout itself threw: the error screen in place of the tab bar (the website's error.tsx). */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <LayoutErrorBoundary {...props} />;
}

/**
 * The bottom bar of the website's phone drawing (`hm-tabbar`), per audience. Each tab screen has
 * its error boundary, keyed by the signed-in account: when another account takes over (a demo
 * persona, a sign-out then a sign-in), the open tabs are drawn again for it, as the website's
 * pages are after its demo box's sign-in.
 */
export default function TabsLayout() {
  const t = useTheme();
  const tr = useTranslations("shell.tabs");
  const { audience } = useAudience();
  const account = useAccountKey();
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
      screenLayout={({ children }) => <ScreenFrame account={account}>{children}</ScreenFrame>}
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
