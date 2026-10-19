import { Redirect, type Href } from "expo-router";

export default function DashboardTodayAlias() {
  return <Redirect href={"/dashboard" as Href} />;
}
