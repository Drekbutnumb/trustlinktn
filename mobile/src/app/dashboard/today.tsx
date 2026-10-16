import { Redirect, type Href } from "expo-router";

/** `/dashboard/today` (the website's address of Aujourd'hui): the same page, `/dashboard`. */
export default function DashboardTodayAlias() {
  return <Redirect href={"/dashboard" as Href} />;
}
