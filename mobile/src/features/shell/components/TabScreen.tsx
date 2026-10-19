import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TabScreenProvider, type TabScreenInfo } from "@/components/ui";
import { useTheme } from "@/theme";

import { hidesTabBar } from "../data";
import { TitleActions } from "./TitleActions";

export function TabScreen({
  name,
  raise,
  children,
}: {
  name: string;
  raise: number;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const info = useMemo<TabScreenInfo>(
    () => ({ raise, actions: <TitleActions id={name} /> }),
    [name, raise],
  );
  return (
    <TabScreenProvider value={info}>
      {hidesTabBar(name) ? (
        <View
          style={{ flex: 1, paddingBottom: insets.bottom, backgroundColor: theme.colors.paper }}
        >
          {children}
        </View>
      ) : (
        children
      )}
    </TabScreenProvider>
  );
}
