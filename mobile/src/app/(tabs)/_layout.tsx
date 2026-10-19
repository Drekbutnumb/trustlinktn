import { Tabs, type ErrorBoundaryProps } from "expo-router";

import { useTabMotion } from "@/components/ui";
import { LayoutErrorBoundary, ScreenFrame, useAccountKey } from "@/features/frame";
import {
  hasRaisedTab,
  TAB_RAISE,
  TAB_SCREENS,
  TabBar,
  TabScreen,
  tabsFor,
  useAudience,
  VIEW_TABS,
} from "@/features/shell";
import { useTranslations } from "@/lib/i18n";

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <LayoutErrorBoundary {...props} />;
}

export default function TabsLayout() {
  const motion = useTabMotion();
  const tr = useTranslations("shell.tabs");
  const views = useTranslations("home.views");
  const { audience } = useAudience();
  const account = useAccountKey();
  const tabs = tabsFor(audience);
  const raise = hasRaisedTab(audience) ? TAB_RAISE : 0;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} tabs={tabs} />}
      UNSTABLE_router={(original) => ({
        getStateForAction(state, action, options) {
          const name = (action.payload as { name?: unknown } | undefined)?.name;
          if (
            action.type === "POP_TO" &&
            typeof name === "string" &&
            state.routeNames.includes(name)
          )
            return original.getStateForAction(
              state,
              { ...action, type: "JUMP_TO" } as typeof action,
              options,
            );
          return original.getStateForAction(state, action, options);
        },
      })}
      screenOptions={motion}
      screenLayout={({ children, route }) => (
        <ScreenFrame account={account}>
          <TabScreen name={route.name} raise={raise}>
            {children}
          </TabScreen>
        </ScreenFrame>
      )}
    >
      {TAB_SCREENS.map((name) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: (VIEW_TABS as readonly string[]).includes(name)
              ? views(name as (typeof VIEW_TABS)[number])
              : tr(name as Parameters<typeof tr>[0]),
          }}
          listeners={
            name === "claim"
              ? ({ navigation }) => ({
                  blur: () => {
                    const state = navigation.getState();
                    if (state.routes[state.index]?.name !== name) return;
                    navigation.dispatch({ type: "JUMP_TO", payload: { name: "home" } });
                  },
                })
              : undefined
          }
        />
      ))}
    </Tabs>
  );
}
