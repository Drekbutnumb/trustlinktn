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

/** The tabs' layout itself threw: the error screen in place of the tab bar (the website's error.tsx). */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <LayoutErrorBoundary {...props} />;
}

/**
 * The bottom bar of the website's phone drawing (`hm-tabbar`), per audience, drawn by the shell's
 * `TabBar` (Réclamer raised in the middle, hidden while its form is open). The Marché is a tab
 * too, without a button of its own: the bar stays under it. Each tab screen has its error
 * boundary, keyed by the signed-in account: when another account takes over (a demo persona, a
 * sign-out then a sign-in), the open tabs are drawn again for it, as the website's pages are after
 * its demo box's sign-in.
 */
export default function TabsLayout() {
  // a tab switch is a quick crossfade (the motion language, @/components/ui transitions.tsx)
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
      // "Dismiss to" a sibling tab (the Marché's view switch: `router.dismissTo("/home")`, written
      // when the Marché was pushed above the tabs) is a jump between tabs: the tab router has no
      // pop of its own, and the action would otherwise reach the stack above and do nothing.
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
          // Réclamer has no bar: once a pushed screen covers it (Mes litiges after closing, the
          // dispute just sent, a dispute looked at), Accueil waits under it, so going back never
          // lands on a form without a way to the other tabs. A jump (not a navigate): the pushed
          // screen stays in front.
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
