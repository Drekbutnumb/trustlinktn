import { Redirect, useLocalSearchParams, type Href } from "expo-router";

import { MessagesListScreen } from "@/features/messages";

export default function MessagesRoute() {
  const { c } = useLocalSearchParams<{ c?: string }>();
  if (c) return <Redirect href={`/messages/${encodeURIComponent(c)}` as Href} />;
  return <MessagesListScreen />;
}
