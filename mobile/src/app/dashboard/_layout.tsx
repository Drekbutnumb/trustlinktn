import { Stack } from "expo-router";

import { useTheme } from "@/theme";

/**
 * "Ma boutique": one stack for its nine tabs (`/dashboard` = Aujourd'hui, `/dashboard/orders`...).
 * A tab replaces the one shown (the back button returns to where "Ma boutique" was opened), with a
 * short fade instead of a slide.
 */
export default function DashboardLayout() {
  const t = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: t.colors.bg },
        animation: t.reducedMotion ? "none" : "fade",
      }}
    />
  );
}
