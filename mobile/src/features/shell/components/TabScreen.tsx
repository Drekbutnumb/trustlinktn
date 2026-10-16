import { useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TabScreenProvider, type TabScreenInfo } from "@/components/ui";
import { useTheme } from "@/theme";

import { hidesTabBar } from "../data";
import { TitleActions } from "./TitleActions";

/**
 * Around each screen of the tabs' layout: what the screen needs to know about the bar (the kit's
 * `TabScreenProvider`): the room its footer keeps for the raised button, and a tab's title actions
 * (assistant, bell) for a screen written as a pushed one but shown as a tab (the Marché). A screen
 * that hides the bar (Réclamer) gets the phone's bottom safe area under it instead, in the paper
 * of its footer.
 */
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
