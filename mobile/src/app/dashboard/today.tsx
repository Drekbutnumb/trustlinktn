import { Redirect, useLocalSearchParams, type Href } from "expo-router";

/** `/dashboard/today` (the website's address of Aujourd'hui): the same page, `/dashboard`. */
export default function DashboardTodayAlias() {
  const { tour } = useLocalSearchParams<{ tour?: string }>();
  return (
    <Redirect
      href={(tour ? `/dashboard?tour=${encodeURIComponent(tour)}` : "/dashboard") as Href}
    />
  );
}
