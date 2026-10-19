import { Stack } from "expo-router";

import { ScreenEnter, useStackMotion } from "@/components/ui";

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
