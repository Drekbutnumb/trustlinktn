import { Redirect, useLocalSearchParams, type Href } from "expo-router";

import { MessagesListScreen } from "@/features/messages";

/** "Messages" (website `/messages`); the website's `?c=<id>` opens that conversation. */
export default function MessagesRoute() {
  const { c } = useLocalSearchParams<{ c?: string }>();
  if (c) return <Redirect href={`/messages/${encodeURIComponent(c)}` as Href} />;
  return <MessagesListScreen />;
}
