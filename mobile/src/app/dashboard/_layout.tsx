import { Stack } from "expo-router";

import { ScreenEnter, useStackMotion } from "@/components/ui";

/**
 * "Ma boutique": one stack for its nine tabs (`/dashboard` = Aujourd'hui, `/dashboard/orders`...).
 * A tab replaces the one shown (the back button returns to where "Ma boutique" was opened), with a
 * short fade instead of a slide (the motion language, @/components/ui transitions.tsx).
 */
export default function DashboardLayout() {
  const motion = useStackMotion("fade");
  return (
    <Stack
      screenOptions={motion}
      screenLayout={({ children, navigation, route }) => (
        <ScreenEnter navigation={navigation} route={route} kind="fade">
          {children}
        </ScreenEnter>
      )}
    />
  );
}
